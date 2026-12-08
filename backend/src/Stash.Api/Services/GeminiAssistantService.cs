using System.Globalization;
using System.Text;
using System.Text.Json;
using Stash.Api.Models;

namespace Stash.Api.Services;

public sealed class GeminiAssistantService(
    HttpClient httpClient,
    IConfiguration configuration,
    ILogger<GeminiAssistantService> logger)
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public bool IsConfigured => !string.IsNullOrWhiteSpace(GetApiKey());

    private string? GetApiKey() =>
        configuration["GEMINI_API_KEY"] ?? configuration["Gemini:ApiKey"];

    private string GetModel() =>
        configuration["GEMINI_MODEL"] ?? configuration["Gemini:Model"] ?? "gemini-2.5-flash";

    public async Task<GeminiExtractionResponse> AnalyzeInputAsync(
        UserFamilyContext familyContext,
        IReadOnlyList<ChatMessageDto> recentHistory,
        string? userText,
        byte[]? audioBytes,
        string? audioMimeType,
        DateOnly localDate,
        CancellationToken cancellationToken)
    {
        var apiKey = GetApiKey();
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            throw new InvalidOperationException(
                "Chave da API do Gemini não configurada. Define a variável de ambiente GEMINI_API_KEY.");
        }

        var model = GetModel();
        var systemInstruction = BuildSystemPrompt(familyContext, localDate);
        var contents = BuildContents(recentHistory, userText, audioBytes, audioMimeType);

        var payload = new
        {
            system_instruction = new
            {
                parts = new[] { new { text = systemInstruction } }
            },
            contents,
            generationConfig = new
            {
                temperature = 0.1,
                responseMimeType = "application/json",
                responseSchema = BuildResponseSchema()
            }
        };

        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent");

        request.Headers.Add("x-goog-api-key", apiKey.Trim());
        request.Content = new StringContent(
            JsonSerializer.Serialize(payload),
            Encoding.UTF8,
            "application/json");

        using var response = await httpClient.SendAsync(request, cancellationToken);
        var responseBody = await response.Content.ReadAsStringAsync(cancellationToken);

        if (!response.IsSuccessStatusCode)
        {
            logger.LogError("Erro na API Gemini ({StatusCode}): {Body}", (int)response.StatusCode, responseBody);
            throw new HttpRequestException($"O serviço de IA devolveu um erro ({(int)response.StatusCode}).");
        }

        using var doc = JsonDocument.Parse(responseBody);
        var textPart = ExtractCandidateJsonText(doc.RootElement);

        if (string.IsNullOrWhiteSpace(textPart))
        {
            logger.LogWarning("Resposta vazia do Gemini: {Body}", responseBody);
            return new GeminiExtractionResponse
            {
                Transcricao = userText ?? string.Empty,
                MensagemAssistente = "Não consegui perceber a mensagem. Podes repetir o valor e a descrição?",
                PrecisaEsclarecimento = true,
                Acoes = []
            };
        }

        var extracted = JsonSerializer.Deserialize<GeminiExtractionResponse>(textPart, JsonOptions);
        if (extracted is null)
        {
            throw new InvalidOperationException("Não foi possível interpretar a resposta estruturada do Gemini.");
        }

        if (string.IsNullOrWhiteSpace(extracted.Transcricao) && !string.IsNullOrWhiteSpace(userText))
        {
            extracted.Transcricao = userText.Trim();
        }

        return extracted;
    }

    private static string BuildSystemPrompt(UserFamilyContext context, DateOnly localDate)
    {
        var ptCulture = new CultureInfo("pt-PT");
        var diaSemana = ptCulture.DateTimeFormat.GetDayName(localDate.DayOfWeek);
        var membrosLista = string.Join(", ", context.Members.Select(m => m.Nome));
        var categoriasDespesa = string.Join(", ", CategoriesCatalog.ExpenseCategories);
        var categoriasEntrada = string.Join(", ", CategoriesCatalog.IncomeCategories);
        var modoDescricao = context.Modo == "individual" ? "Individual" : $"Familiar (membros: {membrosLista})";

        return $"""
            És o Assistente Financeiro da aplicação Stash. Responde SEMPRE em Português de Portugal (PT-PT), de forma concisa, simpática e natural (1 a 2 frases curtas). A moeda é Euro (€).

            CONTEXTO ATUAL:
            - Data local de hoje: {localDate:yyyy-MM-dd} ({diaSemana})
            - Utilizador que enviou a mensagem: {context.UserName}
            - Modo do orçamento: {modoDescricao}
            - Categorias válidas para DESPESAS (tipo = "despesa"): [{categoriasDespesa}]
            - Categorias válidas para ENTRADAS/GANHOS (tipo = "entrada"): [{categoriasEntrada}]

            REGRAS OBRIGATÓRIAS:
            1. ÁUDIO E TRANSCRIÇÃO:
               - Se receberes áudio, transcreve fielmente em PT-PT para o campo "transcricao" aquilo que o utilizador disse.
               - Se o áudio estiver inaudível, em silêncio ou sem sentido, deixa "acoes" vazia, "precisaEsclarecimento" = true e pede educadamente para repetir.
               - Se receberes apenas texto, copia o texto limpo para "transcricao".
            2. EXTRAÇÃO DE MOVIMENTOS (operacao = "criar"):
               - Identifica se é "despesa" (gasto, compra, pagamento) ou "entrada" (salário, ganho, venda, reembolso, dinheiro recebido).
               - Extrai TODOS os movimentos mencionados (uma única frase pode conter várias despesas e/ou entradas).
               - Escolhe SEMPRE uma categoria exata da lista correspondente ("despesa" ou "entrada").
               - Resolve datas relativas ("hoje", "ontem", "anteontem", "sexta passada", "dia 3") para "dataIso" no formato YYYY-MM-DD com base na data de hoje ({localDate:yyyy-MM-dd}). Se não for mencionada data, usa "{localDate:yyyy-MM-dd}".
               - Em "quemNome", usa "{context.UserName}" por defeito. Só atribui a outro membro da família ({membrosLista}) se o utilizador mencionar explicitamente o nome dessa pessoa.
               - Em "titulo", coloca o nome curto e limpo da loja, estabelecimento ou descrição (ex: "Continente", "Almoço", "Uber", "Salário", "Venda Vinted").
            3. DADOS EM FALTA / ESCLARECIMENTO:
               - NUNCA inventes valores monetários! Se o utilizador disser onde gastou mas não disser o valor (ou vice-versa, sem contexto nas mensagens anteriores), define "precisaEsclarecimento" = true, "acoes" = [] e faz uma pergunta direta em "mensagemAssistente" (ex: "Quanto gastaste no Continente?").
               - Se a mensagem atual for a resposta a uma pergunta anterior tua (ex: antes disseste "Quanto gastaste no Continente?" e agora o utilizador responde "34 e meio"), combina com o histórico e cria o movimento completo!
            4. CORREÇÕES E ANULAÇÕES NA CONVERSA:
               - Se o utilizador pedir para corrigir/alterar um movimento acabado de registar no histórico recente (ex: "afinal foram 18€", "muda a categoria para Lazer", "foi a Ana que pagou"), cria uma ação com operacao = "atualizar", preenchendo "movimentoIdAlvo" com o ID exato [movimentoId=...] presente no histórico recente e preenchendo TODOS os campos finais atualizados (tipo, titulo, valor, categoria, dataIso, quemNome).
               - Se o utilizador pedir para apagar/cancelar/anular um movimento recente (ex: "apaga esse último", "cancela o do Uber"), cria uma ação com operacao = "anular" e o respetivo "movimentoIdAlvo".
            """;
    }

    private static List<object> BuildContents(
        IReadOnlyList<ChatMessageDto> recentHistory,
        string? userText,
        byte[]? audioBytes,
        string? audioMimeType)
    {
        var contents = new List<object>();

        foreach (var msg in recentHistory)
        {
            var role = msg.Autor == "assistente" ? "model" : "user";
            var sb = new StringBuilder(msg.Texto);

            if (msg.Autor == "assistente" && msg.Movimentos.Count > 0)
            {
                sb.Append("\n[Registos associados a esta resposta: ");
                sb.Append(string.Join("; ", msg.Movimentos.Select(m =>
                    $"movimentoId={m.MovimentoId}, acao={m.Acao}, tipo={m.Tipo}, titulo=\"{m.Titulo}\", valor={m.Valor.ToString("0.00", CultureInfo.InvariantCulture)}, categoria={m.Categoria}, data={m.Data}, mesReferencia={m.MesReferencia}, quem={m.Quem}, anulado={m.Anulado}")));
                sb.Append(']');
            }

            contents.Add(new
            {
                role,
                parts = new object[] { new { text = sb.ToString() } }
            });
        }

        var currentParts = new List<object>();
        if (audioBytes is { Length: > 0 })
        {
            var cleanMime = NormalizeAudioMimeType(audioMimeType);
            currentParts.Add(new
            {
                inline_data = new
                {
                    mime_type = cleanMime,
                    data = Convert.ToBase64String(audioBytes)
                }
            });
        }

        if (!string.IsNullOrWhiteSpace(userText))
        {
            currentParts.Add(new { text = userText.Trim() });
        }
        else if (audioBytes is { Length: > 0 })
        {
            currentParts.Add(new
            {
                text = "Transcreve este áudio em PT-PT e extrai as ações financeiras conforme o schema JSON."
            });
        }

        contents.Add(new
        {
            role = "user",
            parts = currentParts
        });

        return contents;
    }

    private static string NormalizeAudioMimeType(string? rawMime)
    {
        if (string.IsNullOrWhiteSpace(rawMime))
            return "audio/mp4";

        // Remove codecs parameter, ex: "audio/webm;codecs=opus" -> "audio/webm"
        var semiIdx = rawMime.IndexOf(';');
        var baseMime = (semiIdx >= 0 ? rawMime[..semiIdx] : rawMime).Trim().ToLowerInvariant();

        return baseMime switch
        {
            "audio/x-m4a" or "audio/m4a" or "video/mp4" => "audio/mp4",
            "audio/webm" or "video/webm" => "audio/webm",
            "audio/ogg" => "audio/ogg",
            "audio/wav" or "audio/x-wav" or "audio/wave" => "audio/wav",
            "audio/mpeg" or "audio/mp3" => "audio/mp3",
            "audio/aac" => "audio/aac",
            "audio/3gpp" => "audio/3gpp",
            _ when baseMime.StartsWith("audio/") => baseMime,
            _ => "audio/mp4"
        };
    }

    private static string? ExtractCandidateJsonText(JsonElement root)
    {
        if (!root.TryGetProperty("candidates", out var candidates) ||
            candidates.ValueKind != JsonValueKind.Array ||
            candidates.GetArrayLength() == 0)
        {
            return null;
        }

        var first = candidates[0];
        if (!first.TryGetProperty("content", out var content) ||
            !content.TryGetProperty("parts", out var parts) ||
            parts.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        foreach (var part in parts.EnumerateArray())
        {
            if (part.TryGetProperty("text", out var textEl) && textEl.ValueKind == JsonValueKind.String)
            {
                return textEl.GetString();
            }
        }

        return null;
    }

    private static object BuildResponseSchema() => new
    {
        type = "OBJECT",
        required = new[] { "transcricao", "mensagemAssistente", "precisaEsclarecimento", "acoes" },
        properties = new
        {
            transcricao = new
            {
                type = "STRING",
                description = "Transcrição fiel em PT-PT do áudio enviado ou texto original do utilizador."
            },
            mensagemAssistente = new
            {
                type = "STRING",
                description = "Resposta curta e natural do assistente em PT-PT para mostrar no balão do chat."
            },
            precisaEsclarecimento = new
            {
                type = "BOOLEAN",
                description = "True quando falta informação essencial (ex: valor ou descrição) e nenhuma ação pôde ser executada."
            },
            acoes = new
            {
                type = "ARRAY",
                items = new
                {
                    type = "OBJECT",
                    required = new[] { "operacao", "tipo" },
                    properties = new
                    {
                        operacao = new
                        {
                            type = "STRING",
                            @enum = new[] { "criar", "atualizar", "anular" }
                        },
                        tipo = new
                        {
                            type = "STRING",
                            @enum = new[] { "despesa", "entrada" }
                        },
                        movimentoIdAlvo = new
                        {
                            type = "STRING",
                            nullable = true,
                            description = "ID do documento Firestore a atualizar ou anular (apenas para operacao atualizar ou anular)."
                        },
                        titulo = new
                        {
                            type = "STRING",
                            nullable = true,
                            description = "Loja ou descrição curta do movimento."
                        },
                        valor = new
                        {
                            type = "NUMBER",
                            nullable = true,
                            description = "Valor positivo em euros (ex: 34.50)."
                        },
                        categoria = new
                        {
                            type = "STRING",
                            nullable = true,
                            description = "Categoria exata do catálogo Stash."
                        },
                        dataIso = new
                        {
                            type = "STRING",
                            nullable = true,
                            description = "Data do movimento no formato YYYY-MM-DD."
                        },
                        quemNome = new
                        {
                            type = "STRING",
                            nullable = true,
                            description = "Nome do membro responsável pelo movimento."
                        }
                    }
                }
            }
        }
    };
}
