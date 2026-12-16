/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx}", "./components/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        slate: { 950: "#0f172a" },
        solar: { 500: "#f59e0b", 600: "#d97706" }
      }
    }
  },
  plugins: []
};
