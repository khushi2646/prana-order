import type { Metadata, Viewport } from 'next';
import '../globals.css';
import { fontVars } from '../fonts';
import ThemeProvider from '@/components/shell/ThemeProvider';
import Providers from '@/components/shell/Providers';
import AppShell from '@/components/shell/AppShell';

export const metadata: Metadata = { title: { default: 'Prana Order', template: '%s · Prana Order' }, description: 'Orders, catalogue and diamond stock for Prana' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#0c0c0e' }] };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars} suppressHydrationWarning>
      <body>
        <ThemeProvider><Providers><AppShell>{children}</AppShell></Providers></ThemeProvider>
      </body>
    </html>
  );
}
