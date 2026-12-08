using System.Globalization;
using Google.Cloud.Firestore;
using Grpc.Core;
using Stash.Api.Models;

namespace Stash.Api.Services;

public sealed class FirestoreTransactionService(
    FirebaseProvider firebaseProvider,
    ILogger<FirestoreTransactionService> logger)
{
    private FirestoreDb Db => firebaseProvider.Db
        ?? throw new InvalidOperationException(
            firebaseProvider.ConfigurationError ?? "Firestore não está configurado no servidor.");

    public async Task<UserFamilyContext> GetUserFamilyContextAsync(
        string uid,
        string? fallbackName,
        CancellationToken cancellationToken)
    {
        var userSnap = await Db.Collection("users").Document(uid).GetSnapshotAsync(cancellationToken);
        if (!userSnap.Exists)
        {
            throw new UnauthorizedAccessException("Perfil de utilizador não encontrado no Firestore.");
        }

        var userDict = userSnap.ToDictionary();
        var userName = GetString(userDict, "nome") ?? fallbackName ?? "Utilizador";
        var familyId = GetString(userDict, "familyId");

        if (string.IsNullOrWhiteSpace(familyId))
        {
            throw new UnauthorizedAccessException("O utilizador não possui um orçamento/família associado.");
        }

        var famSnap = await Db.Collection("familias").Document(familyId).GetSnapshotAsync(cancellationToken);
        if (!famSnap.Exists)
        {
            throw new UnauthorizedAccessException("Orçamento familiar não encontrado no Firestore.");
        }

        var famDict = famSnap.ToDictionary();
        var familyName = GetString(famDict, "nome") ?? $"Família de {userName}";
        var modo = GetString(famDict, "modo") ?? "familiar";
        var criadoPor = GetString(famDict, "criadoPor");

        var members = new List<FamilyMemberInfo>();
        if (famDict.TryGetValue("membros", out var membrosObj) && membrosObj is IEnumerable<object> rawMembers)
        {
            foreach (var item in rawMembers)
            {
                if (item is IDictionary<string, object> mDict)
                {
                    var mUid = GetString(mDict, "uid") ?? string.Empty;
                    var mNome = GetString(mDict, "nome") ?? "Membro";
                    var mEmail = GetString(mDict, "email") ?? string.Empty;
                    var mRole = GetString(mDict, "role") ?? "membro";
                    members.Add(new FamilyMemberInfo(mUid, mNome, mEmail, mRole));
                }
            }
        }

        var belongsToFamily = criadoPor == uid || members.Any(m => m.Uid == uid);
        if (!belongsToFamily)
        {
            throw new UnauthorizedAccessException("O utilizador autenticado não pertence a este grupo familiar.");
        }

        if (members.Count == 0)
        {
            members.Add(new FamilyMemberInfo(uid, userName, string.Empty, "admin"));
        }

        var currentMember = members.FirstOrDefault(m => m.Uid == uid);
        if (currentMember is not null && !string.IsNullOrWhiteSpace(currentMember.Nome))
        {
            userName = currentMember.Nome;
        }

        return new UserFamilyContext(uid, userName, familyId, familyName, modo, members);
    }

    public async Task<IReadOnlyList<ChatMessageDto>> GetRecentChatHistoryAsync(
        string uid,
        string familyId,
        int limit,
        CancellationToken cancellationToken)
    {
        try
        {
            var query = Db.Collection("chat_mensagens")
                .WhereEqualTo("uid", uid)
                .WhereEqualTo("familyId", familyId)
                .OrderByDescending("timestamp")
                .Limit(limit);

            var snap = await query.GetSnapshotAsync(cancellationToken);
            return snap.Documents
                .Select(MapChatMessage)
                .OrderBy(m => m.Timestamp)
                .ToList();
        }
        catch (RpcException ex) when (ex.StatusCode == StatusCode.FailedPrecondition)
        {
            // Fallback resiliente caso o índice composto ainda não tenha sido criado na consola do Firebase
            logger.LogWarning(
                "Índice composto em 'chat_mensagens' ainda não criado; a usar consulta simples por uid com ordenação em memória.");

            var fallbackQuery = Db.Collection("chat_mensagens")
                .WhereEqualTo("uid", uid);

            var snap = await fallbackQuery.GetSnapshotAsync(cancellationToken);
            return snap.Documents
                .Select(MapChatMessage)
                .Where(m => m.FamilyId == familyId)
                .OrderByDescending(m => m.Timestamp)
                .Take(limit)
                .OrderBy(m => m.Timestamp)
                .ToList();
        }
    }

    public async Task<SendChatMessageResponse> ApplyActionsAndSaveTurnAsync(
        UserFamilyContext context,
        IReadOnlyList<ChatMessageDto> recentHistory,
        GeminiExtractionResponse geminiResult,
        string origemInput,
        DateOnly userLocalDate,
        CancellationToken cancellationToken)
    {
        var appliedMovements = new List<ChatMovementSummary>();

        foreach (var action in geminiResult.Acoes)
        {
            var operacao = (action.Operacao ?? "criar").Trim().ToLowerInvariant();
            switch (operacao)
            {
                case "criar":
                {
                    var created = await TryCreateMovementAsync(context, action, userLocalDate, cancellationToken);
                    if (created is not null)
                        appliedMovements.Add(created);
                    break;
                }
                case "atualizar":
                {
                    var updated = await TryUpdateMovementAsync(
                        context, recentHistory, action, userLocalDate, cancellationToken);
                    if (updated is not null)
                        appliedMovements.Add(updated);
                    break;
                }
                case "anular":
                {
                    var cancelled = await TryCancelMovementAsync(
                        context, recentHistory, action, cancellationToken);
                    if (cancelled is not null)
                        appliedMovements.Add(cancelled);
                    break;
                }
            }
        }

        var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var userText = string.IsNullOrWhiteSpace(geminiResult.Transcricao)
            ? "(Mensagem de voz)"
            : geminiResult.Transcricao.Trim();

        var assistantText = string.IsNullOrWhiteSpace(geminiResult.MensagemAssistente)
            ? BuildFallbackAssistantReply(appliedMovements)
            : geminiResult.MensagemAssistente.Trim();

        var userMsgData = new Dictionary<string, object>
        {
            ["uid"] = context.Uid,
            ["familyId"] = context.FamilyId,
            ["autor"] = "utilizador",
            ["origemInput"] = origemInput,
            ["texto"] = userText,
            ["timestamp"] = nowMs,
            ["movimentos"] = Array.Empty<object>()
        };

        var userDocRef = await Db.Collection("chat_mensagens").AddAsync(userMsgData, cancellationToken);

        var assistantTimestamp = nowMs + 1;
        var assistantMsgData = new Dictionary<string, object>
        {
            ["uid"] = context.Uid,
            ["familyId"] = context.FamilyId,
            ["autor"] = "assistente",
            ["origemInput"] = "texto",
            ["texto"] = assistantText,
            ["timestamp"] = assistantTimestamp,
            ["movimentos"] = appliedMovements.Select(ToFirestoreMap).ToList()
        };

        var assistantDocRef = await Db.Collection("chat_mensagens").AddAsync(assistantMsgData, cancellationToken);

        return new SendChatMessageResponse
        {
            MensagemUtilizador = new ChatMessageDto
            {
                Id = userDocRef.Id,
                Uid = context.Uid,
                FamilyId = context.FamilyId,
                Autor = "utilizador",
                OrigemInput = origemInput,
                Texto = userText,
                Timestamp = nowMs,
                Movimentos = []
            },
            MensagemAssistente = new ChatMessageDto
            {
                Id = assistantDocRef.Id,
                Uid = context.Uid,
                FamilyId = context.FamilyId,
                Autor = "assistente",
                OrigemInput = "texto",
                Texto = assistantText,
                Timestamp = assistantTimestamp,
                Movimentos = appliedMovements
            }
        };
    }

    private async Task<ChatMovementSummary?> TryCreateMovementAsync(
        UserFamilyContext context,
        GeminiTransactionAction action,
        DateOnly userLocalDate,
        CancellationToken cancellationToken)
    {
        if (action.Valor is null || !double.IsFinite(action.Valor.Value) || action.Valor.Value <= 0)
            return null;

        var titulo = (action.Titulo ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(titulo))
            return null;

        var tipo = CategoriesCatalog.NormalizeTipo(action.Tipo);
        var categoria = CategoriesCatalog.NormalizeCategory(action.Categoria, tipo);
        var valor = Math.Round(action.Valor.Value, 2, MidpointRounding.AwayFromZero);
        var (targetDate, dataStr, mesRef, timestamp) = ResolveDates(action.DataIso, userLocalDate);
        var (quemNome, quemUid) = ResolveMember(context, action.QuemNome);

        var colecao = tipo == "entrada" ? "entradas" : "gastos_variaveis";
        var docData = new Dictionary<string, object>
        {
            ["familyId"] = context.FamilyId,
            [tipo == "entrada" ? "descricao" : "loja"] = titulo,
            ["valor"] = valor,
            ["data"] = dataStr,
            ["quem"] = quemNome,
            ["quemUid"] = quemUid,
            ["categoria"] = categoria,
            ["mesReferencia"] = mesRef,
            ["timestamp"] = timestamp,
            ["origem"] = "chat"
        };

        var docRef = await Db.Collection(colecao).AddAsync(docData, cancellationToken);

        return new ChatMovementSummary
        {
            Acao = "criado",
            Colecao = colecao,
            MovimentoId = docRef.Id,
            Tipo = tipo,
            Titulo = titulo,
            Valor = valor,
            Categoria = categoria,
            Data = dataStr,
            MesReferencia = mesRef,
            Quem = quemNome,
            QuemUid = quemUid,
            Anulado = false
        };
    }

    private async Task<ChatMovementSummary?> TryUpdateMovementAsync(
        UserFamilyContext context,
        IReadOnlyList<ChatMessageDto> recentHistory,
        GeminiTransactionAction action,
        DateOnly userLocalDate,
        CancellationToken cancellationToken)
    {
        var targetId = ResolveTargetMovementId(action.MovimentoIdAlvo, recentHistory);
        if (string.IsNullOrWhiteSpace(targetId))
            return null;

        var found = await FindExistingMovementDocAsync(context.FamilyId, targetId, cancellationToken);
        if (found is null)
            return null;

        var (existingSnap, existingColecao) = found.Value;
        var existingDict = existingSnap.ToDictionary();
        var existingTipo = existingColecao == "entradas" ? "entrada" : "despesa";

        var newTipo = string.IsNullOrWhiteSpace(action.Tipo)
            ? existingTipo
            : CategoriesCatalog.NormalizeTipo(action.Tipo);

        var existingTitulo = GetString(existingDict, existingTipo == "entrada" ? "descricao" : "loja") ?? "Movimento";
        var newTitulo = string.IsNullOrWhiteSpace(action.Titulo) ? existingTitulo : action.Titulo.Trim();

        var existingValor = GetDouble(existingDict, "valor");
        var newValor = action.Valor is > 0
            ? Math.Round(action.Valor.Value, 2, MidpointRounding.AwayFromZero)
            : existingValor;

        if (newValor <= 0)
            return null;

        var existingCategoria = GetString(existingDict, "categoria") ?? "Outros";
        var newCategoria = string.IsNullOrWhiteSpace(action.Categoria) && newTipo == existingTipo
            ? existingCategoria
            : CategoriesCatalog.NormalizeCategory(action.Categoria ?? existingCategoria, newTipo);

        string dataStr;
        string mesRef;
        long timestamp;

        if (!string.IsNullOrWhiteSpace(action.DataIso))
        {
            (_, dataStr, mesRef, timestamp) = ResolveDates(action.DataIso, userLocalDate);
        }
        else
        {
            dataStr = GetString(existingDict, "data") ?? userLocalDate.ToString("dd/MM");
            mesRef = GetString(existingDict, "mesReferencia") ?? userLocalDate.ToString("yyyy-MM");
            timestamp = GetLong(existingDict, "timestamp", DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        }

        string quemNome;
        string quemUid;
        if (!string.IsNullOrWhiteSpace(action.QuemNome))
        {
            (quemNome, quemUid) = ResolveMember(context, action.QuemNome);
        }
        else
        {
            quemNome = GetString(existingDict, "quem") ?? context.UserName;
            quemUid = GetString(existingDict, "quemUid") ?? context.Uid;
        }

        var newColecao = newTipo == "entrada" ? "entradas" : "gastos_variaveis";
        var finalDocId = targetId;

        var updatedPayload = new Dictionary<string, object>
        {
            ["familyId"] = context.FamilyId,
            [newTipo == "entrada" ? "descricao" : "loja"] = newTitulo,
            ["valor"] = newValor,
            ["data"] = dataStr,
            ["quem"] = quemNome,
            ["quemUid"] = quemUid,
            ["categoria"] = newCategoria,
            ["mesReferencia"] = mesRef,
            ["timestamp"] = timestamp,
            ["origem"] = "chat"
        };

        if (newColecao == existingColecao)
        {
            await existingSnap.Reference.SetAsync(updatedPayload, SetOptions.Overwrite, cancellationToken);
        }
        else
        {
            await existingSnap.Reference.DeleteAsync(cancellationToken: cancellationToken);
            var createdRef = await Db.Collection(newColecao).AddAsync(updatedPayload, cancellationToken);
            finalDocId = createdRef.Id;
        }

        var summary = new ChatMovementSummary
        {
            Acao = "atualizado",
            Colecao = newColecao,
            MovimentoId = finalDocId,
            Tipo = newTipo,
            Titulo = newTitulo,
            Valor = newValor,
            Categoria = newCategoria,
            Data = dataStr,
            MesReferencia = mesRef,
            Quem = quemNome,
            QuemUid = quemUid,
            Anulado = false
        };

        await SyncRecentChatCardsAsync(recentHistory, targetId, summary, cancellationToken);
        return summary;
    }

    private async Task<ChatMovementSummary?> TryCancelMovementAsync(
        UserFamilyContext context,
        IReadOnlyList<ChatMessageDto> recentHistory,
        GeminiTransactionAction action,
        CancellationToken cancellationToken)
    {
        var targetId = ResolveTargetMovementId(action.MovimentoIdAlvo, recentHistory);
        if (string.IsNullOrWhiteSpace(targetId))
            return null;

        var found = await FindExistingMovementDocAsync(context.FamilyId, targetId, cancellationToken);
        if (found is null)
            return null;

        var (existingSnap, existingColecao) = found.Value;
        var existingDict = existingSnap.ToDictionary();
        var tipo = existingColecao == "entradas" ? "entrada" : "despesa";
        var titulo = GetString(existingDict, tipo == "entrada" ? "descricao" : "loja") ?? "Movimento";
        var valor = GetDouble(existingDict, "valor");
        var categoria = GetString(existingDict, "categoria") ?? "Outros";
        var dataStr = GetString(existingDict, "data") ?? string.Empty;
        var mesRef = GetString(existingDict, "mesReferencia") ?? string.Empty;
        var quem = GetString(existingDict, "quem") ?? context.UserName;
        var quemUid = GetString(existingDict, "quemUid") ?? context.Uid;

        await existingSnap.Reference.DeleteAsync(cancellationToken: cancellationToken);

        var summary = new ChatMovementSummary
        {
            Acao = "anulado",
            Colecao = existingColecao,
            MovimentoId = targetId,
            Tipo = tipo,
            Titulo = titulo,
            Valor = valor,
            Categoria = categoria,
            Data = dataStr,
            MesReferencia = mesRef,
            Quem = quem,
            QuemUid = quemUid,
            Anulado = true
        };

        await SyncRecentChatCardsAsync(recentHistory, targetId, summary, cancellationToken);
        return summary;
    }

    private async Task<(DocumentSnapshot Snapshot, string Colecao)?> FindExistingMovementDocAsync(
        string familyId,
        string docId,
        CancellationToken cancellationToken)
    {
        foreach (var colecao in new[] { "gastos_variaveis", "entradas" })
        {
            var snap = await Db.Collection(colecao).Document(docId).GetSnapshotAsync(cancellationToken);
            if (!snap.Exists)
                continue;

            var dict = snap.ToDictionary();
            var docFamilyId = GetString(dict, "familyId");
            if (docFamilyId == familyId)
                return (snap, colecao);

            logger.LogWarning(
                "Tentativa bloqueada de aceder ao movimento '{DocId}' pertencente a outra família.", docId);
            return null;
        }

        return null;
    }

    private async Task SyncRecentChatCardsAsync(
        IReadOnlyList<ChatMessageDto> recentHistory,
        string originalMovementId,
        ChatMovementSummary updatedSummary,
        CancellationToken cancellationToken)
    {
        foreach (var chatMsg in recentHistory)
        {
            if (chatMsg.Movimentos.Count == 0 || string.IsNullOrWhiteSpace(chatMsg.Id))
                continue;

            var changed = false;
            foreach (var mov in chatMsg.Movimentos)
            {
                if (mov.MovimentoId != originalMovementId)
                    continue;

                mov.MovimentoId = updatedSummary.MovimentoId;
                mov.Colecao = updatedSummary.Colecao;
                mov.Tipo = updatedSummary.Tipo;
                mov.Titulo = updatedSummary.Titulo;
                mov.Valor = updatedSummary.Valor;
                mov.Categoria = updatedSummary.Categoria;
                mov.Data = updatedSummary.Data;
                mov.MesReferencia = updatedSummary.MesReferencia;
                mov.Quem = updatedSummary.Quem;
                mov.QuemUid = updatedSummary.QuemUid;
                mov.Anulado = updatedSummary.Anulado;
                changed = true;
            }

            if (changed)
            {
                await Db.Collection("chat_mensagens").Document(chatMsg.Id).UpdateAsync(
                    new Dictionary<string, object>
                    {
                        ["movimentos"] = chatMsg.Movimentos.Select(ToFirestoreMap).ToList()
                    },
                    cancellationToken: cancellationToken);
            }
        }
    }

    private static string? ResolveTargetMovementId(
        string? explicitId,
        IReadOnlyList<ChatMessageDto> recentHistory)
    {
        if (!string.IsNullOrWhiteSpace(explicitId))
            return explicitId.Trim();

        // Se o modelo não enviou o ID explícito mas pediu para editar/anular "o último", procura o mais recente ativo
        for (var i = recentHistory.Count - 1; i >= 0; i--)
        {
            var lastActive = recentHistory[i].Movimentos.LastOrDefault(m => !m.Anulado && !string.IsNullOrWhiteSpace(m.MovimentoId));
            if (lastActive is not null)
                return lastActive.MovimentoId;
        }

        return null;
    }

    private static (DateOnly Date, string DataStr, string MesRef, long Timestamp) ResolveDates(
        string? dataIso,
        DateOnly userLocalDate)
    {
        if (!DateOnly.TryParseExact(dataIso?.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsedDate))
        {
            parsedDate = userLocalDate;
        }

        var dataStr = $"{parsedDate.Day:D2}/{parsedDate.Month:D2}";
        var mesRef = $"{parsedDate.Year:D4}-{parsedDate.Month:D2}";

        var timestamp = parsedDate == userLocalDate
            ? DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
            : new DateTimeOffset(parsedDate.Year, parsedDate.Month, parsedDate.Day, 12, 0, 0, TimeSpan.Zero)
                .ToUnixTimeMilliseconds();

        return (parsedDate, dataStr, mesRef, timestamp);
    }

    private static (string Nome, string Uid) ResolveMember(UserFamilyContext context, string? requestedName)
    {
        if (context.Members.Count <= 1 || string.IsNullOrWhiteSpace(requestedName))
        {
            return (context.UserName, context.Uid);
        }

        var cleanTarget = requestedName.Trim();
        var match = context.Members.FirstOrDefault(m =>
            string.Equals(m.Nome, cleanTarget, StringComparison.OrdinalIgnoreCase) ||
            m.Nome.StartsWith(cleanTarget, StringComparison.OrdinalIgnoreCase));

        return match is not null ? (match.Nome, match.Uid) : (context.UserName, context.Uid);
    }

    private static string BuildFallbackAssistantReply(IReadOnlyList<ChatMovementSummary> movements)
    {
        if (movements.Count == 0)
            return "Não identifiquei nenhum movimento completo. Podes indicar a descrição e o valor em euros?";

        if (movements.Count == 1)
        {
            var m = movements[0];
            return m.Acao switch
            {
                "anulado" => $"Anulei o registo de {m.Titulo} ({m.Valor:0.00} €).",
                "atualizado" => $"Atualizei {m.Titulo} para {m.Valor:0.00} € ({m.Categoria}).",
                _ => m.Tipo == "entrada"
                    ? $"Entrada de +{m.Valor:0.00} € ({m.Titulo}) registada em {m.Categoria}."
                    : $"Despesa de {m.Valor:0.00} € em {m.Titulo} registada em {m.Categoria}."
            };
        }

        return $"Registei {movements.Count} movimentos no teu orçamento.";
    }

    private static Dictionary<string, object> ToFirestoreMap(ChatMovementSummary m) => new()
    {
        ["acao"] = m.Acao,
        ["colecao"] = m.Colecao,
        ["movimentoId"] = m.MovimentoId,
        ["tipo"] = m.Tipo,
        ["titulo"] = m.Titulo,
        ["valor"] = m.Valor,
        ["categoria"] = m.Categoria,
        ["data"] = m.Data,
        ["mesReferencia"] = m.MesReferencia,
        ["quem"] = m.Quem,
        ["quemUid"] = m.QuemUid,
        ["anulado"] = m.Anulado
    };

    private static ChatMessageDto MapChatMessage(DocumentSnapshot doc)
    {
        var dict = doc.ToDictionary();
        var movimentos = new List<ChatMovementSummary>();

        if (dict.TryGetValue("movimentos", out var movsObj) && movsObj is IEnumerable<object> rawList)
        {
            foreach (var item in rawList)
            {
                if (item is IDictionary<string, object> m)
                {
                    movimentos.Add(new ChatMovementSummary
                    {
                        Acao = GetString(m, "acao") ?? "criado",
                        Colecao = GetString(m, "colecao") ?? "gastos_variaveis",
                        MovimentoId = GetString(m, "movimentoId") ?? string.Empty,
                        Tipo = GetString(m, "tipo") ?? "despesa",
                        Titulo = GetString(m, "titulo") ?? string.Empty,
                        Valor = GetDouble(m, "valor"),
                        Categoria = GetString(m, "categoria") ?? "Outros",
                        Data = GetString(m, "data") ?? string.Empty,
                        MesReferencia = GetString(m, "mesReferencia") ?? string.Empty,
                        Quem = GetString(m, "quem") ?? string.Empty,
                        QuemUid = GetString(m, "quemUid") ?? string.Empty,
                        Anulado = GetBool(m, "anulado")
                    });
                }
            }
        }

        return new ChatMessageDto
        {
            Id = doc.Id,
            Uid = GetString(dict, "uid") ?? string.Empty,
            FamilyId = GetString(dict, "familyId") ?? string.Empty,
            Autor = GetString(dict, "autor") ?? "utilizador",
            OrigemInput = GetString(dict, "origemInput") ?? "texto",
            Texto = GetString(dict, "texto") ?? string.Empty,
            Timestamp = GetLong(dict, "timestamp", 0),
            Movimentos = movimentos
        };
    }

    private static string? GetString(IDictionary<string, object> dict, string key) =>
        dict.TryGetValue(key, out var val) && val is not null ? val.ToString() : null;

    private static double GetDouble(IDictionary<string, object> dict, string key)
    {
        if (!dict.TryGetValue(key, out var val) || val is null)
            return 0;

        return val switch
        {
            double d => d,
            float f => f,
            long l => l,
            int i => i,
            decimal dec => (double)dec,
            _ => double.TryParse(val.ToString(), NumberStyles.Any, CultureInfo.InvariantCulture, out var parsed) ? parsed : 0
        };
    }

    private static long GetLong(IDictionary<string, object> dict, string key, long fallback)
    {
        if (!dict.TryGetValue(key, out var val) || val is null)
            return fallback;

        return val switch
        {
            long l => l,
            int i => i,
            double d => (long)d,
            Timestamp ts => ts.ToDateTimeOffset().ToUnixTimeMilliseconds(),
            _ => long.TryParse(val.ToString(), out var parsed) ? parsed : fallback
        };
    }

    private static bool GetBool(IDictionary<string, object> dict, string key) =>
        dict.TryGetValue(key, out var val) && val is bool b && b;
}
