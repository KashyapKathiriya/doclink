// Vercel sets the production domain. SITE_URL overrides it, for a custom domain or another host.
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const SITE_URL = (process.env.SITE_URL || (vercel ? `https://${vercel}` : 'http://localhost:3000')).replace(/\/+$/, '');

export const TITLE = 'Sentleaf: send a PDF as a link you can revoke';

export const DESCRIPTION = 'Share a PDF as a link, see which pages were read, and close the link when you want.';
