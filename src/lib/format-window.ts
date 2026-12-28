// The length of a window in words: whole weeks when it is one, days otherwise.
export function windowLabel(days: number): string {
  const [n, unit] = days >= 7 && days % 7 === 0 ? [days / 7, "week"] : [days, "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
