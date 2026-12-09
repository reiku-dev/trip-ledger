import type { MetadataRoute } from 'next';
import { GUIDES, SITE } from '@/lib/guides';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE}/guides`, changeFrequency: 'monthly', priority: 0.9 },
    ...GUIDES.map(g => ({ url: `${SITE}/guides/${g.slug}`, lastModified: g.updated, changeFrequency: 'monthly' as const, priority: 0.8 })),
    { url: `${SITE}/login`, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${SITE}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${SITE}/terms`, changeFrequency: 'yearly', priority: 0.3 },
  ];
}
