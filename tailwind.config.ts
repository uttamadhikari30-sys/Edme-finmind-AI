import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-dm-sans)", "system-ui", "sans-serif"],
        serif: ["var(--font-cormorant)", "Georgia", "serif"],
        mono: ["var(--font-jetbrains)", "ui-monospace", "monospace"],
      },
      colors: {
        navy: {
          DEFAULT: "rgb(var(--navy-rgb) / <alpha-value>)",
          50: "rgb(var(--navy-50-rgb) / <alpha-value>)",
          100: "#d3dbf1",
          500: "#2a4cc0",
          700: "rgb(var(--navy-rgb) / <alpha-value>)",
          800: "#0f1e4e",
          900: "#0c1e50",
          950: "#050d24",
        },
        edred: {
          DEFAULT: "rgb(var(--red-rgb) / <alpha-value>)",
          50: "rgb(var(--edred-50-rgb) / <alpha-value>)",
          600: "#b8101f",
        },
        gold: {
          DEFAULT: "#C8952A",
          50: "rgb(var(--gold-50-rgb) / <alpha-value>)",
        },
        edgreen: {
          DEFAULT: "#00a878",
          50: "rgb(var(--edgreen-50-rgb) / <alpha-value>)",
        },
        edorange: {
          DEFAULT: "#e07b1a",
          50: "rgb(var(--edorange-50-rgb) / <alpha-value>)",
        },
        edpurple: {
          DEFAULT: "#7c3aed",
          50: "rgb(var(--edpurple-50-rgb) / <alpha-value>)",
        },
        edteal: {
          DEFAULT: "#0891b2",
          50: "rgb(var(--edteal-50-rgb) / <alpha-value>)",
        },
        bg: {
          DEFAULT: "rgb(var(--bg-rgb) / <alpha-value>)",
          alt: "rgb(var(--bg-2-rgb) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "rgb(var(--text-rgb) / <alpha-value>)",
          muted: "rgb(var(--text-2-rgb) / <alpha-value>)",
          subtle: "rgb(var(--text-3-rgb) / <alpha-value>)",
        },
        // Surface token — swaps with light/dark mode (replaces literal bg-white)
        card: {
          DEFAULT: "rgb(var(--surface-rgb) / <alpha-value>)",
          alt: "rgb(var(--surface-2-rgb) / <alpha-value>)",
        },
      },
      borderRadius: {
        DEFAULT: "14px",
      },
      boxShadow: {
        soft: "0 2px 16px rgba(28,54,135,0.07)",
        card: "0 8px 40px rgba(28,54,135,0.14)",
        deep: "0 24px 72px rgba(28,54,135,0.18)",
      },
      animation: {
        "fade-up": "fadeUp 0.26s ease-out",
        blink: "blink 2s infinite",
      },
      keyframes: {
        fadeUp: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        blink: {
          "0%,100%": { opacity: "1" },
          "50%": { opacity: "0.25" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
