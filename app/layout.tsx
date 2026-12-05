import type { Metadata, Viewport } from 'next';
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
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* Keep Chrome's install event so our own "Install app" panel can use it. */}
        <script dangerouslySetInnerHTML={{ __html: "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__bip=e;window.dispatchEvent(new Event('tl-bip'))});window.addEventListener('appinstalled',function(){window.__bip=null;window.dispatchEvent(new Event('tl-bip'))});" }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700;12..96,800&family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap"
        />
      </head>
      <body>
        <Providers>{children}<InstallPrompt /></Providers>
      </body>
    </html>
  );
}
