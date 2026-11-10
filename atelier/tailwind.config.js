/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        atelier: {
          bg: '#08090d',
          canvas: '#0f1118',
          sidebar: '#12151d',
          panel: '#151924',
          border: 'rgba(255, 255, 255, 0.08)',
          accent: '#6366f1',
          highlight: '#38bdf8',
        },
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        mono: ['Fira Code', 'monospace'],
      },
    },
  },
  plugins: [],
};
