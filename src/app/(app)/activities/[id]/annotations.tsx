"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Trophy } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDeletePadel, useSaveNote, useSavePadel } from "@/hooks/use-activities";
import { MAX_NOTE_LENGTH, noteInput, type PadelMatch } from "@/lib/contract/activities";
import { errorPath, filled, initialPadel, padelForm, type PadelFormValues, setsOf } from "@/lib/forms/padel";
import { formatSets, validateMatch } from "@/lib/metrics/padel";

export function NotesCard({ activityId, initial }: { activityId: number; initial: string | null }) {
  const saveNote = useSaveNote(activityId);
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, defaultValues },
  } = useForm<z.input<typeof noteInput>, unknown, z.output<typeof noteInput>>({
    resolver: zodResolver(noteInput),
    mode: "onTouched",
    defaultValues: { text: initial ?? "" },
  });
  const text = useWatch({ control, name: "text" });
  const busy = saveNote.isPending;
  const dirty = text.trim() !== (defaultValues?.text ?? "").trim();

  const onSubmit = ({ text }: z.output<typeof noteInput>) =>
    saveNote.mutate(text, {
      onSuccess: () => {
        reset({ text });
        toast.success(text.trim() ? "Note saved" : "Note removed");
      },
      onError: (error) => toast.error(`Could not save the note: ${error.message}`),
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notes</CardTitle>
        <CardDescription>Only stored in this dashboard, not sent to Garmin.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-2">
          <Textarea
            {...register("text")}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && dirty) {
                event.preventDefault();
                void handleSubmit(onSubmit)();
              }
            }}
            placeholder="How did it feel? Shoes, weather, workout, niggles…"
            rows={4}
            maxLength={MAX_NOTE_LENGTH}
            aria-label="Notes"
            aria-invalid={!!errors.text}
          />
          <FieldError errors={[errors.text]} />
          <div className="flex items-center justify-end gap-2">
            <span className="mr-auto text-xs text-muted-foreground">{dirty ? "Unsaved changes · ⌘↵ to save" : ""}</span>
            {dirty && (
              <Button type="button" size="sm" variant="ghost" onClick={() => reset()} disabled={busy}>
                Discard
              </Button>
            )}
            <Button type="submit" size="sm" disabled={!dirty || busy}>
              Save note
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function PadelScoreCard({ activityId, initial }: { activityId: number; initial: PadelMatch | null }) {
  const savePadel = useSavePadel(activityId);
  const deletePadel = useDeletePadel(activityId);
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { isSubmitted },
  } = useForm<PadelFormValues, unknown, z.output<typeof padelForm>>({
    resolver: zodResolver(padelForm),
    mode: "onTouched",
    defaultValues: initialPadel(initial),
  });
  const rows = useWatch({ control, name: "rows" });
  const superTiebreak = useWatch({ control, name: "superTiebreak" });
  const [stored, setStored] = useState(Boolean(initial));
  const busy = savePadel.isPending || deletePadel.isPending;

  // The errors follow the grid as it is typed, placed where padelForm puts them. "Enter at least one
  // set" only shows after a click on Save, which stays enabled for that one case.
  const { sets, thirdOpen } = setsOf({ rows, superTiebreak });
  const result = validateMatch(sets);
  const shown = sets.length > 0 || isSubmitted ? result.errors : [];
  const rowErrors = (i: number) => shown.filter((m) => errorPath(m)[1] === i);
  const rootErrors = shown.filter((m) => errorPath(m)[0] === "root");

  const onSubmit = (match: z.output<typeof padelForm>) =>
    savePadel.mutate(match, {
      onSuccess: () => {
        setStored(true);
        toast.success("Score saved");
      },
      onError: (error) => toast.error(`Could not save the score: ${error.message}`),
    });

  const remove = () =>
    deletePadel.mutate(undefined, {
      onSuccess: () => {
        reset(initialPadel(null));
        setStored(false);
        toast.success("Score removed");
      },
    });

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
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="grid grid-cols-[4rem_repeat(2,4.5rem)] items-center gap-x-3 gap-y-2 text-sm">
            <span />
            <span className="text-center text-xs font-medium text-muted-foreground">Us</span>
            <span className="text-center text-xs font-medium text-muted-foreground">Them</span>
            {rows.map((_, i) => {
              const disabled = i === 1 ? !filled(rows[0]) : i === 2 ? !thirdOpen : false;
              const messages = rowErrors(i);
              return (
                <div key={i} className="contents">
                  <span className={disabled ? "text-muted-foreground" : "font-medium"}>
                    {i === 2 && superTiebreak ? "Tie-break" : `Set ${i + 1}`}
                  </span>
                  {(["us", "them"] as const).map((side) => (
                    <Controller
                      key={side}
                      control={control}
                      name={`rows.${i as 0 | 1 | 2}.${side}`}
                      render={({ field }) => (
                        // RHF drops the values of disabled fields, so only the Input is disabled.
                        <Input
                          {...field}
                          inputMode="numeric"
                          value={disabled ? "" : field.value}
                          disabled={disabled}
                          onChange={(event) => field.onChange(event.target.value.replace(/\D/g, "").slice(0, 2))}
                          className="text-center tabular-nums"
                          aria-invalid={messages.length > 0}
                          aria-label={`Set ${i + 1}, ${side === "us" ? "our" : "their"} ${i === 2 && superTiebreak ? "points" : "games"}`}
                        />
                      )}
                    />
                  ))}
                  {messages.length > 0 && (
                    <FieldError className="col-span-3" errors={messages.map((message) => ({ message }))} />
                  )}
                </div>
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Controller
              control={control}
              name="superTiebreak"
              render={({ field }) => (
                <Checkbox
                  ref={field.ref}
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(Boolean(checked))}
                  onBlur={field.onBlur}
                />
              )}
            />
            Third set is a super tie-break (first to 10)
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="partner">Partner</Label>
              <Input id="partner" {...register("partner")} maxLength={120} placeholder="Optional" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="opponents">Opponents</Label>
              <Input id="opponents" {...register("opponents")} maxLength={120} placeholder="Optional" />
            </div>
          </div>
          {rootErrors.length > 0 && <FieldError errors={rootErrors.map((message) => ({ message }))} />}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {summary && (
              <span className="mr-auto inline-flex items-center gap-1.5 text-sm font-medium">
                {result.winner === "us" && <Trophy className="size-4 text-brand" aria-hidden />}
                {summary}
              </span>
            )}
            {stored && (
              <Button type="button" size="sm" variant="ghost" onClick={remove} disabled={busy}>
                Remove score
              </Button>
            )}
            <Button type="submit" size="sm" disabled={busy || (sets.length > 0 && !result.ok)}>
              Save score
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
