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
          100: "rgb(var(--navy-50-rgb) / <alpha-value>)",
          500: "rgb(var(--navy-3-rgb) / <alpha-value>)",
          700: "rgb(var(--navy-rgb) / <alpha-value>)",
          800: "var(--deep-3)",
          900: "var(--deep-2)",
          950: "var(--deep-1)",
        },
        edred: {
          DEFAULT: "rgb(var(--red-rgb) / <alpha-value>)",
          50: "rgb(var(--edred-50-rgb) / <alpha-value>)",
          600: "rgb(var(--red-rgb) / <alpha-value>)",
        },
        gold: {
          DEFAULT: "rgb(var(--gold-rgb) / <alpha-value>)",
          50: "rgb(var(--gold-50-rgb) / <alpha-value>)",
        },
        edgreen: {
          DEFAULT: "rgb(var(--green-rgb) / <alpha-value>)",
          50: "rgb(var(--edgreen-50-rgb) / <alpha-value>)",
        },
        edorange: {
          DEFAULT: "rgb(var(--orange-rgb) / <alpha-value>)",
          50: "rgb(var(--edorange-50-rgb) / <alpha-value>)",
        },
        edpurple: {
          DEFAULT: "rgb(var(--purple-rgb) / <alpha-value>)",
          50: "rgb(var(--edpurple-50-rgb) / <alpha-value>)",
        },
        edteal: {
          DEFAULT: "rgb(var(--teal-rgb) / <alpha-value>)",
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
        // Each theme sets how round its corners are.
        DEFAULT: "calc(10px * var(--round))",
        md: "calc(6px * var(--round))",
        lg: "calc(8px * var(--round))",
        xl: "calc(12px * var(--round))",
        "2xl": "calc(16px * var(--round))",
      },
      boxShadow: {
        soft: "var(--shadow)",
        card: "var(--shadow-2)",
        deep: "var(--shadow-2)",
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
