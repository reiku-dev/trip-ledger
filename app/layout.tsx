import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';

// Inter, served from this site (no Google Fonts request), preloaded, with a fallback sized to match it,
// so text doesn't jump when the font arrives. The second file has ₱ and accented letters.
const inter = localFont({ src: './fonts/inter-latin.woff2', variable: '--font-inter', weight: '100 900', display: 'swap', adjustFontFallback: 'Arial', fallback: ['system-ui', 'Arial'] });
// Listed first in the font stack: it only has the extra glyphs, so everything else falls through to the main file.
const interExt = localFont({ src: './fonts/inter-latin-ext.woff2', variable: '--font-inter-ext', weight: '100 900', display: 'swap', preload: false, adjustFontFallback: false, fallback: [] });
import { Providers } from './providers';
import InstallPrompt from '@/components/InstallPrompt';
import { THEME_BOOT } from '@/lib/themes';
import './globals.css';

export const metadata: Metadata = {
  title: 'Trip Ledger',
  description: 'Split trip expenses with friends and keep a history of every trip.',
  manifest: '/manifest.webmanifest',
  icons: { icon: [{ url: '/icons/icon.svg', type: 'image/svg+xml' }, { url: '/icons/icon-192.png', sizes: '192x192' }], apple: '/icons/apple-180.png' },
  appleWebApp: { capable: true, title: 'Trip Ledger', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#eef1f4',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${interExt.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* Keep Chrome's install event so our own "Install app" panel can use it. */}
        <script dangerouslySetInnerHTML={{ __html: "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__bip=e;window.dispatchEvent(new Event('tl-bip'))});window.addEventListener('appinstalled',function(){window.__bip=null;window.dispatchEvent(new Event('tl-bip'))});" }} />
      </head>
      <body>
        <Providers>{children}<InstallPrompt /></Providers>
      </body>
    </html>
  );
}
