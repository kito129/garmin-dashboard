// The Material Design colors the app draws with (https://m2.material.io/design/color/the-color-system.html).
// Only the tones in use are listed; the palette in chart-theme.ts is the one place that picks from here.
export const MATERIAL = {
  red: { 200: "#EF9A9A", 400: "#EF5350", 600: "#E53935", 900: "#B71C1C" },
  pink: { 400: "#EC407A", 600: "#D81B60" },
  purple: { 400: "#AB47BC", 600: "#8E24AA" },
  deepPurple: { 200: "#B39DDB", 300: "#9575CD", 400: "#7E57C2", 600: "#5E35B1", 800: "#4527A0" },
  indigo: { 100: "#C5CAE9", 200: "#9FA8DA", 400: "#5C6BC0", 600: "#3949AB", 700: "#303F9F", 800: "#283593" },
  blue: { 400: "#42A5F5", 600: "#1E88E5", 800: "#1565C0" },
  lightBlue: { 400: "#29B6F6", 700: "#0288D1" },
  teal: { 200: "#80CBC4", 300: "#4DB6AC", 400: "#26A69A", 600: "#00897B", 700: "#00796B", 800: "#00695C" },
  green: { 400: "#66BB6A", 600: "#43A047" },
  lightGreen: { 400: "#9CCC65", 700: "#689F38" },
  amber: { 400: "#FFCA28", 700: "#FFA000" },
  orange: { 200: "#FFCC80", 400: "#FFA726", 600: "#FB8C00", 700: "#F57C00", 800: "#EF6C00", 900: "#E65100" },
  deepOrange: { 300: "#FF8A65", 400: "#FF7043", 600: "#F4511E", 800: "#D84315" },
  brown: { 400: "#8D6E63", 600: "#6D4C41" },
  blueGrey: { 400: "#78909C", 600: "#546E7A" },
  grey: { 500: "#9E9E9E", 600: "#757575", 700: "#616161" },
} as const;

export type Hue = keyof typeof MATERIAL;

// The tone a single mark of each hue is drawn in: dark enough to read on a white card in light mode,
// and lighter on the near-black card (Material's 400s) in dark mode.
export const MARK_TONES = {
  red: [600, 400],
  pink: [600, 400],
  purple: [600, 400],
  deepPurple: [600, 400],
  indigo: [600, 400],
  blue: [600, 400],
  lightBlue: [700, 400],
  teal: [600, 400],
  green: [600, 400],
  lightGreen: [700, 400],
  amber: [700, 400],
  orange: [700, 400],
  deepOrange: [600, 400],
  brown: [600, 400],
  blueGrey: [600, 400],
  grey: [600, 500],
} as const satisfies Record<Hue, readonly [number, number]>;
