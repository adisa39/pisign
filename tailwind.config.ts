import type { Config } from 'tailwindcss';

// Brand: deep ink + "signing ink" teal. Deliberately not Pi's purple and
// gold — Pi's listing rules ask apps to avoid Pi's official logo, colors
// and design elements.
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0F1B2A',
        paper: '#F5F6F3',
        line: '#E3E6E1',
        brand: {
          DEFAULT: '#0E8A6D',
          dark: '#0A5C4A',
          soft: '#E3F3EE',
        },
        accent: '#0E8A6D', // alias kept for older class names
        danger: '#C2410C',
      },
      borderRadius: {
        xl2: '1.25rem',
      },
      fontFamily: {
        sans: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,27,42,0.06), 0 4px 16px rgba(15,27,42,0.06)',
        sheet: '0 -8px 32px rgba(15,27,42,0.12)',
      },
    },
  },
  plugins: [],
};

export default config;
