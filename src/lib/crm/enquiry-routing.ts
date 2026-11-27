export const serviceEnquiryNames = ['Business Research, Analysis & Strategy', 'Business Funding', 'Sales & Revenue Growth', 'Business Transformation', 'Manpower Service', 'Startup & Business Incubation Centers'] as const;
export const customerCategories = ['mentor', 'investor', 'startup', 'business'] as const;

export function needsServiceTicket(source: string, category = '') {
  return source === 'contact' || source === 'service' || (source === 'registration' && customerCategories.some(c => c === category));
}

export function enquiryCoordinator(kind: 'contact' | 'service', code: string) {
  return kind === 'contact' ? '' : code.trim().toUpperCase();
}

export function waitsForSupport(kind: string, resolvedOwner: string | null) {
  return kind === 'contact' || !resolvedOwner;
}