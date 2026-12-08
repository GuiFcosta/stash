using System.Text.Json.Serialization;

namespace Stash.Api.Models;

public sealed record FamilyMemberInfo(
    string Uid,
    string Nome,
    string Email,
    string Role
);

public sealed record UserFamilyContext(
    string Uid,
    string UserName,
    string FamilyId,
    string FamilyName,
    string Modo,
    IReadOnlyList<FamilyMemberInfo> Members
);

public sealed class ChatMovementSummary
{
    [JsonPropertyName("acao")]
    public string Acao { get; set; } = "criado"; // criado | atualizado | anulado

    [JsonPropertyName("colecao")]
    public string Colecao { get; set; } = "gastos_variaveis"; // gastos_variaveis | entradas

    [JsonPropertyName("movimentoId")]
    public string MovimentoId { get; set; } = string.Empty;

    [JsonPropertyName("tipo")]
    public string Tipo { get; set; } = "despesa"; // despesa | entrada

    [JsonPropertyName("titulo")]
    public string Titulo { get; set; } = string.Empty;

    [JsonPropertyName("valor")]
    public double Valor { get; set; }

    [JsonPropertyName("categoria")]
    public string Categoria { get; set; } = "Outros";

    [JsonPropertyName("data")]
    public string Data { get; set; } = string.Empty; // DD/MM

    [JsonPropertyName("mesReferencia")]
    public string MesReferencia { get; set; } = string.Empty; // YYYY-MM

    [JsonPropertyName("quem")]
    public string Quem { get; set; } = string.Empty;

    [JsonPropertyName("quemUid")]
    public string QuemUid { get; set; } = string.Empty;

    [JsonPropertyName("anulado")]
    public bool Anulado { get; set; }
}

public sealed class ChatMessageDto
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("uid")]
    public string Uid { get; set; } = string.Empty;

    [JsonPropertyName("familyId")]
    public string FamilyId { get; set; } = string.Empty;

    [JsonPropertyName("autor")]
    public string Autor { get; set; } = "utilizador"; // utilizador | assistente

    [JsonPropertyName("origemInput")]
    public string OrigemInput { get; set; } = "texto"; // audio | texto

    [JsonPropertyName("texto")]
    public string Texto { get; set; } = string.Empty;

    [JsonPropertyName("timestamp")]
    public long Timestamp { get; set; }

    [JsonPropertyName("movimentos")]
    public List<ChatMovementSummary> Movimentos { get; set; } = [];
}

public sealed class SendChatTextJsonRequest
{
    [JsonPropertyName("texto")]
    public string? Texto { get; set; }

    [JsonPropertyName("timezone")]
    public string? Timezone { get; set; }

    [JsonPropertyName("dataLocalIso")]
    public string? DataLocalIso { get; set; }
}

public sealed class SendChatMessageResponse
{
    [JsonPropertyName("mensagemUtilizador")]
    public required ChatMessageDto MensagemUtilizador { get; init; }

    [JsonPropertyName("mensagemAssistente")]
    public required ChatMessageDto MensagemAssistente { get; init; }
}

public sealed class GeminiExtractionResponse
{
    [JsonPropertyName("transcricao")]
    public string Transcricao { get; set; } = string.Empty;

    [JsonPropertyName("mensagemAssistente")]
    public string MensagemAssistente { get; set; } = string.Empty;

    [JsonPropertyName("precisaEsclarecimento")]
    public bool PrecisaEsclarecimento { get; set; }

    [JsonPropertyName("acoes")]
    public List<GeminiTransactionAction> Acoes { get; set; } = [];
}

public sealed class GeminiTransactionAction
{
    [JsonPropertyName("operacao")]
    public string Operacao { get; set; } = "criar"; // criar | atualizar | anular

    [JsonPropertyName("tipo")]
    public string Tipo { get; set; } = "despesa"; // despesa | entrada

    [JsonPropertyName("movimentoIdAlvo")]
    public string? MovimentoIdAlvo { get; set; }

    [JsonPropertyName("titulo")]
    public string? Titulo { get; set; }

    [JsonPropertyName("valor")]
    public double? Valor { get; set; }

    [JsonPropertyName("categoria")]
    public string? Categoria { get; set; }

    [JsonPropertyName("dataIso")]
    public string? DataIso { get; set; } // YYYY-MM-DD

    [JsonPropertyName("quemNome")]
    public string? QuemNome { get; set; }
}
