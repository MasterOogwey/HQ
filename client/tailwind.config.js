export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        heading: ['"Space Grotesk"', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        surface: { DEFAULT: '#0d1117', raised: '#151b23', border: '#232b36' },
        accent: { up: '#3fb950', down: '#f85149', neutral: '#8b949e' },
      },
    },
  },
  plugins: [],
};
