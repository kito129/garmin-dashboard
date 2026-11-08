// The home dashboard is a 12-column grid of widgets; the layout is stored as JSON in settings.
export const GRID_COLS = 12;

export const WIDGET_TYPES = [
  "today",
  "week",
  "recent",
  "bests",
  "volume",
  "fitness",
  "hrv",
  "sleep",
  "calendar",
  "restingHr",
  "nextWorkout",
  "planWeek",
] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

export type DashboardItem = { i: string; type: WidgetType; x: number; y: number; w: number; h: number };

export const MIN_SIZE: Record<WidgetType, { w: number; h: number }> = {
  today: { w: 6, h: 2 },
  week: { w: 3, h: 3 },
  recent: { w: 3, h: 4 },
  bests: { w: 3, h: 3 },
  volume: { w: 4, h: 4 },
  fitness: { w: 4, h: 4 },
  hrv: { w: 4, h: 4 },
  sleep: { w: 4, h: 4 },
  calendar: { w: 6, h: 4 },
  restingHr: { w: 4, h: 4 },
  nextWorkout: { w: 3, h: 3 },
  planWeek: { w: 4, h: 3 },
};

export const DEFAULT_SIZE: Record<WidgetType, { w: number; h: number }> = {
  today: { w: 12, h: 2 },
  week: { w: 4, h: 4 },
  recent: { w: 4, h: 6 },
  bests: { w: 4, h: 4 },
  volume: { w: 8, h: 5 },
  fitness: { w: 6, h: 5 },
  hrv: { w: 6, h: 5 },
  sleep: { w: 6, h: 5 },
  calendar: { w: 8, h: 4 },
  restingHr: { w: 4, h: 4 },
  nextWorkout: { w: 4, h: 4 },
  planWeek: { w: 6, h: 4 },
};

const item = (
  type: WidgetType,
  x: number,
  y: number,
  w = DEFAULT_SIZE[type].w,
  h = DEFAULT_SIZE[type].h,
): DashboardItem => ({
  i: type,
  type,
  x,
  y,
  w,
  h,
});

export const DEFAULT_LAYOUT: DashboardItem[] = [
  item("today", 0, 0),
  item("week", 0, 2),
  item("volume", 4, 2, 8, 4),
  item("recent", 0, 6, 4, 6),
  item("fitness", 4, 6, 8, 4),
  item("bests", 4, 10, 4, 4),
  item("restingHr", 8, 10, 4, 4),
  item("hrv", 0, 14),
  item("sleep", 6, 14),
  item("calendar", 0, 19, 12, 4),
];

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

// Stored layouts come from the database (and thus from any client); keep only well-formed
// items of known widget types, clamped to the grid and their minimum size.
export function sanitizeLayout(value: unknown): DashboardItem[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const items: DashboardItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const { i, type, x, y, w, h } = raw as Record<string, unknown>;
    if (typeof i !== "string" || !i || i.length > 64 || seen.has(i)) continue;
    if (!WIDGET_TYPES.includes(type as WidgetType)) continue;
    if (!isInt(x, 0, GRID_COLS - 1) || !isInt(y, 0, 10_000) || !isInt(w, 1, GRID_COLS) || !isInt(h, 1, 40)) continue;
    const min = MIN_SIZE[type as WidgetType];
    const width = Math.max(w, min.w);
    seen.add(i);
    items.push({ i, type: type as WidgetType, x: Math.min(x, GRID_COLS - width), y, w: width, h: Math.max(h, min.h) });
  }
  return items;
}

// Next free id for another instance of a widget type ("hrv", "hrv-2", ...).
export function nextId(items: DashboardItem[], type: WidgetType): string {
  const taken = new Set(items.map((it) => it.i));
  if (!taken.has(type)) return type;
  let n = 2;
  while (taken.has(`${type}-${n}`)) n++;
  return `${type}-${n}`;
}
