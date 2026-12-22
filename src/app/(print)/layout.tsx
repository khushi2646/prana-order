import type { Metadata } from 'next';
import '../globals.css';
import { fontVars } from '../fonts';
import ThemeProvider from '@/components/shell/ThemeProvider';
import PrintProviders from '@/components/order-detail/PrintProviders';

export const metadata: Metadata = { title: 'Order summary · Prana Order' };

// Printable pages: no app shell, always light and white.
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars} suppressHydrationWarning>
      <body style={{ margin: 0, padding: 0, background: 'white' }}>
        <ThemeProvider forced="light"><PrintProviders>{children}</PrintProviders></ThemeProvider>
      </body>
    </html>
  );
}
