/**
 * Pairlight's design system: dark, quiet and precise. Near-black surfaces, hairline borders instead of
 * shadows, one soft cyan accent used only for primary actions, the active chip and match highlights.
 * Everything else is greyscale; speakers' photos and videos are the colour on the page.
 */
export const color = {
  bg: "#0B0D10",
  surface: "#111419", // cards
  raised: "#161A20", // inputs, hovered cards
  line: "#232832", // hairline borders
  lineStrong: "#2F3541",
  text: "#E9EDF2",
  muted: "#9AA4B1", // secondary text (AA on bg and surface)
  faint: "#6B7480", // labels and meta only, never body copy
  accent: "#7DD8E6", // soft cyan
  accentPressed: "#5FC6D6",
  accentInk: "#05181C", // text on the accent
  accentSoft: "rgba(125, 216, 230, 0.10)",
  accentLine: "rgba(125, 216, 230, 0.35)",
  good: "#7BD6A0",
  warn: "#E8C170",
  danger: "#F08A8A",
  dangerSoft: "rgba(240, 138, 138, 0.10)",
};

/** 8px spacing scale. */
export const space = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32, xxl: 48, xxxl: 72 };
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };
export const maxWidth = 1200;

export const font = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
};

/** One type scale. Headings are tight; body has generous line height. Numbers use tabular figures. */
export const type = {
  display: { fontFamily: font.semibold, fontSize: 52, lineHeight: 58, letterSpacing: -1.6, color: color.text },
  h1: { fontFamily: font.semibold, fontSize: 36, lineHeight: 42, letterSpacing: -0.9, color: color.text },
  h2: { fontFamily: font.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.4, color: color.text },
  h3: { fontFamily: font.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.2, color: color.text },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 26, color: color.text },
  bodyMuted: { fontFamily: font.regular, fontSize: 16, lineHeight: 26, color: color.muted },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: color.muted },
  label: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: color.muted, letterSpacing: 0.1 },
  eyebrow: { fontFamily: font.semibold, fontSize: 12, lineHeight: 16, color: color.faint, letterSpacing: 1.2, textTransform: "uppercase" as const },
  number: { fontFamily: font.semibold, fontVariant: ["tabular-nums" as const], color: color.text },
};

/** Calm motion: short easing on hover, chip changes and transitions. */
export const motion = { fast: 150, base: 200, slow: 250 };
