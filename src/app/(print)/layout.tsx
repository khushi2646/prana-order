import type { Metadata } from 'next';
import '../globals.css';
import { fontVars } from '../fonts';
import PrintProviders from '@/components/order-detail/PrintProviders';

export const metadata: Metadata = { title: 'Order summary · Prana Order' };

// Printable pages: no app shell, always light and white.
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars}>
      <body style={{ margin: 0, padding: 0, background: 'white' }}>
        <PrintProviders>{children}</PrintProviders>
      </body>
    </html>
  );
}
