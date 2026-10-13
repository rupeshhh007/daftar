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
        graphite: {
          950: "#0b0c10",
          900: "#111318",
          850: "#161922",
          800: "#1c202b",
          750: "#222735",
          700: "#282e3d",
          600: "#384156",
          500: "#4f5b77",
        },
        offwhite: {
          DEFAULT: "#f5f6f8",
          dim: "#e2e4e9",
          muted: "#9ca3af",
          subtle: "#6b7280",
          faint: "#4b5563",
        },
        accent: {
          lime: "#a3e635",
          "lime-hover": "#bef264",
          "lime-dim": "#65a30d",
          "lime-glow": "rgba(163, 230, 53, 0.12)",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      keyframes: {
        "pulse-subtle": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.6" },
        },
        "beacon": {
          "0%": { transform: "scale(0.95)", opacity: "0.8" },
          "50%": { transform: "scale(1.1)", opacity: "1" },
          "100%": { transform: "scale(0.95)", opacity: "0.8" },
        },
      },
      animation: {
        "pulse-subtle": "pulse-subtle 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "beacon": "beacon 2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
