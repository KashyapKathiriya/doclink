import '@fontsource-variable/fraunces';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/fira-code';
import './globals.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Sentleaf',
  description: 'Share a PDF as a link, see which pages were read, and close the link when you want.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f5efe3' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
