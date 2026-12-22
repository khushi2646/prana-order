import type { Metadata, Viewport } from 'next';
import '../globals.css';
import { fontVars, themeScript } from '../fonts';
import Providers from '@/components/shell/Providers';
import AppShell from '@/components/shell/AppShell';

export const metadata: Metadata = { title: { default: 'Prana Order', template: '%s · Prana Order' }, description: 'Orders, catalogue and diamond stock for Prana' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#141513' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <Providers><AppShell>{children}</AppShell></Providers>
      </body>
    </html>
  );
}
