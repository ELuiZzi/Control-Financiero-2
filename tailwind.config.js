/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './App.tsx', './format.ts', './components/**/*.tsx'],
  theme: {
    extend: {
      // Poca altura: el teclado del celular está abierto
      screens: { short: { raw: '(max-height: 560px)' } },
      // Los valores de cada modo (claro y oscuro) están en index.css
      colors: {
        'page': 'rgb(var(--page) / <alpha-value>)',
        'surface': 'rgb(var(--surface) / <alpha-value>)',
        'raised': 'rgb(var(--raised) / <alpha-value>)',
        'ink': 'rgb(var(--ink) / <alpha-value>)',
        'on-ink': 'rgb(var(--on-ink) / <alpha-value>)',
        'positive': 'rgb(var(--positive) / <alpha-value>)',
        'negative': 'rgb(var(--negative) / <alpha-value>)',
        'warning': 'rgb(var(--warning) / <alpha-value>)',
        'link': 'rgb(var(--link) / <alpha-value>)',
        gray: {
          50: 'rgb(var(--gray-50) / <alpha-value>)',
          100: 'rgb(var(--gray-100) / <alpha-value>)',
          200: 'rgb(var(--gray-200) / <alpha-value>)',
          300: 'rgb(var(--gray-300) / <alpha-value>)',
          400: 'rgb(var(--gray-400) / <alpha-value>)',
          500: 'rgb(var(--gray-500) / <alpha-value>)',
          600: 'rgb(var(--gray-600) / <alpha-value>)',
          700: 'rgb(var(--gray-700) / <alpha-value>)',
          800: 'rgb(var(--gray-800) / <alpha-value>)',
          900: 'rgb(var(--gray-900) / <alpha-value>)',
        },
      },
    },
  },
};
