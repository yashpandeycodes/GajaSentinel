export const DESIGN_TOKENS = {
  colors: {
    background: "#F4F5F2",
    sidebar: "#F8F9F6",
    surface: "#FCFCFA",
    surfaceSecondary: "#F0F2EE",
    surfaceRecessed: "#E9ECE7",
    primary: "#245C43",
    primaryHover: "#1B4934",
    primarySoft: "#E2EDE4",
    sage: "#8DAA91",
    olive: "#68785B",
    foreground: "#202820",
    textSecondary: "#626D65",
    textMuted: "#737D75",
    border: "#DDE2DB",
    success: "#2F855A",
    warning: "#B7791F",
    danger: "#C24141",
    info: "#426A9C",
  },
  radii: {
    sm: "8px",
    md: "12px",
    lg: "16px",
  },
  transitions: {
    fast: "150ms cubic-bezier(0.2, 0, 0, 1)",
    base: "200ms cubic-bezier(0.2, 0, 0, 1)",
  },
} as const;

export type SemanticTone =
  | "success"
  | "info"
  | "warning"
  | "critical"
  | "olive"
  | "neutral";
