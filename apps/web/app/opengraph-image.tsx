import { ImageResponse } from 'next/og';
import { TITLE } from '@/lib/site';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = TITLE;

export default function Image() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 96, background: '#f5efe3', color: '#231d16' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, fontSize: 48 }}>
        <svg width="80" height="80" viewBox="0 0 24 24">
          <path d="M5.5 18.5C5.5 10.5 10.5 5.5 18.5 5.5C18.5 13.5 13.5 18.5 5.5 18.5Z" fill="#b4472b" />
          <path d="M5.5 18.5L13 11" stroke="#f5efe3" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        Sentleaf
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 56, fontSize: 80, letterSpacing: -2 }}>
        <span>Know what happens after</span>
        <span style={{ color: '#b4472b' }}>you press send.</span>
      </div>
      <div style={{ marginTop: 36, fontSize: 32, color: '#6f6455' }}>Share a PDF as a link you can revoke, and see which pages were read.</div>
    </div>,
    size,
  );
}
