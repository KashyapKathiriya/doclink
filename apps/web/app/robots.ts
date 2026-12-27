import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

// Private pages send a noindex header, which a crawler can only obey if it may request them.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: '/api/' }, sitemap: `${SITE_URL}/sitemap.xml` };
}
