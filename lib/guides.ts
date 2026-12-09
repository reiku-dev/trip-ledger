// Public guides: useful on their own, readable without an account, and listed in the sitemap.
export const SITE = 'https://mytrip-ledger.vercel.app';

export interface Guide { slug: string; title: string; description: string; updated: string; emoji: string }

export const GUIDES: Guide[] = [
  { slug: 'split-expenses', emoji: '🧮', updated: '2026-12-09',
    title: 'How to split expenses fairly on a group trip',
    description: 'Equal splits, exact amounts, shares, itemized bills and several payers, with worked peso examples, and how to settle up with the fewest transfers.' },
  { slug: 'common-fund', emoji: '👛', updated: '2026-12-09',
    title: 'Running a common fund (ambagan) on a barkada trip',
    description: 'When a shared kitty makes sense, how much to collect, who should hold it, how to track what it paid for, and what to do with what is left.' },
  { slug: 'arrival-forms', emoji: '🛂', updated: '2026-12-09',
    title: 'eTravel and arrival cards: the online forms to fill in before you fly',
    description: 'The Philippines’ eTravel and the free official arrival forms of popular destinations in Asia and beyond, when to fill them in, and how to avoid fake sites that charge a fee.' },
  { slug: 'travel-budget', emoji: '📊', updated: '2026-12-09',
    title: 'How to set a trip budget and stick to it',
    description: 'Build a budget per category, turn it into a daily allowance, track spending while you travel, and adjust before you run out.' },
  { slug: 'installments', emoji: '🗓️', updated: '2026-12-09',
    title: 'Paying back a shared booking in installments',
    description: 'When one friend books the hotel or flights for everyone and the rest pay them back monthly: how to agree on it, schedule it and keep track.' },
  { slug: 'foreign-currency', emoji: '💱', updated: '2026-12-09',
    title: 'Tracking trip expenses in two currencies',
    description: 'Record what you spend in the local currency, convert to pesos at one agreed rate, and avoid the rounding and rate arguments when it is time to settle up.' },
];

export const guide = (slug: string) => GUIDES.find(g => g.slug === slug)!;
