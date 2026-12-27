import '@fontsource-variable/fraunces';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/fira-code';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { DESCRIPTION, SITE_URL, TITLE } from '@/lib/site';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: 'Sentleaf',
  // No title here: the signed-in and reader pages render their own <title>, and a default would win over it.
  description: DESCRIPTION,
  openGraph: { type: 'website', siteName: 'Sentleaf', title: TITLE, description: DESCRIPTION },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f5efe3' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
