import type { Config } from "tailwindcss";

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    "../../packages/office-scene/src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        studio: {
          paper: "var(--paper)",
          surface: "var(--surface)",
          ink: "var(--ink)",
          muted: "var(--muted)",
          line: "var(--line)",
          blue: "var(--blue)",
          teal: "var(--teal)",
          pink: "var(--pink)",
          yellow: "var(--yellow)",
        },
        // Legacy workspace names share the studio palette
        workspace: {
          bg: "#f5f1df",
          surface: "#faf7eb",
          card: "#f5f1df",
          hover: "#e9e4d2",
          border: "#a6a38d",
          "border-subtle": "#cfccba",
          text: "#272722",
          muted: "#656354",
          faint: "#656354",
        },
        // Editorial paper theme
        brand: {
          paper: "#f5efeb",
          "paper-light": "#faf6f3",
          ink: "#101114",
          accent: "#ede16a",
          "accent-hover": "#e4d554",
          terracotta: "#e06d53",
          peach: "#f4b896",
          lilac: "#c5baf7",
          mint: "#9fe3cc",
          slate: "#9096a2",
        },
        // Compatibility & Accent tokens
        accent: {
          lime: "#ede16a",
          "lime-hover": "#e4d554",
          "lime-dim": "#2458df",
          "lime-glow": "rgba(237, 225, 106, 0.15)",
        },
        graphite: {
          950: "#f5f1df",
          900: "#faf7eb",
          850: "#f5f1df",
          800: "#e9e4d2",
          750: "#a6a38d",
          700: "#cfccba",
          600: "#a6a38d",
          500: "#656354",
        },
        offwhite: {
          DEFAULT: "#272722",
          dim: "#35352d",
          muted: "#656354",
          subtle: "#656354",
          faint: "#656354",
        },
        // Swiss editorial paper & ink palette
        paper: {
          DEFAULT: "#F5F1E8",
          card: "#ECE7DC",
          surface: "#E3DEC3",
          border: "#DDD9CF",
          dark: "#2A2924",
        },
        ink: {
          DEFAULT: "#111310",
          pure: "#080907",
          panel: "#161814",
          card: "#1C1F1A",
          border: "#282B24",
          muted: "#6E6B63",
          subtle: "#8C887E",
        },
      },
      fontFamily: {
        serif: [
          '"Fraunces"',

          "Georgia",
          "Cambria",
          '"Times New Roman"',
          "serif",
        ],
        editorial: ['"Fraunces"', "Georgia", "serif"],
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        condensed: [
          '"Barlow Condensed"',
          "Anton",
          "Impact",
          "-apple-system",
          "sans-serif",
        ],
        display: ["Space Grotesk", "Inter", "-apple-system", "sans-serif"],
        headline: ["Space Grotesk", "Inter", "-apple-system", "sans-serif"],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "monospace",
        ],
      },
      boxShadow: {
        neo: "3px 3px 0px #000000",
        "neo-sm": "2px 2px 0px #000000",
        "neo-lg": "5px 5px 0px #000000",
        "neo-dark": "3px 3px 0px #000000",
        "neo-accent": "3px 3px 0px #ede16a",
      },
      keyframes: {
        "pulse-subtle": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.6" },
        },
        beacon: {
          "0%": { transform: "scale(0.95)", opacity: "0.8" },
          "50%": { transform: "scale(1.1)", opacity: "1" },
          "100%": { transform: "scale(0.95)", opacity: "0.8" },
        },
      },
      animation: {
        "pulse-subtle": "pulse-subtle 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        beacon: "beacon 2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
