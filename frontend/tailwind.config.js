/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Instrument Serif"', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        groundDark: '#0A0A09',
        surfaceDark: '#111110',
        groundLight: '#F2EFE9',
        inkLight: '#121210',
        inkPrimary: '#F2EFE9',
        inkSecondary: '#B5B0A6',
        inkMuted: '#9C988F',
        delta: '#8E9AAF',
        alpha: '#56CFE1',
        beta: '#F2EFE9',
        gamma: '#D9A441',
        vermilion: '#E85D2A',
        liveDot: '#B8F135',
      },
    },
  },
  plugins: [],
};
