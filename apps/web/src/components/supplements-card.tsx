"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { ROUTINES_PATH } from "@/components/routine-editor";
import { Button, ErrorText, Input } from "@/components/ui";
import {
  formatDose,
  type Supplement,
  type SupplementBody,
  useDeleteSupplement,
  useIntakesToday,
  useRemoveIntake,
  useSaveSupplement,
  useSupplements,
  useTakeSupplement,
} from "@/lib/supplements";

type Form = { name: string; dose: string; unit: string };
const blank: Form = { name: "", dose: "", unit: "" };

/** Request body from the form, or the first problem found. */
function toBody(f: Form): { body: SupplementBody } | { error: string } {
  if (!f.name.trim()) return { error: "Give it a name." };
  const hasDose = f.dose.trim() !== "" || f.unit.trim() !== "";
  const dose = Number(f.dose);
  if (hasDose && !(dose > 0 && f.unit.trim())) return { error: "Enter a dose and its unit, or leave both empty." };
  return {
    body: {
      name: f.name.trim(),
      dose: hasDose ? dose : null,
      unit: hasDose ? f.unit.trim() : null,
      notes: null,
    },
  };
}

/** Nutrition page: the user's supplements, what was taken today, and a way to take one now. */
export function SupplementsCard({ timeZone }: { timeZone: string }) {
  const stack = useSupplements();
  const intakes = useIntakesToday();
  const take = useTakeSupplement();
  const removeIntake = useRemoveIntake();
  const [editing, setEditing] = useState<string | "new">();
  const time = new Intl.DateTimeFormat(undefined, { timeZone, hour: "numeric", minute: "2-digit" });

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5">
      <div className="flex items-center gap-2 text-muted">
        <Icon name="pill" size={15} />
        <h2 className="label flex-1">Supplements today</h2>
      </div>
      {stack.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{(stack.isError || intakes.isError) && "Could not load supplements."}</ErrorText>
      {stack.isSuccess && stack.data.length === 0 && editing !== "new" && (
        <p className="text-sm text-muted">No supplements yet. Add the ones you take, then add them to a routine to schedule them.</p>
      )}

      {(stack.data?.length ?? 0) > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {stack.data!.map((s) => {
            const taken = (intakes.data ?? []).filter((i) => i.supplementId === s.id);
            return (
              <li key={s.id} className="py-2.5">
                {editing === s.id ? (
                  <SupplementForm supplement={s} onDone={() => setEditing(undefined)} />
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{s.name}</span>
                        {s.dose !== null && <span className="block text-sm text-muted">{formatDose(s.dose, s.unit)}</span>}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditing(s.id)}
                        className="rounded-md px-2 py-1 text-sm text-muted hover:bg-raised hover:text-foreground"
                      >
                        Edit
                      </button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={take.isPending || !intakes.data}
                        onClick={() => take.mutate(s.id)}
                        className="px-3 py-1.5"
                      >
                        Take
                      </Button>
                    </div>
                    {taken.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5">
                        {taken.map((i) => (
                          <li
                            key={i.id}
                            className="flex items-center gap-1 rounded-full bg-accent-soft py-0.5 pr-0.5 pl-2 font-mono text-xs text-accent"
                          >
                            <Icon name="check" size={12} strokeWidth={2.5} />
                            {time.format(new Date(i.takenAt))}
                            <button
                              type="button"
                              aria-label={`Remove the ${s.name} taken at ${time.format(new Date(i.takenAt))}`}
                              disabled={removeIntake.isPending}
                              onClick={() => removeIntake.mutate(i.id)}
                              className="flex size-5 items-center justify-center rounded-full text-danger hover:bg-surface"
                            >
                              <Icon name="close" size={10} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ErrorText>{(take.isError || removeIntake.isError) && "Could not save. Try again."}</ErrorText>

      {editing === "new" ? (
        <SupplementForm onDone={() => setEditing(undefined)} />
      ) : (
        stack.isSuccess && (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={() => setEditing("new")}>
              Add supplement
            </Button>
            {stack.data.length > 0 && (
              <Link href={ROUTINES_PATH} className="text-sm font-medium text-accent">
                Schedule in a routine →
              </Link>
            )}
          </div>
        )
      )}
    </section>
  );
}

/** Add a supplement (no `supplement`) or edit one. */
function SupplementForm({ supplement, onDone }: { supplement?: Supplement; onDone: () => void }) {
  const save = useSaveSupplement();
  const remove = useDeleteSupplement();
  const [form, setForm] = useState<Form>(() =>
    supplement ? { name: supplement.name, dose: supplement.dose?.toString() ?? "", unit: supplement.unit ?? "" } : blank,
  );
  const [problem, setProblem] = useState<string>();
  const [confirming, setConfirming] = useState(false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const result = toBody(form);
    if ("error" in result) return setProblem(result.error);
    setProblem(undefined);
    save.mutate({ id: supplement?.id, body: result.body }, { onSuccess: onDone });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label="Name"
          placeholder="Creatine"
          maxLength={120}
          autoFocus
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="min-w-40 flex-1"
        />
        <Input
          aria-label="Dose"
          inputMode="decimal"
          placeholder="Dose"
          value={form.dose}
          onChange={(e) => setForm({ ...form, dose: e.target.value })}
          className="w-20!"
        />
        <Input
          aria-label="Unit"
          placeholder="g"
          maxLength={20}
          list="supplement-units"
          value={form.unit}
          onChange={(e) => setForm({ ...form, unit: e.target.value })}
          className="w-24!"
        />
        <datalist id="supplement-units">
          {["mg", "g", "mcg", "IU", "ml", "capsules", "tablets", "scoops"].map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
      </div>
      <ErrorText>
        {problem ?? ((save.isError && "Could not save. Try again.") || (remove.isError && "Could not delete. Try again."))}
      </ErrorText>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={save.isPending}>
          {supplement ? "Save" : "Add"}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        {supplement &&
          (confirming ? (
            <span className="ml-auto flex gap-2">
              <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(supplement.id, { onSuccess: onDone })}>
                Yes, delete
              </Button>
              <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <Button type="button" variant="danger" onClick={() => setConfirming(true)} className="ml-auto">
              Delete
            </Button>
          ))}
      </div>
      {supplement && confirming && <p className="text-sm text-muted">It is also removed from routines. Past servings stay.</p>}
    </form>
  );
}
