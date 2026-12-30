"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { ProgramEditor } from "@/components/program-editor";
import { SeasonBar } from "@/components/program-parts";
import { programStatus } from "@/components/programs";
import { showMetric } from "@/components/measurements";
import { SharePicker } from "@/components/share-picker";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import { WorkoutList } from "@/components/workout-list";
import { WorkoutSummary } from "@/components/workout-summary";
import { coachReady, useCoachStatus, useNewChat } from "@/lib/coach";
import { formatGrams, formatKcal } from "@/lib/food";
import { formatDay } from "@/lib/goals";
import { METRICS } from "@/lib/metrics";
import { scoreLabel, useToday } from "@/lib/mood";
import { DEFAULT_SHARES, SHARES } from "@/lib/people";
import {
  type Person,
  PEOPLE_PATH,
  usePeopleMutations,
  usePerson,
  usePersonPart,
  usePersonProgram,
  usePersonPrograms,
  usePersonWorkout,
  usePersonWorkouts,
} from "@/lib/people-data";
import { useProfile } from "@/lib/profile";
import { sessionLine, usePrograms } from "@/lib/program-data";
import { nextMonday, weekOn } from "@/lib/programs";
import { addDays, dayKey } from "@/lib/schedule";
import { formatHours } from "@/lib/sleep";
import { useTemplates } from "@/lib/templates";
import type { UnitSystem } from "@/lib/units";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const card = "rounded-xl border border-line bg-surface";

function Back({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-sm text-muted hover:text-foreground">
      ← {children}
    </Link>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Loading and error lines for a section, or its content. */
function Loaded<T>({ query, children }: { query: { data?: T; isError: boolean }; children: (data: T) => ReactNode }) {
  if (query.isError) return <ErrorText>Could not load this. Reload to try again.</ErrorText>;
  if (query.data === undefined) return <p className="text-sm text-muted">Loading…</p>;
  return children(query.data);
}

const roleLine = { buddy: "Workout buddy", coach: "Your coach", client: "You coach them" } as const;

/** One person: a buddy's workouts, a client's shared data, or what a coach sees of you. */
export function PersonPage({ id }: { id: string }) {
  const person = usePerson(id);
  const unit = useProfile().data?.unitSystem;
  if (person.isError) return <ErrorText>Could not load this. Reload to try again.</ErrorText>;
  if (person.data === null)
    return (
      <div className="flex flex-col gap-4">
        <Back href={PEOPLE_PATH}>People</Back>
        <p className="text-sm text-muted">You&apos;re not connected to this person.</p>
      </div>
    );
  if (!person.data || !unit) return <p className="text-sm text-muted">Loading…</p>;
  const p = person.data;
  const training = p.role === "buddy" || (p.role === "client" && p.shares?.training);
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Back href={PEOPLE_PATH}>People</Back>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
          <p className="text-sm text-muted">{roleLine[p.role]}</p>
        </div>
      </div>
      {p.role === "coach" && <Sharing person={p} />}
      {p.role === "client" && <Client person={p} unit={unit} />}
      {training && <Workouts person={p} />}
      <Remove person={p} />
    </div>
  );
}

function Sharing({ person: p }: { person: Person }) {
  const { share } = usePeopleMutations();
  const shares = share.isPending ? share.variables.shares : (p.shares ?? DEFAULT_SHARES);
  return (
    <section aria-label="Sharing" className={`flex flex-col gap-2 p-4 md:p-5 ${card}`}>
      <SharePicker value={shares} disabled={share.isPending} onChange={(next) => share.mutate({ id: p.id, shares: next })} />
      <p className="text-xs text-muted">Changes save right away. Programs they add are under Fitness.</p>
      {shares.ai && <p className="text-xs text-muted">Turning something off deletes their AI chats about you.</p>}
      <ErrorText>{share.isError && "Could not save. Try again."}</ErrorText>
    </section>
  );
}

function Workouts({ person: p }: { person: Person }) {
  const workouts = usePersonWorkouts(p.id);
  return (
    <Section title="Recent workouts">
      <Loaded query={workouts}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-sm text-muted">No workouts yet.</p>
          ) : (
            <WorkoutList workouts={rows} timeZone={p.timezone} base={`${PEOPLE_PATH}/${p.id}/workouts`} />
          )
        }
      </Loaded>
    </Section>
  );
}

