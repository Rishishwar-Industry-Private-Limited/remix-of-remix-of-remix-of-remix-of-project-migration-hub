export const publicPitchSections = [
  ['problem', 'Problem'], ['solution', 'Solution'], ['product', 'Product / service'], ['market', 'Market size'],
  ['business', 'Business & revenue model'], ['traction', 'Traction & customers'], ['competition', 'Competition & advantage'],
  ['financials', 'Financial performance & projections'], ['team', 'Founders & team'], ['ask', 'Funding requirement & utilization'], ['exit', 'Exit strategy'],
] as const;

export const publicBusinessFields = [
  ['legal_entity', 'Legal entity'], ['incorporation_date', 'Incorporation'], ['website', 'Website'], ['founders', 'Founders & co-founders'],
  ['problem', 'Problem statement'], ['solution', 'Proposed solution'], ['products', 'Products & services'], ['business_model', 'Business model'],
  ['revenue_model', 'Revenue model'], ['target_market', 'Target market'], ['advantage', 'Competitive advantage'], ['market_opportunity', 'Market opportunity'],
  ['growth_strategy', 'Growth strategy'], ['current_revenue', 'Current revenue'], ['monthly_revenue', 'Monthly revenue'], ['annual_revenue', 'Annual revenue'],
  ['net_profit', 'Net profit / loss'], ['monthly_expenses', 'Monthly expenses'], ['liabilities', 'Liabilities'], ['previous_funding', 'Previous funding'],
  ['projections', 'Revenue projections'], ['funding_purpose', 'Funding purpose'], ['utilization', 'Fund utilization'], ['funding_timeline', 'Funding timeline'], ['team', 'Team & advisors'],
] as const;

export function pickFields(source: Record<string, unknown>, fields: readonly (readonly [string, string])[]) {
  return fields.map(([key, label]) => ({ key, label, value: typeof source[key] === 'string' ? String(source[key]).trim().slice(0, 2000) : '' })).filter(field => field.value);
}
