"use client";

import { detect } from "@1stplate/fitness-md";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import Link from "next/link";
import { useState } from "react";
import { ExercisePicker } from "@/components/exercise-picker";
import { Button, ErrorText, Field, PageHeader, SectionHeading, Select } from "@/components/ui";
import { api } from "@/lib/api";
import { FITNESS_MD_URL } from "@/lib/links";
import { useUnitSystem } from "@/lib/profile";

type Result = InferResponseType<typeof api.import.$post, 200>;
type Body = { text: string; weightUnit?: "kg" | "lb"; distanceUnit?: "km" | "mi"; matches: Record<string, string | null> };

const MAX_BYTES = 10 * 1024 * 1024;
const dateFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const FORMATS = { "fitness-md": "fitness.md", strong: "Strong", hevy: "Hevy" } as const;

async function send(body: Body, dryRun: boolean) {
  const res = await api.import.$post({ query: { dryRun: String(dryRun) as "true" | "false" }, json: body });
  if (res.status === 200 || res.status === 201 || res.status === 400) {
    const data = (await res.json()) as Result | { error: string };
    if ("imported" in data) return data;
  }
  throw new Error((res.status as number) === 413 ? "That file is too big." : "Could not read the file. Try again.");
}

/** Import workouts, templates and weigh-ins from Strong, Hevy or fitness.md. */
export default function ImportPage() {
  const queryClient = useQueryClient();
  const unit = useUnitSystem();
  const [fileName, setFileName] = useState<string>();
  const [body, setBody] = useState<Body>();
  const [fileError, setFileError] = useState<string>();
  const preview = useMutation({ mutationFn: (b: Body) => send(b, true) });
  const commit = useMutation({
    mutationFn: (b: Body) => send(b, false),
    onSuccess: () => void queryClient.invalidateQueries(),
  });

  const run = (next: Body) => {
    setBody(next);
    commit.reset();
    preview.mutate(next);
  };

  async function choose(file: File | undefined) {
    setFileError(undefined);
    if (!file) return;
    if (file.size > MAX_BYTES) return setFileError("That file is over 10 MB.");
    const text = await file.text();
    if (!detect(text)) return setFileError("That isn't a Strong or Hevy export or a fitness.md file.");
    setFileName(file.name);
    run({ text, matches: {}, ...(detect(text) === "strong" && unit ? { weightUnit: unit === "imperial" ? "lb" : "kg", distanceUnit: unit === "imperial" ? "mi" : "km" } : {}) });
  }

  const result = preview.data;
  const done = commit.data?.imported ? commit.data : null;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Import history" eyebrow={<Link href="/profile">Profile</Link>} />

      {done ? (
        <Done result={done} onAgain={() => (commit.reset(), preview.reset(), setBody(undefined), setFileName(undefined))} />
      ) : (
        <>
          <section className="flex flex-col gap-3">
            <SectionHeading
              title="File"
              description={
                <>
                  Export your workouts as CSV from Strong or Hevy&apos;s settings. For any other app, ask an AI assistant to turn its export into{" "}
                  <a href={FITNESS_MD_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-accent">
                    fitness.md
                  </a>
                  . Nothing is saved until you confirm.
                </>
              }
            />
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-line bg-surface px-4 py-4 hover:bg-raised">
              <span className="text-sm">{fileName ?? "Choose a .csv or .md file"}</span>
              <span className="text-sm font-semibold text-accent">{fileName ? "Change" : "Choose"}</span>
              <input type="file" accept=".csv,.md,.txt,text/csv,text/markdown,text/plain" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
            </label>
            <ErrorText>{fileError ?? preview.error?.message}</ErrorText>
          </section>

          {preview.isPending && <p className="text-sm text-muted">Reading…</p>}
          {result && body && (
            <Preview
              result={result}
              body={body}
              busy={preview.isPending || commit.isPending}
              onChange={run}
              onImport={() => commit.mutate(body)}
            />
          )}
          <ErrorText>{commit.error?.message ?? (commit.data && !commit.data.imported && "The file has problems to fix first.")}</ErrorText>
        </>
      )}
    </div>
  );
}