/** Starts a chat with the person's AI coach about this client. */
function AskAi({ person: p }: { person: Person }) {
  const router = useRouter();
  const status = useCoachStatus().data;
  const create = useNewChat();
  if (!p.shares?.ai) return <p className="text-sm text-muted">Your AI can&apos;t read their data unless they turn it on.</p>;
  if (!status) return null;
  const ask = () => (coachReady(status) ? create.mutate(p.id, { onSuccess: (chat) => router.push(`/coach/${chat.id}`) }) : router.push("/coach"));
  return (
    <div className="flex flex-col gap-2">
      <Button type="button" className="self-start" disabled={create.isPending} onClick={ask}>
        Ask AI about {p.name}
      </Button>
      <ErrorText>{create.isError && "Could not start a chat. Try again."}</ErrorText>
    </div>
  );
}

function Client({ person: p, unit }: { person: Person; unit: UnitSystem }) {
  const s = p.shares ?? DEFAULT_SHARES;
  const hidden = SHARES.filter((x) => !s[x.id]);
  return (
    <>
      <AskAi person={p} />
      {s.training && <Assign person={p} />}
      {s.training && <Programs person={p} />}
      {s.body && <Body person={p} unit={unit} />}
      {s.sleep && <Sleep id={p.id} />}
      {s.food && <Food id={p.id} />}
      {s.mood && <Mood id={p.id} />}
      {s.photos && <Photos person={p} />}
      {hidden.length > 0 && <p className="text-sm text-muted">Not shared with you: {hidden.map((x) => x.label.toLowerCase()).join(", ")}.</p>}
    </>
  );
}

/** Copies one of the coach's own programs or templates to the client. */
function Assign({ person: p }: { person: Person }) {
  const today = useToday();
  const programs = usePrograms().data;
  const templates = useTemplates().data?.templates;
  const { giveProgram, giveTemplate } = usePeopleMutations();
  const [programId, setProgramId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [start, setStart] = useState<string>();
  if (!today || !programs || !templates) return null;
  const startDay = start ?? nextMonday(today);
  return (
    <Section title="Assign">
      <div className={`flex flex-col divide-y divide-line px-4 ${card}`}>
        <form
          aria-label="Assign a program"
          className="flex flex-wrap items-end gap-3 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (programId) giveProgram.mutate({ id: p.id, programId, startDay: startDay || null }, { onSuccess: () => setProgramId("") });
          }}
        >
          <div className="min-w-48 flex-1">
            <Field label="Program">
              <Select value={programId} onChange={(e) => setProgramId(e.target.value)}>
                <option value="">Choose…</option>
                {programs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Starts">
            <Input type="date" value={startDay} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Button type="submit" disabled={!programId || giveProgram.isPending}>
            Assign program
          </Button>
        </form>
        <form
          aria-label="Assign a workout"
          className="flex flex-wrap items-end gap-3 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (templateId) giveTemplate.mutate({ id: p.id, templateId }, { onSuccess: () => setTemplateId("") });
          }}
        >
          <div className="min-w-48 flex-1">
            <Field label="Workout">
              <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                <option value="">Choose…</option>
                {templates.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Button type="submit" disabled={!templateId || giveTemplate.isPending}>
            Assign workout
          </Button>
        </form>
      </div>
      <p className="text-xs text-muted">These are your own programs and templates. {p.name} gets a copy.</p>
      <p role="status" className="text-sm text-accent empty:hidden">
        {giveTemplate.isSuccess && !templateId && `${giveTemplate.data.name} is in their templates.`}
      </p>
      <ErrorText>{(giveProgram.isError || giveTemplate.isError) && "Could not assign it. Try again."}</ErrorText>
    </Section>
  );
}

function Programs({ person: p }: { person: Person }) {
  const programs = usePersonPrograms(p.id);
  const today = dayKey(new Date(), p.timezone);
  return (
    <Section title="Programs">
      <Loaded query={programs}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-sm text-muted">No programs yet.</p>
          ) : (
            rows.map((r) => (
              <Link key={r.id} href={`${PEOPLE_PATH}/${p.id}/programs/${r.id}`} className={`flex flex-col gap-3 p-4 hover:bg-raised ${card}`}>
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold">{r.name}</span>
                  <span className="font-mono text-xs text-muted">
                    {programStatus(r, today)} · {r.done} of {r.sessions} done
                    {r.mine && " · from you"}
                  </span>
                </span>
                <SeasonBar phases={r.phases} weeks={r.weeks} week={r.startDay ? weekOn(r.startDay, today) : null} />
              </Link>
            ))
          )
        }
      </Loaded>
    </Section>
  );
}

