import type { Metadata } from 'next';
import '../globals.css';
import { fontVars, themeScript } from '../fonts';

export const metadata: Metadata = { title: 'Sign in · Prana Order' };

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
