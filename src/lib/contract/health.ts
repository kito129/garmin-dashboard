export type DayDetail = {
  date: string;
  restingHr: number | null;
  heartRate: [number, number][];
  hrv: { time: string; value?: number }[];
};
