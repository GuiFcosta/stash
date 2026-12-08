using System.Globalization;
using System.Text;

namespace Stash.Api.Services;

public static class CategoriesCatalog
{
    public static readonly IReadOnlyList<string> ExpenseCategories =
    [
        "Mercado",
        "Restaurantes",
        "Casa",
        "Subscrições",
        "Saúde",
        "Transportes",
        "Lazer",
        "Compras",
        "Educação",
        "Animais",
        "Presentes",
        "Outros"
    ];

    public static readonly IReadOnlyList<string> IncomeCategories =
    [
        "Salário",
        "Extra",
        "Vendas",
        "Reembolso",
        "Investimentos",
        "Presente",
        "Outros"
    ];

    public static string NormalizeTipo(string? rawTipo)
    {
        if (string.IsNullOrWhiteSpace(rawTipo))
            return "despesa";

        var clean = RemoveDiacritics(rawTipo.Trim().ToLowerInvariant());
        return clean is "entrada" or "ganho" or "receita" or "rendimento" or "income"
            ? "entrada"
            : "despesa";
    }

    public static string NormalizeCategory(string? rawCategory, string tipo)
    {
        var validList = NormalizeTipo(tipo) == "entrada" ? IncomeCategories : ExpenseCategories;
        if (string.IsNullOrWhiteSpace(rawCategory))
            return "Outros";

        var trimmed = rawCategory.Trim();
        var exact = validList.FirstOrDefault(c => string.Equals(c, trimmed, StringComparison.OrdinalIgnoreCase));
        if (exact is not null)
            return exact;

        var normalizedTarget = RemoveDiacritics(trimmed.ToLowerInvariant());
        var fuzzy = validList.FirstOrDefault(c =>
            RemoveDiacritics(c.ToLowerInvariant()) == normalizedTarget);

        if (fuzzy is not null)
            return fuzzy;

        // Sinónimos comuns em PT-PT / PT-BR
        if (NormalizeTipo(tipo) == "despesa")
        {
            return normalizedTarget switch
            {
                "supermercado" or "mercearia" or "alimentacao" => "Mercado",
                "restaurante" or "cafe" or "almoco" or "jantar" or "comida" => "Restaurantes",
                "assinaturas" or "subscricao" or "streaming" => "Subscrições",
                "farmacia" or "medico" or "hospital" => "Saúde",
                "transporte" or "combustivel" or "gasolina" or "uber" or "portagem" => "Transportes",
                "habitação" or "habitacao" or "renda" or "contas" => "Casa",
                "roupa" or "loja" => "Compras",
                "escola" or "curso" or "livros" => "Educação",
                "veterinario" or "pet" => "Animais",
                "prenda" or "prendas" or "presente" => "Presentes",
                _ => "Outros"
            };
        }

        return normalizedTarget switch
        {
            "ordenado" or "vencimento" or "salario" => "Salário",
            "freelance" or "bonus" => "Extra",
            "venda" => "Vendas",
            "devolucao" or "estorno" => "Reembolso",
            "dividendos" or "juros" or "investimento" => "Investimentos",
            "prenda" or "presentes" => "Presente",
            _ => "Outros"
        };
    }

    private static string RemoveDiacritics(string text)
    {
        var normalizedString = text.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalizedString.Length);

        foreach (var c in normalizedString)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                sb.Append(c);
        }

        return sb.ToString().Normalize(NormalizationForm.FormC);
    }
}
