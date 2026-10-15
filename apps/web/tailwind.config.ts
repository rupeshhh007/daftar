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
        // Workspace dark theme
        workspace: {
          bg: "#0c0d11",
          surface: "#12141a",
          card: "#161822",
          hover: "#1b1e2b",
          border: "#232634",
          "border-subtle": "#1c1f2a",
          text: "#edebe6",
          muted: "#8d93a5",
          faint: "#4e5467",
        },
        // Editorial paper theme
        brand: {
          paper: "#f5efeb",
          "paper-light": "#faf6f3",
          ink: "#101114",
          accent: "#d2f832",
          "accent-hover": "#c1e828",
          terracotta: "#e06d53",
          peach: "#f4b896",
          lilac: "#c5baf7",
          mint: "#9fe3cc",
          slate: "#9096a2",
        },
        // Compatibility & Accent tokens
        accent: {
          lime: "#d2f832",
          "lime-hover": "#bef264",
          "lime-dim": "#84cc16",
          "lime-glow": "rgba(210, 248, 50, 0.15)",
        },
        graphite: {
          950: "#0c0d11",
          900: "#12141a",
          850: "#161822",
          800: "#1c202b",
          750: "#232634",
          700: "#2c3142",
          600: "#3d445c",
          500: "#586282",
        },
        offwhite: {
          DEFAULT: "#edebe6",
          dim: "#d8d6d0",
          muted: "#8d93a5",
          subtle: "#5a6175",
          faint: "#3a3f4e",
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
          '"Newsreader"',
          '"Fraunces"',
          '"Playfair Display"',
          "Georgia",
          "Cambria",
          '"Times New Roman"',
          "serif",
        ],
        editorial: [
          '"Newsreader"',
          '"Fraunces"',
          "Georgia",
          "serif",
        ],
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
        display: [
          "Space Grotesk",
          "Inter",
          "-apple-system",
          "sans-serif",
        ],
        headline: [
          "Space Grotesk",
          "Inter",
          "-apple-system",
          "sans-serif",
        ],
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
        "neo-accent": "3px 3px 0px #d2f832",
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
