import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#000000",
          900: "#09090b",
          850: "#0c0c0f",
          800: "#111114",
          750: "#16161a",
          700: "#1c1c21",
          600: "#27272e",
          500: "#3f3f46",
          400: "#71717a",
          300: "#a1a1aa",
          200: "#d4d4d8",
          100: "#ededed",
        },
        accent: "#3291ff",
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(255,255,255,0.06), 0 24px 80px -24px rgba(0,0,0,0.9)",
      },
      animation: {
        "fade-up": "fade-up 0.5s ease-out both",
        pulseSoft: "pulse-soft 2.4s ease-in-out infinite",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.45" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
