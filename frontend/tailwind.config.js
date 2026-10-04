/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          blue: '#0A84FF',
          red: '#FF453A',
          green: '#28BC4E',
          orange: '#FF9F1C',
          muted: '#86868B',
          text: '#F5F5F7',
        },
        phoenix: {
          bg: '#0d0f12',
          panel: '#15181e',
          border: '#242933',
          hover: '#1e232d',
          accent: '#6366f1',
          highlight: '#38bdf8',
          text: '#f1f5f9',
          muted: '#94a3b8',
        },
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
    },
  },
  plugins: [],
};
