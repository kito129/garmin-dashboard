import { describe, expect, it } from "vitest";
import { padelForm, type PadelFormValues } from "./padel";

const empty = { us: "", them: "" };
const values = (rows: PadelFormValues["rows"], superTiebreak = false): PadelFormValues => ({
  rows,
  superTiebreak,
  partner: "",
  opponents: "",
});

describe("padelForm", () => {
  it("padelForm reports an invalid second set on rows.1", () => {
    const r = padelForm.safeParse(values([{ us: "6", them: "4" }, { us: "5", them: "5" }, empty]));
    expect(r.error?.issues).toEqual([
      expect.objectContaining({
        path: ["rows", 1],
        message: "Set 2: 5-5 is not a finished set (6-0 to 6-4, 7-5 or 7-6)",
      }),
    ]);
  });

  it("padelForm reports an empty grid on root", () => {
    const r = padelForm.safeParse(values([empty, empty, empty]));
    expect(r.error?.issues[0]).toMatchObject({ path: ["root"], message: "Enter at least one set" });
  });

  it("padelForm ignores a third set unless it is one set all", () => {
    const r = padelForm.safeParse(
      values([
        { us: "6", them: "4" },
        { us: "6", them: "2" },
        { us: "1", them: "1" },
      ]),
    );
    expect(r.data?.sets).toEqual([
      { us: 6, them: 4 },
      { us: 6, them: 2 },
    ]);
  });

  it("padelForm gives the contract payload with a super tie-break", () => {
    const r = padelForm.safeParse({
      ...values(
        [
          { us: "6", them: "4" },
          { us: "3", them: "6" },
          { us: "10", them: "8" },
        ],
        true,
      ),
      partner: "Ale",
    });
    expect(r.data).toEqual({
      sets: [
        { us: 6, them: 4 },
        { us: 3, them: 6 },
        { us: 10, them: 8, superTiebreak: true },
      ],
      partner: "Ale",
      opponents: "",
    });
  });
});
