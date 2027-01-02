import * as stylex from "@stylexjs/stylex";
import { colors, fonts, radii } from "coatx/tokens.stylex";

export const ef = stylex.defineVars({
  bg: "#06070a",
  surface: "#090b10",
  surface2: "#10131b",
  line: "#1b1e27",
  lineStrong: "#2b303f",
  tick: "#4a5166",
  fg: "#f5f5f7",
  fgBody: "#b8bfce",
  fgMuted: "#7d8597",
  fgDim: "#525a6c",
  cyan: "#03dffa",
  cyanSoft: "rgba(3, 223, 250, 0.12)",
  cyanBorder: "rgba(3, 223, 250, 0.36)",
  red: "#ff5c77",
});

export const elmofireColors = stylex.createTheme(colors, {
  background: "#06070a",
  foreground: "#f5f5f7",
  card: "#090b10",
  cardForeground: "#f5f5f7",
  popover: "#0d1017",
  popoverForeground: "#f5f5f7",
  primary: "#f5f5f7",
  primaryForeground: "#06070a",
  secondary: "#10131b",
  secondaryForeground: "#f5f5f7",
  muted: "#10131b",
  mutedForeground: "#8a91a2",
  accent: "#131722",
  accentForeground: "#f5f5f7",
  border: "#1b1e27",
  input: "#2b303f",
  ring: "#03dffa",
  destructive: "#ff5c77",
  destructiveForeground: "#f5f5f7",
});

export const elmofireFonts = stylex.createTheme(fonts, {
  sans: '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  mono: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
});

export const elmofireRadii = stylex.createTheme(radii, {
  xs: "3px",
  sm: "4px",
  md: "6px",
  lg: "8px",
  xl: "10px",
  full: "9999px",
});