function Preview({ result, body, busy, onChange, onImport }: { result: Result; body: Body; busy: boolean; onChange: (b: Body) => void; onImport: () => void }) {
  const nothing = result.workouts + result.templates + result.measurements === 0;
  const skipped = [
    result.skipped.workouts && plural(result.skipped.workouts, "workout"),
    result.skipped.templates && plural(result.skipped.templates, "template"),
    result.skipped.measurements && plural(result.skipped.measurements, "weigh-in"),
  ].filter(Boolean);

  return (
    <>
      <section className="flex flex-col gap-3">
        <SectionHeading title={result.format ? `From ${FORMATS[result.format]}${result.source && result.format === "fitness-md" ? ` (${result.source})` : ""}` : "Preview"} />
        <ul className="flex flex-col gap-1 text-sm">
          <li>
            {plural(result.workouts, "workout")} with {plural(result.sets, "set")}
            {result.from && result.to && <span className="text-muted"> · {dateFormat.format(new Date(result.from))} to {dateFormat.format(new Date(result.to))}</span>}
          </li>
          {result.templates > 0 && <li>{plural(result.templates, "template")}</li>}
          {result.measurements > 0 && <li>{plural(result.measurements, "weigh-in")}</li>}
          {skipped.length > 0 && <li className="text-muted">Already here, so skipped: {skipped.join(", ")}</li>}
        </ul>
        {body.weightUnit && (
          <div className="flex flex-wrap gap-3">
            <Field label="Weights in">
              <Select value={body.weightUnit} disabled={busy} className="w-auto!" onChange={(e) => onChange({ ...body, weightUnit: e.target.value as "kg" | "lb" })}>
                <option value="kg">kg</option>
                <option value="lb">lb</option>
              </Select>
            </Field>
            <Field label="Distances in">
              <Select value={body.distanceUnit} disabled={busy} className="w-auto!" onChange={(e) => onChange({ ...body, distanceUnit: e.target.value as "km" | "mi" })}>
                <option value="km">km</option>
                <option value="mi">mi</option>
              </Select>
            </Field>
          </div>
        )}
      </section>

      {result.problems.length > 0 && (
        <section className="flex flex-col gap-3">
          <SectionHeading
            title="Problems"
            description={result.errors > 0 ? "Fix the errors in the file, then choose it again." : "These won't stop the import."}
          />
          <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-xl border border-line bg-surface p-3 text-sm">
            {result.problems.map((p, i) => (
              <li key={i} className={p.level === "error" ? "text-danger" : "text-muted"}>
                {p.line > 0 && <span className="font-mono text-xs">Line {p.line}: </span>}
                {p.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.exercises.length > 0 && <Matches result={result} body={body} busy={busy} onChange={onChange} />}

      <div className="flex items-center gap-3">
        <Button onClick={onImport} disabled={busy || result.errors > 0 || nothing}>
          {busy ? "Working…" : "Import"}
        </Button>
        {nothing && result.errors === 0 && <span className="text-sm text-muted">Nothing new to import.</span>}
      </div>
    </>
  );
}

const HOW: Record<Result["exercises"][number]["how"], string> = {
  chosen: "Your choice",
  saved: "Matched last time",
  exact: "Same name",
  close: "Suggested",
  new: "New custom exercise",
};

function Matches({ result, body, busy, onChange }: { result: Result; body: Body; busy: boolean; onChange: (b: Body) => void }) {
  const [picking, setPicking] = useState<string>();
  const choose = (name: string, id: string | null) => {
    setPicking(undefined);
    onChange({ ...body, matches: { ...body.matches, [name.toLowerCase()]: id } });
  };
  // Suggestions and new exercises first: those are the ones to check.
  const order = { close: 0, new: 1, chosen: 2, saved: 3, exact: 4 };
  const rows = [...result.exercises].sort((a, b) => order[a.how] - order[b.how] || a.name.localeCompare(b.name));

  return (
    <section className="flex flex-col gap-3">
      <SectionHeading title="Exercises" description="How each name matches your library. Check the suggestions." />
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {rows.map((e) => (
          <li key={e.name} className="flex flex-col gap-2 px-4 py-2.5">
            <div className="flex items-start justify-between gap-3">
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{e.name}</span>
                <span className={`text-xs ${e.how === "close" ? "text-accent" : "text-muted"}`}>
                  {e.match ? `${HOW[e.how]}: ${e.match.name}` : HOW[e.how]} · {plural(e.sets, "set")}
                </span>
              </span>
              <span className="flex shrink-0 gap-1">
                {e.match && (
                  <button type="button" disabled={busy} className="rounded-md px-2 py-1 text-sm font-semibold text-muted hover:bg-raised disabled:opacity-50" onClick={() => choose(e.name, null)}>
                    Make new
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-md px-2 py-1 text-sm font-semibold text-accent hover:bg-raised disabled:opacity-50"
                  onClick={() => setPicking(picking === e.name ? undefined : e.name)}
                >
                  Change
                </button>
              </span>
            </div>
            {picking === e.name && <ExercisePicker single onPick={(x) => choose(e.name, x.id)} onDone={() => setPicking(undefined)} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Done({ result, onAgain }: { result: Result; onAgain: () => void }) {
  const parts = [
    plural(result.workouts, "workout"),
    result.templates > 0 && plural(result.templates, "template"),
    result.measurements > 0 && plural(result.measurements, "weigh-in"),
  ].filter(Boolean);
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4">
      <p className="text-sm font-semibold">Imported {parts.join(", ")}.</p>
      <div className="flex flex-wrap gap-2">
        <Link href="/fitness/history" className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90">
          See history
        </Link>
        <Button variant="secondary" onClick={onAgain}>
          Import another file
        </Button>
      </div>
    </section>
  );
}
