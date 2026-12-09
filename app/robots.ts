import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/guides';

// Public: guides, sign-in, privacy, terms. Everything else is private to signed-in users and not worth crawling.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: ['/guides', '/login', '/privacy', '/terms', '/delete-account'], disallow: ['/api/', '/trip', '/join', '/report', '/profile', '/new', '/map', '/wrapped', '/recap', '/calendar', '/spending', '/convert', '/auth/', '/reset-password'] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
