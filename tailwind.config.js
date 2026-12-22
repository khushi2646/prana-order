/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
module.exports = {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ['./src/app/**/*.{js,ts,jsx,tsx,mdx}', './src/components/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        canvas: v('canvas'), surface: v('surface'), raised: v('raised'), sunken: v('sunken'),
        line: v('line'), 'line-strong': v('line-strong'),
        ink: v('ink'), 'ink-2': v('ink-2'), 'ink-3': v('ink-3'),
        brand: { DEFAULT: v('brand'), strong: v('brand-strong'), soft: v('brand-soft'), on: v('brand-on') },
        gold: { DEFAULT: v('gold'), soft: v('gold-soft') },
        danger: { DEFAULT: v('danger'), soft: v('danger-soft') },
        warn: { DEFAULT: v('warn'), soft: v('warn-soft') },
        ok: { DEFAULT: v('ok'), soft: v('ok-soft') },
        info: { DEFAULT: v('info'), soft: v('info-soft') },
        violet: { DEFAULT: v('violet'), soft: v('violet-soft') },
        sidebar: '#141513',
        cream: v('canvas'),
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'ui-serif', 'Georgia', 'serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: { '2xs': ['11px', '16px'], xs: ['12px', '16px'], sm: ['13px', '20px'], base: ['14px', '22px'], md: ['15px', '22px'] },
      borderRadius: { DEFAULT: '6px', md: '8px', lg: '10px', xl: '14px', '2xl': '18px' },
      boxShadow: {
        xs: '0 1px 0 rgb(var(--shadow) / 0.04)',
        card: '0 1px 2px rgb(var(--shadow) / 0.05), 0 0 0 1px rgb(var(--line) / 1)',
        lift: '0 6px 20px -6px rgb(var(--shadow) / 0.16), 0 0 0 1px rgb(var(--line) / 1)',
        pop: '0 16px 48px -12px rgb(var(--shadow) / 0.28), 0 0 0 1px rgb(var(--line) / 1)',
        focus: '0 0 0 3px rgb(var(--brand) / 0.18)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'rise-in': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
        'pop-in': { from: { opacity: '0', transform: 'scale(0.97)' }, to: { opacity: '1', transform: 'none' } },
        'slide-in-right': { from: { transform: 'translateX(100%)' }, to: { transform: 'none' } },
        'slide-in-up': { from: { transform: 'translateY(100%)' }, to: { transform: 'none' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        'fade-in': 'fade-in 140ms ease-out both',
        'rise-in': 'rise-in 180ms cubic-bezier(0.2,0.8,0.2,1) both',
        'pop-in': 'pop-in 130ms cubic-bezier(0.2,0.8,0.2,1) both',
        'slide-in-right': 'slide-in-right 220ms cubic-bezier(0.2,0.8,0.2,1) both',
        'slide-in-up': 'slide-in-up 220ms cubic-bezier(0.2,0.8,0.2,1) both',
      },
    },
  },
  plugins: [],
};
