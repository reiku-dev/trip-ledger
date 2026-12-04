export const CATEGORIES = [
  { id: 'food', label: 'Food', color: 'var(--c-food)' },
  { id: 'transport', label: 'Transport', color: 'var(--c-transport)' },
  { id: 'lodging', label: 'Lodging', color: 'var(--c-lodging)' },
  { id: 'activities', label: 'Activities', color: 'var(--c-activities)' },
  { id: 'shopping', label: 'Shopping', color: 'var(--c-shopping)' },
  { id: 'other', label: 'Other', color: 'var(--c-other)' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];
export const isCategory = (x: unknown): x is CategoryId => CATEGORIES.some(c => c.id === x);
export const categoryOf = (id: string) => CATEGORIES.find(c => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];

/** Guess a category from the description, used for old expenses and as a default. */
export function guessCategory(desc: string): CategoryId {
  const d = desc.toLowerCase();
  if (/(food|dinner|lunch|breakfast|meal|resto|restaurant|cafe|coffee|tea|bubble|ramen|bao|chicken|beef|squid|snack|mcdo|jollibee|7-?11|market|eat|drinks?|beer|bibimbap|dessert|taho)/.test(d)) return 'food';
  if (/(grab|uber|taxi|bus|train|mrt|hsr|ferry|flight|plane|gas|fuel|toll|parking|easycard|suica|transport|fare|van|jeep|boat|airport|naia)/.test(d)) return 'transport';
  if (/(hotel|airbnb|hostel|lodg|resort|room|stay|inn|accommodation)/.test(d)) return 'lodging';
  if (/(ticket|tour|entrance|museum|park|klook|activity|gatcha|gacha|show|pass|admission)/.test(d)) return 'activities';
  if (/(shop|watson|souvenir|pasalubong|mall|clothes|gift|store|cake)/.test(d)) return 'shopping';
  return 'other';
}
