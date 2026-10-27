import { paletteCss } from "@/lib/palette-css";

// The palette of lib/chart-theme.ts as CSS variables, so HTML marks and Tailwind utilities draw the same
// colors as the canvas charts. Rendered on the server, so there is no flash before the theme resolves.
export function ColorTokens() {
  return <style dangerouslySetInnerHTML={{ __html: paletteCss() }} />;
}
