/**
 * Colours of every page, in one place. Tailwind's names stay the same (slate = greys, blue = buttons and links).
 */
tailwind.config = {
  theme: {
    extend: {
      colors: {
        slate: { 100: '#eef2f3', 200: '#dde3e6', 300: '#c3ccd1', 400: '#9aa6ad', 500: '#7d8990', 600: '#3d474d', 700: '#2a3237', 800: '#1d2327', 900: '#15191c', 950: '#0e1113' },
        blue: { 300: '#a5c8ff', 400: '#7db0ff', 500: '#3d7ff0', 600: '#2b6de0' }
      }
    }
  }
};
