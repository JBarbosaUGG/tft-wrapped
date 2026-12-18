import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        barlow: ['var(--font-barlow)', 'sans-serif'],
        sans: ['var(--font-inter)', 'sans-serif'],
      },
      colors: {
        navy: { 950: '#0a0a1a', 900: '#11112A', 800: '#191937', 700: '#25254B', 600: '#383864' },
        gold: { 400: '#F4C874', 500: '#D3A752' },
        lavender: '#CDDCFE',
      },
    },
  },
  plugins: [],
}
export default config