/** Label on the left, figure on the right. */
function Rows({ rows, empty }: { rows: { key: string; label: string; note?: string; value: string }[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className={`divide-y divide-line ${card}`}>
      {rows.map((r) => (
        <li key={r.key} className="flex min-h-12 items-center gap-3 px-4 py-2">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm">{r.label}</span>
            {r.note && <span className="text-xs text-muted">{r.note}</span>}
          </span>
          <span className="font-mono text-sm">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** The client's day something was recorded on. */
const dayOf = (at: string, p: Person) => formatDay(dayKey(new Date(at), p.timezone));

function Body({ person: p, unit }: { person: Person; unit: UnitSystem }) {
  return (
    <Section title="Weight and body">
      <Loaded query={usePersonPart(p.id, "body")}>
        {(rows) => (
          <Rows
            empty="Nothing logged yet."
            rows={rows.map((r) => ({
              key: r.metric,
              label: METRICS[r.metric].label,
              note: `${dayOf(r.recordedAt, p)}${r.previous ? `, was ${showMetric(r.metric, r.previous.value, unit)}` : ""}`,
              value: showMetric(r.metric, r.value, unit),
            }))}
          />
        )}
      </Loaded>
    </Section>
  );
}

function Sleep({ id }: { id: string }) {
  return (
    <Section title="Sleep">
      <Loaded query={usePersonPart(id, "sleep")}>
        {(rows) => (
          <Rows
            empty="No nights logged in the last 30 days."
            rows={rows.slice(-7).reverse().map((r) => ({ key: r.day, label: formatDay(r.day), note: formatHours(r.asleepS), value: `${r.score}` }))}
          />
        )}
      </Loaded>
    </Section>
  );
}

function Food({ id }: { id: string }) {
  return (
    <Section title="Food">
      <Loaded query={usePersonPart(id, "food")}>
        {(rows) => (
          <Rows
            empty="Nothing logged in the last 14 days."
            rows={[...rows].reverse().map((r) => ({
              key: r.day,
              label: formatDay(r.day),
              note: `Protein ${formatGrams(r.proteinKg)} g, carbs ${formatGrams(r.carbsKg)} g, fat ${formatGrams(r.fatKg)} g`,
              value: `${formatKcal(r.energyKcal)} kcal`,
            }))}
          />
        )}
      </Loaded>
    </Section>
  );
}

function Mood({ id }: { id: string }) {
  return (
    <Section title="Mood and stress">
      <Loaded query={usePersonPart(id, "mood")}>
        {(rows) => (
          <Rows
            empty="No check-ins in the last 30 days."
            rows={rows.slice(-14).reverse().map((r) => ({
              key: `${r.metric}${r.day}`,
              label: r.metric === "mood" ? "Mood" : "Stress",
              note: formatDay(r.day),
              value: scoreLabel(r.metric, r.score),
            }))}
          />
        )}
      </Loaded>
    </Section>
  );
}

function Photos({ person: p }: { person: Person }) {
  const src = (photo: string, size: string) => `/api/v1/people/${p.id}/photos/${photo}/image?size=${size}`;
  return (
    <Section title="Progress photos">
      <Loaded query={usePersonPart(p.id, "photos")}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-sm text-muted">No photos yet.</p>
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {rows.map((r) => (
                <li key={r.id}>
                  <a href={src(r.id, "full")} target="_blank" rel="noopener noreferrer" className="flex flex-col gap-1">
                    {/* eslint-disable-next-line @next/next/no-img-element -- private image served by the API */}
                    <img src={src(r.id, "thumb")} alt={`${r.pose}, ${dayOf(r.takenAt, p)}`} loading="lazy" className="aspect-3/4 w-full rounded-lg object-cover" />
                    <span className="text-xs text-muted">{dayOf(r.takenAt, p)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Section>
  );
}

const removal = {
  buddy: { button: "Remove buddy", ask: "You'll stop seeing each other's workouts." },
  coach: { button: "Remove coach", ask: "They'll lose access now. Programs they added stay." },
  client: { button: "Stop coaching", ask: "You'll lose access now. They keep what you added." },
} as const;

function Remove({ person: p }: { person: Person }) {
  const router = useRouter();
  const { remove } = usePeopleMutations();
  const [asking, setAsking] = useState(false);
  const text = removal[p.role];
  if (!asking)
    return (
      <Button type="button" variant="danger" className="self-start" onClick={() => setAsking(true)}>
        {text.button}
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm">{text.ask}</p>
      <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(p.id, { onSuccess: () => router.push(PEOPLE_PATH) })}>
        Remove
      </Button>
      <Button type="button" variant="secondary" onClick={() => setAsking(false)}>
        Keep
      </Button>
      <ErrorText>{remove.isError && "Could not remove. Try again."}</ErrorText>
    </div>
  );
}

/** A finished workout of someone else's, read-only. */
export function PersonWorkout({ id, workoutId }: { id: string; workoutId: string }) {
  const person = usePerson(id).data;
  const unit = useProfile().data?.unitSystem;
  const workout = usePersonWorkout(id, workoutId);
  return (
    <div className="flex flex-col gap-4">
      <Back href={`${PEOPLE_PATH}/${id}`}>{person?.name ?? "Back"}</Back>
      {workout.isError && <ErrorText>Could not load this workout. Reload to try again.</ErrorText>}
      {workout.data === null && <p className="text-sm text-muted">This workout isn&apos;t shared with you.</p>}
      {workout.data && person && unit && <WorkoutSummary workout={workout.data} unit={unit} timeZone={person.timezone} />}
    </div>
  );
}

/** A client's program. A coach can change or remove one they assigned. */
export function PersonProgram({ id, programId }: { id: string; programId: string }) {
  const router = useRouter();
  const person = usePerson(id).data;
  const unit = useProfile().data?.unitSystem;
  const program = usePersonProgram(id, programId);
  const { saveProgram, removeProgram } = usePeopleMutations();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const back = <Back href={`${PEOPLE_PATH}/${id}`}>{person?.name ?? "Back"}</Back>;
  if (program.isError) return <ErrorText>Could not load this program. Reload to try again.</ErrorText>;
  if (program.data === null)
    return (
      <div className="flex flex-col gap-4">
        {back}
        <p className="text-sm text-muted">This program isn&apos;t shared with you.</p>
      </div>
    );
  if (!program.data || !person || !unit) return <p className="text-sm text-muted">Loading…</p>;
  const p = program.data;
  const today = dayKey(new Date(), person.timezone);
  const week = p.startDay ? weekOn(p.startDay, today) : null;

  if (editing)
    return (
      <div className="flex flex-col gap-6">
        {back}
        <ProgramEditor
          program={p}
          unit={unit}
          onDone={() => setEditing(false)}
          assigned={{ save: (body, onSuccess) => saveProgram.mutate({ id, programId, body }, { onSuccess }), pending: saveProgram.isPending, failed: saveProgram.isError }}
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      {back}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
          <p className="font-mono text-xs text-muted">
            {programStatus(p, today)} · {p.sessions.filter((s) => s.done).length} of {p.sessions.length} done
          </p>
        </div>
        {p.mine && (
          <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
            Edit
          </Button>
        )}
      </header>
      {p.notes && <p className="text-sm whitespace-pre-line text-muted">{p.notes}</p>}
      <SeasonBar phases={p.phases} weeks={p.weeks} week={week} />
      <ol className="flex flex-col gap-4">
        {Array.from({ length: p.weeks }, (_, w) => {
          const sessions = p.sessions.filter((s) => s.week === w);
          if (sessions.length === 0) return null;
          return (
            <li key={w} className={`flex flex-col gap-1 p-4 ${card}`}>
              <h2 className="text-sm font-semibold">
                Week {w + 1}
                {p.startDay && <span className="font-normal text-muted"> · {formatDay(addDays(p.startDay, w * 7))}</span>}
              </h2>
              <ul className="divide-y divide-line">
                {sessions.map((s) => (
                  <li key={s.id} className="flex items-start gap-3 py-2 text-sm">
                    <span className="w-9 shrink-0 font-mono text-xs leading-5 text-muted">{WEEKDAYS[s.weekday]}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium">{s.name}</span>
                      <span className="text-muted">{sessionLine(s, unit)}</span>
                    </span>
                    {s.workoutId ? (
                      <Link href={`${PEOPLE_PATH}/${id}/workouts/${s.workoutId}`} className="font-medium text-accent">
                        Done
                      </Link>
                    ) : (
                      s.done && <span className="text-accent">Done</span>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
      {p.mine &&
        (asking ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm">Remove this program from {person.name}? Workouts they did are kept.</p>
            <Button
              type="button"
              variant="danger"
              disabled={removeProgram.isPending}
              onClick={() => removeProgram.mutate({ id, programId }, { onSuccess: () => router.push(`${PEOPLE_PATH}/${id}`) })}
            >
              Remove
            </Button>
            <Button type="button" variant="secondary" onClick={() => setAsking(false)}>
              Keep
            </Button>
            <ErrorText>{removeProgram.isError && "Could not remove. Try again."}</ErrorText>
          </div>
        ) : (
          <Button type="button" variant="danger" className="self-start" onClick={() => setAsking(true)}>
            Remove program
          </Button>
        ))}
    </div>
  );
}
