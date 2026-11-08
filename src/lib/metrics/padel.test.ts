import { describe, expect, it } from "vitest";
import { formatSets, resultLabel, setWinner, validateMatch } from "./padel";

describe("setWinner", () => {
  it.each([
    [6, 0, "us"],
    [4, 6, "them"],
    [7, 5, "us"],
    [6, 7, "them"],
  ] as const)("%i-%i is won by %s", (us, them, winner) => {
    expect(setWinner({ us, them }, 1)).toEqual({ winner });
  });

  it.each([
    [6, 5],
    [5, 3],
    [7, 4],
    [8, 6],
    [6, 6],
  ])("%i-%i is not a finished set", (us, them) => {
    expect(setWinner({ us, them }, 1)).toHaveProperty("error");
  });

  it("accepts super tie-breaks to 10 with a 2-point lead", () => {
    expect(setWinner({ us: 10, them: 8, superTiebreak: true }, 3)).toEqual({ winner: "us" });
    expect(setWinner({ us: 12, them: 14, superTiebreak: true }, 3)).toEqual({ winner: "them" });
    expect(setWinner({ us: 10, them: 9, superTiebreak: true }, 3)).toHaveProperty("error");
    expect(setWinner({ us: 13, them: 10, superTiebreak: true }, 3)).toHaveProperty("error");
  });

  it("rejects negative or fractional scores", () => {
    expect(setWinner({ us: -1, them: 6 }, 1)).toHaveProperty("error");
    expect(setWinner({ us: 6.5, them: 2 }, 1)).toHaveProperty("error");
  });
});

describe("validateMatch", () => {
  it("decides a straight-sets match", () => {
    expect(
      validateMatch([
        { us: 6, them: 3 },
        { us: 7, them: 5 },
      ]),
    ).toEqual({
      ok: true,
      errors: [],
      setsWon: { us: 2, them: 0 },
      winner: "us",
    });
  });

  it("decides a three-setter, including a super tie-break", () => {
    const result = validateMatch([
      { us: 6, them: 4 },
      { us: 3, them: 6 },
      { us: 8, them: 10, superTiebreak: true },
    ]);
    expect(result.ok).toBe(true);
    expect(result.winner).toBe("them");
  });

  it("keeps an unfinished match without a winner", () => {
    const result = validateMatch([
      { us: 6, them: 4 },
      { us: 3, them: 6 },
    ]);
    expect(result).toMatchObject({ ok: true, winner: null, setsWon: { us: 1, them: 1 } });
  });

  it("rejects a third set after a 2-0, a super tie-break before 1-1, and empty matches", () => {
    expect(
      validateMatch([
        { us: 6, them: 0 },
        { us: 6, them: 1 },
        { us: 6, them: 2 },
      ]).errors[0],
    ).toMatch(/already won/);
    expect(validateMatch([{ us: 10, them: 8, superTiebreak: true }]).errors[0]).toMatch(/deciding third set/);
    expect(validateMatch([]).ok).toBe(false);
  });
});

describe("labels", () => {
  it("formats from our side and brackets the super tie-break", () => {
    const sets = [
      { us: 6, them: 4 },
      { us: 3, them: 6 },
      { us: 10, them: 7, superTiebreak: true },
    ];
    expect(formatSets(sets)).toBe("6-4 3-6 [10-7]");
    expect(resultLabel(sets)).toEqual({ label: "W", text: "6-4 3-6 [10-7]" });
    expect(resultLabel([{ us: 6, them: 4 }]).label).toBe("–");
  });
});
