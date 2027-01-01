import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        main: "var(--bg-main)",
        surface: "var(--surface)",
        "surface-soft": "var(--surface-soft)",
        line: "var(--border)",
        primary: "var(--primary)",
        accent: "var(--accent)",
        ink: "var(--text-main)",
        muted: "var(--text-muted)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        pink: "0 10px 30px -12px rgba(230,139,190,0.55)",
        soft: "0 4px 18px -8px rgba(74,35,56,0.18)",
      },
    },
  },
  plugins: [],
};
export default config;
