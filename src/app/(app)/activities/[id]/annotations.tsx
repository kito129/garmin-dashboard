"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatSets, type PadelSet, validateMatch } from "@/lib/metrics/padel";
import type { PadelMatch } from "@/lib/queries/annotations";

async function send(url: string, method: "PUT" | "DELETE", body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.errors?.join(" · ") ?? data.error ?? `Request failed (${res.status})`);
  return data;
}

// After a save, refresh the server-rendered page and the cached activity list (notes and scores
// show up there too).
function useAfterSave() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return () => {
    router.refresh();
    void queryClient.invalidateQueries({ queryKey: ["activities"] });
  };
}

export function NotesCard({ activityId, initial }: { activityId: number; initial: string | null }) {
  const afterSave = useAfterSave();
  const [saved, setSaved] = useState(initial ?? "");
  const [text, setText] = useState(initial ?? "");
  const [busy, setBusy] = useState(false);
  const dirty = text.trim() !== saved.trim();

  const save = async () => {
    setBusy(true);
    try {
      await send(`/api/activities/${activityId}/note`, "PUT", { text });
      setSaved(text);
      afterSave();
      toast.success(text.trim() ? "Note saved" : "Note removed");
    } catch (error) {
      toast.error(`Could not save the note: ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notes</CardTitle>
        <CardDescription>Only stored in this dashboard, not sent to Garmin.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && dirty) void save();
          }}
          placeholder="How did it feel? Shoes, weather, workout, niggles…"
          rows={4}
          maxLength={10_000}
          aria-label="Notes"
        />
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-xs text-muted-foreground">{dirty ? "Unsaved changes · ⌘↵ to save" : ""}</span>
          {dirty && (
            <Button size="sm" variant="ghost" onClick={() => setText(saved)} disabled={busy}>
              Discard
            </Button>
          )}
          <Button size="sm" onClick={save} disabled={!dirty || busy}>
            Save note
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

type Row = { us: string; them: string };
const EMPTY_ROWS: Row[] = [
  { us: "", them: "" },
  { us: "", them: "" },
  { us: "", them: "" },
];

function toRows(sets: PadelSet[] | undefined): Row[] {
  return EMPTY_ROWS.map((empty, i) => (sets?.[i] ? { us: String(sets[i].us), them: String(sets[i].them) } : empty));
}

const filled = (row: Row) => row.us !== "" && row.them !== "";

export function PadelScoreCard({ activityId, initial }: { activityId: number; initial: PadelMatch | null }) {
  const afterSave = useAfterSave();
  const [rows, setRows] = useState<Row[]>(toRows(initial?.sets));
  const [superTiebreak, setSuperTiebreak] = useState(Boolean(initial?.sets[2]?.superTiebreak));
  const [partner, setPartner] = useState(initial?.partner ?? "");
  const [opponents, setOpponents] = useState(initial?.opponents ?? "");
  const [stored, setStored] = useState(Boolean(initial));
  const [busy, setBusy] = useState(false);

  // Sets entered so far, in order; a blank row ends the list. The deciding third set only exists
  // at one set all, so leftovers in that row are ignored otherwise.
  const toSet = (row: Row, i: number): PadelSet => ({
    us: Number(row.us),
    them: Number(row.them),
    ...(i === 2 && superTiebreak ? { superTiebreak: true } : {}),
  });
  const firstTwo: PadelSet[] = [];
  for (const [i, row] of rows.slice(0, 2).entries()) {
    if (!filled(row)) break;
    firstTwo.push(toSet(row, i));
  }
  const early = validateMatch(firstTwo);
  const thirdOpen = firstTwo.length === 2 && early.ok && early.setsWon.us === 1 && early.setsWon.them === 1;
  const sets = thirdOpen && filled(rows[2]) ? [...firstTwo, toSet(rows[2], 2)] : firstTwo;
  const result = validateMatch(sets);

  const setCell = (i: number, side: keyof Row, value: string) =>
    setRows((current) =>
      current.map((row, k) => (k === i ? { ...row, [side]: value.replace(/\D/g, "").slice(0, 2) } : row)),
    );

  const save = async () => {
    setBusy(true);
    try {
      await send(`/api/activities/${activityId}/padel`, "PUT", { sets, partner, opponents });
      setStored(true);
      afterSave();
      toast.success("Score saved");
    } catch (error) {
      toast.error(`Could not save the score: ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await send(`/api/activities/${activityId}/padel`, "DELETE");
      setRows(EMPTY_ROWS);
      setSuperTiebreak(false);
      setPartner("");
      setOpponents("");
      setStored(false);
      afterSave();
      toast.success("Score removed");
    } finally {
      setBusy(false);
    }
  };

  const summary =
    result.ok && result.winner
      ? `${result.winner === "us" ? "Won" : "Lost"} ${result.setsWon.us}-${result.setsWon.them} · ${formatSets(sets)}`
      : result.ok
        ? `Unfinished · ${formatSets(sets)}`
        : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Match score</CardTitle>
        <CardDescription>
          Best of 3 sets. Games per set from your side; the third set can be a super tie-break to 10.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-[4rem_repeat(2,4.5rem)] items-center gap-x-3 gap-y-2 text-sm">
          <span />
          <span className="text-center text-xs font-medium text-muted-foreground">Us</span>
          <span className="text-center text-xs font-medium text-muted-foreground">Them</span>
          {rows.map((row, i) => {
            const disabled = i === 1 ? !filled(rows[0]) : i === 2 ? !thirdOpen : false;
            return (
              <div key={i} className="contents">
                <span className={disabled ? "text-muted-foreground" : "font-medium"}>
                  {i === 2 && superTiebreak ? "Tie-break" : `Set ${i + 1}`}
                </span>
                {(["us", "them"] as const).map((side) => (
                  <Input
                    key={side}
                    inputMode="numeric"
                    value={disabled ? "" : row[side]}
                    disabled={disabled}
                    onChange={(event) => setCell(i, side, event.target.value)}
                    className="text-center tabular-nums"
                    aria-label={`Set ${i + 1}, ${side === "us" ? "our" : "their"} ${i === 2 && superTiebreak ? "points" : "games"}`}
                  />
                ))}
              </div>
            );
          })}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={superTiebreak} onCheckedChange={(checked) => setSuperTiebreak(Boolean(checked))} />
          Third set is a super tie-break (first to 10)
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="partner">Partner</Label>
            <Input
              id="partner"
              value={partner}
              maxLength={120}
              onChange={(e) => setPartner(e.target.value)}
              placeholder="Optional"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="opponents">Opponents</Label>
            <Input
              id="opponents"
              value={opponents}
              maxLength={120}
              onChange={(e) => setOpponents(e.target.value)}
              placeholder="Optional"
            />
          </div>
        </div>
        {sets.length > 0 && !result.ok && (
          <ul className="list-disc pl-5 text-sm text-destructive">
            {result.errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {summary && (
            <span className="mr-auto inline-flex items-center gap-1.5 text-sm font-medium">
              {result.winner === "us" && <Trophy className="size-4 text-brand" aria-hidden />}
              {summary}
            </span>
          )}
          {stored && (
            <Button size="sm" variant="ghost" onClick={remove} disabled={busy}>
              Remove score
            </Button>
          )}
          <Button size="sm" onClick={save} disabled={busy || !result.ok}>
            Save score
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
