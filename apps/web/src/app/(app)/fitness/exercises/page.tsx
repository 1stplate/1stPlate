"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Field, Input, Select, Textarea } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { categoriesOf, exerciseSubtitle, filterExercises, useExercises } from "@/lib/exercises";
import { capitalize, muscles, trackingTypeLabels } from "@/lib/labels";

type TrackingType = keyof typeof trackingTypeLabels;
type Detail = InferResponseType<(typeof api.exercises)[":id"]["$get"], 200>;

export default function ExercisesPage() {
  const exercises = useExercises();
  const [search, setSearch] = useState("");
  const [muscle, setMuscle] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string>();
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());

  const [category, setCategory] = useState("");
  const categories = useMemo(() => categoriesOf(exercises.data ?? []), [exercises.data]);

  const matches = useMemo(
    () => filterExercises(exercises.data ?? [], search, muscle, category),
    [exercises.data, search, muscle, category],
  );
  const groups = useMemo(() => groupExercises(matches), [matches]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Exercises</h1>
        <Button variant="secondary" onClick={() => setCreating((v) => !v)}>
          {creating ? "Cancel" : "New exercise"}
        </Button>
      </div>

      {creating && <ExerciseForm onDone={() => setCreating(false)} />}

      <div className="flex flex-wrap gap-2">
        <Input
          type="search"
          placeholder="Search exercises and activities"
          aria-label="Search exercises and activities"
          className="min-w-48 flex-1"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          aria-label="Filter by type"
          className="max-w-44"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All types</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {capitalize(c)}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by muscle"
          className="max-w-44"
          value={muscle}
          onChange={(e) => setMuscle(e.target.value)}
        >
          <option value="">All muscles</option>
          {muscles.map((m) => (
            <option key={m} value={m}>
              {capitalize(m)}
            </option>
          ))}
        </Select>
      </div>

      {exercises.isPending && <p className="text-sm text-muted">Loading exercises…</p>}
      <ErrorText>{exercises.isError && "Could not load exercises. Reload to try again."}</ErrorText>
      {exercises.isSuccess && matches.length === 0 && (
        <p className="text-sm text-muted">No exercises match.</p>
      )}

      {groups.map((g) => {
        const expanded = search.trim() !== "" || groups.length === 1 || openGroups.has(g.key);
        return (
          <section key={g.key} className="rounded-xl border border-line bg-surface">
            <button
              className="flex min-h-12 w-full items-center gap-3 px-4 text-left"
              aria-expanded={expanded}
              onClick={() =>
                setOpenGroups((prev) => {
                  const next = new Set(prev);
                  if (next.has(g.key)) next.delete(g.key);
                  else next.add(g.key);
                  return next;
                })
              }
            >
              <span className="flex-1 font-semibold">{capitalize(g.key)}</span>
              <span className="font-mono text-xs text-muted">{g.items.length}</span>
              <Icon name="chevron" size={16} className={`text-muted transition-transform ${expanded ? "rotate-90" : ""}`} />
            </button>
            {expanded && (
              <ul className="divide-y divide-line border-t border-line">
                {g.items.map((e) => (
                  <li key={e.id}>
                    <button
                      className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised ${openId === e.id ? "bg-raised" : ""}`}
                      aria-expanded={openId === e.id}
                      onClick={() => setOpenId(openId === e.id ? undefined : e.id)}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{e.name}</span>
                        <span className="block text-sm text-muted">{exerciseSubtitle(e)}</span>
                      </span>
                      {e.custom && (
                        <span className="rounded-full bg-raised px-2 py-0.5 text-xs font-medium">Custom</span>
                      )}
                      <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-muted">
                        <span className="hidden sm:inline">{openId === e.id ? "Hide" : "Details"}</span>
                        <Icon
                          name="chevron"
                          size={16}
                          className={`transition-transform ${openId === e.id ? "-rotate-90" : "rotate-90"}`}
                        />
                      </span>
                    </button>
                    {openId === e.id && <ExerciseDetail id={e.id} onDeleted={() => setOpenId(undefined)} />}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Exercises by primary muscle; activities and the rest by category. Muscles first. */
function groupExercises<T extends { primaryMuscle: string | null; category: string | null }>(items: T[]) {
  const byKey = new Map<string, T[]>();
  for (const e of items) {
    const key = e.primaryMuscle ?? e.category ?? "other";
    byKey.set(key, [...(byKey.get(key) ?? []), e]);
  }
  const isMuscle = (k: string) => (muscles as readonly string[]).includes(k);
  return [...byKey]
    .map(([key, items]) => ({ key, items }))
    .sort(
      (a, b) =>
        Number(!isMuscle(a.key)) - Number(!isMuscle(b.key)) ||
        Number(a.key === "other") - Number(b.key === "other") ||
        a.key.localeCompare(b.key),
    );
}

function ExerciseDetail({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const detail = useQuery({
    queryKey: ["exercises", id],
    queryFn: async () => (await ok(api.exercises[":id"].$get({ param: { id } }))).json(),
  });
  const remove = useMutation({
    mutationFn: () => ok(api.exercises[":id"].$delete({ param: { id } })),
    onSuccess: () => {
      onDeleted();
      queryClient.removeQueries({ queryKey: ["exercises", id] });
      return queryClient.invalidateQueries({ queryKey: ["exercises"], exact: true });
    },
  });

  if (detail.isPending) return <p className="bg-raised px-4 pb-3 text-sm text-muted">Loading…</p>;
  if (detail.isError) return <ErrorText>Could not load this exercise.</ErrorText>;
  const e = detail.data;
  if (editing) {
    return (
      <div className="bg-raised px-4 pt-1 pb-4">
        <ExerciseForm exercise={e} onDone={() => setEditing(false)} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 bg-raised px-4 pt-1 pb-4 text-sm">
      <p className="text-muted">
        Tracks: {trackingTypeLabels[e.trackingType].toLowerCase()}
        {e.secondaryMuscles.length > 0 && ` · Also works: ${e.secondaryMuscles.join(", ")}`}
      </p>
      {e.instructions && <p className="whitespace-pre-line leading-6">{e.instructions}</p>}
      <Link href={`/fitness/exercises/${e.id}`} className="font-medium text-accent hover:underline">
        History and records →
      </Link>
      {e.custom && (
        <div className="flex flex-col gap-2">
          <span className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit exercise
            </Button>
            <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
              Delete exercise
            </Button>
          </span>
          <ErrorText>{remove.isError && "Could not delete. Try again."}</ErrorText>
        </div>
      )}
    </div>
  );
}

/** Create a custom exercise, or edit one when `exercise` is given. */
function ExerciseForm({ exercise, onDone }: { exercise?: Detail; onDone: () => void }) {
  const queryClient = useQueryClient();
  const id = exercise?.id;
  // What it tracks is fixed once sets are logged: old sets would stop making sense.
  const history = useQuery({
    queryKey: ["exercises", id, "history"],
    queryFn: async () => (await ok(api.exercises[":id"].history.$get({ param: { id: id! } }))).json(),
    enabled: Boolean(id),
  });
  const logged = (history.data?.sessions.length ?? 0) > 0;
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const fields = {
        name: String(form.get("name")),
        primaryMuscle: String(form.get("primaryMuscle")) || null,
        equipment: String(form.get("equipment")).trim() || null,
        instructions: String(form.get("instructions") ?? "").trim() || null,
        ...(form.has("trackingType") && { trackingType: String(form.get("trackingType")) as TrackingType }),
      };
      if (id) await ok(api.exercises[":id"].$patch({ param: { id }, json: fields }));
      else await ok(api.exercises.$post({ json: fields }));
    },
    onSuccess: () => {
      onDone();
      return queryClient.invalidateQueries({ queryKey: ["exercises"] });
    },
  });

  return (
    <form
      // Not `action`: React would empty the form even when the save fails.
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(new FormData(e.currentTarget));
      }}
      className="flex flex-col gap-3 rounded-xl border border-line p-4"
    >
      <Field label="Name">
        <Input name="name" required maxLength={120} autoFocus defaultValue={exercise?.name} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Tracks">
          <Select
            name="trackingType"
            defaultValue={exercise?.trackingType ?? "weight_reps"}
            disabled={logged || (Boolean(id) && history.isPending)}
          >
            {Object.entries(trackingTypeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Primary muscle">
          <Select name="primaryMuscle" defaultValue={exercise?.primaryMuscle ?? ""}>
            <option value="">None</option>
            {muscles.map((m) => (
              <option key={m} value={m}>
                {capitalize(m)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Equipment">
          <Input name="equipment" maxLength={60} placeholder="Optional" defaultValue={exercise?.equipment ?? ""} />
        </Field>
      </div>
      {logged && <p className="text-xs text-muted">What it tracks is fixed once sets are logged.</p>}
      <Field label="Instructions">
        <Textarea name="instructions" rows={3} maxLength={5000} placeholder="Optional" defaultValue={exercise?.instructions ?? ""} />
      </Field>
      <ErrorText>{save.isError && "Could not save the exercise. Try again."}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>
          Save exercise
        </Button>
        {exercise && (
          <Button type="button" variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
