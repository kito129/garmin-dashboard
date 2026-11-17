import type { PadelSet } from "../contract/activities";

export type { PadelSet };
export type Side = "us" | "them";

export type MatchResult = {
  ok: boolean;
  errors: string[];
  setsWon: Record<Side, number>;
  // null while nobody has won two sets (an unfinished match).
  winner: Side | null;
};

const MAX_SETS = 3;
const isGames = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

// Who won a single set, or an error. Regular set: 6 games with a 2-game margin (6-0..6-4), or
// 7-5 / 7-6 after a tie-break. Super tie-break (deciding set only): first to 10 points with a
// 2-point margin, so beyond 10 the margin must be exactly 2.
export function setWinner(set: PadelSet, number: number): { winner: Side } | { error: string } {
  const { us, them } = set;
  if (!isGames(us) || !isGames(them)) return { error: `Set ${number}: scores must be whole numbers` };
  const high = Math.max(us, them);
  const low = Math.min(us, them);
  const winner: Side = us > them ? "us" : "them";

  if (set.superTiebreak) {
    if (high < 10 || high - low < 2 || (high > 10 && high - low !== 2)) {
      return { error: `Set ${number}: a super tie-break ends at 10 with a 2-point lead (e.g. 10-8, 12-10)` };
    }
    return { winner };
  }
  if ((high === 6 && low <= 4) || (high === 7 && (low === 5 || low === 6))) return { winner };
  return { error: `Set ${number}: ${us}-${them} is not a finished set (6-0 to 6-4, 7-5 or 7-6)` };
}

export function validateMatch(sets: PadelSet[]): MatchResult {
  const errors: string[] = [];
  const setsWon: Record<Side, number> = { us: 0, them: 0 };
  let winner: Side | null = null;

  if (!sets.length) errors.push("Enter at least one set");
  if (sets.length > MAX_SETS) errors.push("A match is best of 3 sets");

  sets.slice(0, MAX_SETS).forEach((set, i) => {
    const number = i + 1;
    if (winner) {
      errors.push(`Set ${number}: the match was already won ${setsWon.us}-${setsWon.them}`);
      return;
    }
    if (set.superTiebreak && !(number === 3 && setsWon.us === 1 && setsWon.them === 1)) {
      errors.push(`Set ${number}: a super tie-break is only played as the deciding third set`);
      return;
    }
    const result = setWinner(set, number);
    if ("error" in result) {
      errors.push(result.error);
      return;
    }
    setsWon[result.winner]++;
    if (setsWon[result.winner] === 2) winner = result.winner;
  });

  return { ok: errors.length === 0, errors, setsWon, winner };
}

// "6-4 3-6 [10-8]" from our side; the super tie-break is bracketed as is customary.
export function formatSets(sets: PadelSet[]): string {
  return sets.map((s) => (s.superTiebreak ? `[${s.us}-${s.them}]` : `${s.us}-${s.them}`)).join(" ");
}

export function resultLabel(sets: PadelSet[]): { label: "W" | "L" | "–"; text: string } {
  const { winner } = validateMatch(sets);
  return { label: winner === "us" ? "W" : winner === "them" ? "L" : "–", text: formatSets(sets) };
}
