// Categorias do Pluggy (vêm em inglês) → português, e o que não conta como gasto.

const TRANSLATIONS: Record<string, string> = {
  "Income": "Renda",
  "Salary": "Salário",
  "Loans and financing": "Empréstimos",
  "Investments": "Investimentos",
  "Same person transfer": "Transferência própria",
  "Transfers": "Transferências",
  "Transfer - PIX": "PIX",
  "Transfer - TED": "TED",
  "Transfer - Bank slip": "Boleto",
  "Credit card payment": "Pagamento de fatura",
  "Legal obligations": "Obrigações legais",
  "Services": "Serviços",
  "Telecommunications": "Telecomunicações",
  "Internet": "Internet",
  "Mobile": "Celular",
  "Shopping": "Compras",
  "Online shopping": "Compras online",
  "Electronics": "Eletrônicos",
  "Clothing": "Roupas",
  "Digital services": "Serviços digitais",
  "Video streaming": "Streaming",
  "Music streaming": "Streaming",
  "Groceries": "Mercado",
  "Food and drinks": "Alimentação",
  "Eating out": "Restaurantes",
  "Food delivery": "Delivery",
  "Travel": "Viagem",
  "Donations": "Doações",
  "Gambling": "Apostas",
  "Taxes": "Impostos",
  "Bank fees": "Tarifas bancárias",
  "Housing": "Moradia",
  "Rent": "Aluguel",
  "Utilities": "Contas da casa",
  "Electricity": "Energia",
  "Water": "Água",
  "Healthcare": "Saúde",
  "Pharmacy": "Farmácia",
  "Dentist": "Dentista",
  "Transportation": "Transporte",
  "Taxi and ride-hailing": "Táxi e apps",
  "Public transportation": "Transporte público",
  "Gas stations": "Combustível",
  "Parking": "Estacionamento",
  "Vehicle maintenance": "Manutenção do veículo",
  "Insurance": "Seguros",
  "Leisure": "Lazer",
  "Sports": "Esportes",
  "Gyms and fitness centers": "Academia",
  "Tickets": "Ingressos",
  "Education": "Educação",
  "University": "Faculdade",
  "Pets": "Pets",
  "School": "Cursos",
  "Credit card fees": "Tarifas do cartão",
  "Tax on financial operations": "IOF",
  "Wellness and fitness": "Academia e bem-estar",
  "Wellness": "Bem-estar",
  "Pharmacy and drugstores": "Farmácia",
  "Bars": "Bares",
  "Restaurants": "Restaurantes",
  "Supermarkets": "Mercado",
  "Houseware": "Casa",
  "Entertainment": "Entretenimento",
  "Gaming": "Jogos",
  "Bookstore": "Livros",
  "Accommodation": "Hospedagem",
  "Airport and airlines": "Passagens aéreas",
  "Automotive": "Automotivo",
  "Mutual funds": "Fundos de investimento",
};

/** Movimentações que não são gasto (dinheiro só mudou de lugar). */
const NOT_SPENDING = new Set([
  "Same person transfer",
  "Credit card payment",
  "Investments",
  "Automatic investment",
  "Fixed income",
  "Variable income",
  "Investment funds",
  "Mutual funds",
  "Proceeds interests and dividends",
]);

/** Categorias essenciais: o plano de ação não sugere cortes nelas. */
export const ESSENTIAL = new Set([
  "Educação", "Faculdade", "Moradia", "Aluguel", "Contas da casa", "Energia", "Água",
  "Saúde", "Farmácia", "Dentista", "Impostos", "Seguros", "Empréstimos", "Obrigações legais",
  "Tarifas bancárias", "Tarifas do cartão", "IOF", "Cursos", "Internet", "Celular", "Telecomunicações", "Mercado",
]);

export const UNCATEGORIZED = "Sem categoria";

/** Regras pela descrição, quando o Pluggy classifica de forma inconsistente. */
const DESCRIPTION_RULES: { pattern: RegExp; category: string }[] = [
  { pattern: /cons[oó]rcio/i, category: "Consórcio" },
];

function ruleFor(description: string) {
  return DESCRIPTION_RULES.find((r) => r.pattern.test(description))?.category;
}

export function translateCategory(category: string | null, description = ""): string {
  const byRule = ruleFor(description);
  if (byRule) return byRule;
  if (!category) return UNCATEGORIZED;
  return TRANSLATIONS[category] ?? category;
}

const NOT_SPENDING_DESCRIPTION = /pagamento de fatura|pagto fatura|pag fatura/i;

export function isSpending(direction: string, category: string | null, description = ""): boolean {
  return direction === "DEBIT"
    && (!!ruleFor(description) || !(category && NOT_SPENDING.has(category)))
    && !NOT_SPENDING_DESCRIPTION.test(description);
}
