"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { capitalize, muscles, trackingTypeLabels } from "@/lib/labels";

const SHOWN = 100;

type TrackingType = keyof typeof trackingTypeLabels;

function useExercises() {
  return useQuery({
    queryKey: ["exercises"],
    queryFn: async () => (await ok(api.exercises.$get())).json(),
  });
}

export default function ExercisesPage() {
  const exercises = useExercises();
  const [search, setSearch] = useState("");
  const [muscle, setMuscle] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string>();

  const matches = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return (exercises.data ?? []).filter((e) => {
      if (muscle && e.primaryMuscle !== muscle) return false;
      const name = e.name.toLowerCase();
      return words.every((w) => name.includes(w));
    });
  }, [exercises.data, search, muscle]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Exercises</h1>
        <Button variant="secondary" onClick={() => setCreating((v) => !v)}>
          {creating ? "Cancel" : "New exercise"}
        </Button>
      </div>

      {creating && <NewExerciseForm onDone={() => setCreating(false)} />}

      <div className="flex gap-2">
        <Input
          type="search"
          placeholder="Search exercises"
          aria-label="Search exercises"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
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

      {exercises.isPending && <p className="text-sm text-zinc-500">Loading exercises…</p>}
      <ErrorText>{exercises.isError && "Could not load exercises. Reload to try again."}</ErrorText>
      {exercises.isSuccess && matches.length === 0 && (
        <p className="text-sm text-zinc-500">No exercises match.</p>
      )}

      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {matches.slice(0, SHOWN).map((e) => (
          <li key={e.id}>
            <button
              className="flex w-full items-center justify-between gap-3 py-3 text-left"
              aria-expanded={openId === e.id}
              onClick={() => setOpenId(openId === e.id ? undefined : e.id)}
            >
              <span>
                <span className="font-medium">{e.name}</span>
                <span className="block text-sm text-zinc-500">
                  {[e.primaryMuscle, e.equipment].filter(Boolean).map((s) => capitalize(s!)).join(" · ") ||
                    trackingTypeLabels[e.trackingType]}
                </span>
              </span>
              {e.custom && (
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium dark:bg-zinc-800">
                  Custom
                </span>
              )}
            </button>
            {openId === e.id && <ExerciseDetail id={e.id} onDeleted={() => setOpenId(undefined)} />}
          </li>
        ))}
      </ul>
      {matches.length > SHOWN && (
        <p className="text-sm text-zinc-500">
          Showing {SHOWN} of {matches.length}. Search to narrow the list.
        </p>
      )}
    </div>
  );
}

function ExerciseDetail({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const queryClient = useQueryClient();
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

  if (detail.isPending) return <p className="pb-3 text-sm text-zinc-500">Loading…</p>;
  if (detail.isError) return <ErrorText>Could not load this exercise.</ErrorText>;
  const e = detail.data;

  return (
    <div className="flex flex-col gap-2 pb-4 text-sm">
      <p className="text-zinc-500">
        Tracks: {trackingTypeLabels[e.trackingType].toLowerCase()}
        {e.secondaryMuscles.length > 0 && ` · Also works: ${e.secondaryMuscles.join(", ")}`}
      </p>
      {e.instructions && <p className="whitespace-pre-line leading-6">{e.instructions}</p>}
      {e.custom && (
        <div>
          <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
            Delete exercise
          </Button>
          <ErrorText>{remove.isError && "Could not delete. Try again."}</ErrorText>
        </div>
      )}
    </div>
  );
}

function NewExerciseForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (form: FormData) =>
      ok(
        api.exercises.$post({
          json: {
            name: String(form.get("name")),
            trackingType: String(form.get("trackingType")) as TrackingType,
            primaryMuscle: String(form.get("primaryMuscle")) || null,
            equipment: String(form.get("equipment")).trim() || null,
          },
        }),
      ),
    onSuccess: () => {
      onDone();
      return queryClient.invalidateQueries({ queryKey: ["exercises"] });
    },
  });

  return (
    <form
      action={(form) => create.mutate(form)}
      className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <Field label="Name">
        <Input name="name" required maxLength={120} autoFocus />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Tracks">
          <Select name="trackingType" defaultValue="weight_reps">
            {Object.entries(trackingTypeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Primary muscle">
          <Select name="primaryMuscle" defaultValue="">
            <option value="">None</option>
            {muscles.map((m) => (
              <option key={m} value={m}>
                {capitalize(m)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Equipment">
          <Input name="equipment" maxLength={60} placeholder="Optional" />
        </Field>
      </div>
      <ErrorText>{create.isError && "Could not save the exercise. Try again."}</ErrorText>
      <div>
        <Button type="submit" disabled={create.isPending}>
          Save exercise
        </Button>
      </div>
    </form>
  );
}
