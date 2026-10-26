export type ReadoutPanel = {
  key: string;
  label: string;
  color: string;
  format: (v: number) => string;
  values: (number | null)[];
};

export type ReadoutCell = { key: string; label: string; color: string; value: string | null };

// One cell per panel with its value at the hovered sample; null while nothing is hovered or the
// metric has no sample there.
export function readoutAt(panels: ReadoutPanel[], index: number | null): ReadoutCell[] {
  return panels.map(({ key, label, color, format, values }) => {
    const value = index === null ? null : values[index];
    return { key, label, color, value: value === null || value === undefined ? null : format(value) };
  });
}
