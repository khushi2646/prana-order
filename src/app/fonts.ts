import { Inter, Instrument_Serif, JetBrains_Mono } from 'next/font/google';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const display = Instrument_Serif({ subsets: ['latin'], weight: '400', variable: '--font-display', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-mono', display: 'swap' });

export const fontVars = `${sans.variable} ${display.variable} ${mono.variable}`;

/** Runs before first paint so the saved light/dark choice never flashes. */
export const themeScript = `try{var t=localStorage.getItem('prana-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches&&localStorage.getItem('prana-theme-auto')==='1'))document.documentElement.dataset.theme='dark'}catch(e){}`;
