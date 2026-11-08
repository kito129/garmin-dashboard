// Workout kinds that make a session a quality one (the hard work a week is built around). One list
// for matching, execution scoring and validation, so they never disagree. Races are not in it:
// callers that care treat them on their own.
export const QUALITY_KINDS: readonly string[] = ["tempo", "threshold", "intervals", "reps", "hills", "progression"];

export const isQualityKind = (kind: string) => QUALITY_KINDS.includes(kind);
