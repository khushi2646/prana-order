import type { Metadata } from 'next';
import '../globals.css';
import { fontVars } from '../fonts';
import ThemeProvider from '@/components/shell/ThemeProvider';

export const metadata: Metadata = { title: 'Sign in · Prana Order' };

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars} suppressHydrationWarning>
      <body><ThemeProvider>{children}</ThemeProvider></body>
    </html>
  );
}
