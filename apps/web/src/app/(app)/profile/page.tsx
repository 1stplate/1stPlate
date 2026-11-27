"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Field, Input, PageHeader, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { formatBodyFat, parseBodyFat, useLogBody, useMeasurements } from "@/lib/measurements";
import { useProfile } from "@/lib/profile";
import { applyTheme, type Theme, THEMES } from "@/lib/theme";
import { formatWeight, heightParts, parseHeight, toKg, type UnitSystem, weightUnit } from "@/lib/units";

type Profile = InferResponseType<typeof api.profile.$get, 200>;
type ProfilePatch = Partial<Pick<Profile, "unitSystem" | "timezone" | "theme" | "heightM" | "birthDate" | "sex">>;

export default function ProfilePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await ok(api.me.$get())).json(),
  });
  const profile = useProfile();
  const save = useMutation({
    mutationFn: async (json: ProfilePatch) => (await ok(api.profile.$patch({ json }))).json(),
    // Show a new finish straight away; put the old one back if the save fails.
    onMutate: (json) => {
      const previous = profile.data?.theme;
      if (json.theme) applyTheme(json.theme);
      return { previous };
    },
    onError: (_err, json, context) => {
      if (json.theme && context?.previous) applyTheme(context.previous);
    },
    onSuccess: (data) => queryClient.setQueryData(["profile"], data),
  });

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    router.push("/sign-in");
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <PageHeader title="Profile" eyebrow={me.data?.email} />

      {profile.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{profile.isError && "Could not load your settings."}</ErrorText>

      {profile.data && (
        <>
          <BodySection profile={profile.data} />

          <section className="flex max-w-md flex-col gap-4">
            <h2 className="label">Preferences</h2>
            <Field label="Units">
              <Select
                value={profile.data.unitSystem}
                disabled={save.isPending}
                onChange={(e) => save.mutate({ unitSystem: e.target.value as Profile["unitSystem"] })}
              >
                <option value="metric">Metric (kg, cm, km)</option>
                <option value="imperial">Imperial (lb, ft, mi)</option>
              </Select>
            </Field>
            <Field label="Time zone">
              <Select
                value={profile.data.timezone}
                disabled={save.isPending}
                onChange={(e) => save.mutate({ timezone: e.target.value })}
              >
                {[...new Set(["UTC", profile.data.timezone, ...Intl.supportedValuesOf("timeZone")])].map((tz) => (
                  <option key={tz} value={tz}>
                    {tz.replaceAll("_", " ")}
                  </option>
                ))}
              </Select>
            </Field>
          </section>

          <FinishPicker
            value={profile.data.theme}
            disabled={save.isPending}
            onChange={(theme) => save.mutate({ theme })}
          />
          <ErrorText>{save.isError && "Could not save. Try again."}</ErrorText>
        </>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="label">Account</h2>
        {me.data && <p className="text-sm text-muted">{me.data.name}</p>}
        <div>
          <Button variant="secondary" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </section>
    </div>
  );
}

/** One line showing the current finish; opens to the three choices. */
function FinishPicker({
  value,
  disabled,
  onChange,
}: {
  value: Theme;
  disabled: boolean;
  onChange: (theme: Theme) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = THEMES.find((t) => t.id === value) ?? THEMES[0];

  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">Appearance</h2>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="finish-options"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-surface px-4 text-left hover:bg-raised"
      >
        <span className="flex gap-1" aria-hidden="true">
          {THEMES.map((t) => (
            <span key={t.id} data-theme={t.id} className="size-3 rounded-full border border-line bg-accent" />
          ))}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold">{current.name}</span>
          <span className="truncate text-xs text-muted">Light or dark follows your device</span>
        </span>
        <span className="text-sm font-medium text-accent">{open ? "Close" : "Change"}</span>
        <Icon name="chevron" size={16} className={`text-muted transition-transform ${open ? "rotate-90" : ""}`} />
      </button>

      {open && (
        <div id="finish-options" role="radiogroup" aria-label="Finish" className="grid gap-3 sm:grid-cols-3">
          {THEMES.map((t) => {
            const selected = value === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-theme={t.id}
                disabled={disabled}
                onClick={() => {
                  onChange(t.id);
                  setOpen(false);
                }}
                className={`flex flex-col gap-3 rounded-xl border bg-background p-3 text-left text-foreground ${
                  selected ? "border-accent ring-1 ring-accent" : "border-line hover:border-muted"
                }`}
              >
                <span className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-2.5">
                  <span className="flex items-center justify-between">
                    <span className="h-1.5 w-10 rounded-full bg-foreground/80" />
                    <span className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[0.5625rem] text-accent">PR</span>
                  </span>
                  <span className="h-1.5 w-16 rounded-full bg-muted/60" />
                  <span className="mt-1 h-5 w-14 rounded-md bg-accent" />
                </span>
                <span className="flex flex-col gap-0.5 px-0.5">
                  <span className="text-sm font-semibold">{t.name}</span>
                  <span className="text-xs text-muted">{t.blurb}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Height, age and sex on the profile; weight and body fat as dated measurements. */
function BodySection({ profile }: { profile: Profile }) {
  const weights = useMeasurements("body_mass", 1);
  const fat = useMeasurements("body_fat", 1);
  if (weights.isPending || fat.isPending) return null;
  // Remount when the latest readings change so the form starts from them.
  return (
    <BodyForm
      key={`${weights.data?.[0]?.id}-${fat.data?.[0]?.id}-${profile.unitSystem}`}
      profile={profile}
      latestKg={weights.data?.[0]?.value ?? null}
      latestFat={fat.data?.[0]?.value ?? null}
      lastWeighed={weights.data?.[0]?.recordedAt ?? null}
    />
  );
}

function BodyForm({
  profile,
  latestKg,
  latestFat,
  lastWeighed,
}: {
  profile: Profile;
  latestKg: number | null;
  latestFat: number | null;
  lastWeighed: string | null;
}) {
  const queryClient = useQueryClient();
  const unit: UnitSystem = profile.unitSystem;
  const [height, setHeight] = useState(() =>
    profile.heightM === null ? { cm: "", ft: "", inch: "" } : heightParts(profile.heightM, unit),
  );
  const [birthDate, setBirthDate] = useState(profile.birthDate ?? "");
  const [sex, setSex] = useState(profile.sex ?? "");
  const startWeight = latestKg === null ? "" : formatWeight(latestKg, unit);
  const startFat = latestFat === null ? "" : formatBodyFat(latestFat).replace("%", "");
  const [weight, setWeight] = useState(startWeight);
  const [bodyFat, setBodyFat] = useState(startFat);
  const [problem, setProblem] = useState<string>();
  const [saved, setSaved] = useState(false);
  const log = useLogBody();
  const patch = useMutation({
    mutationFn: async (json: ProfilePatch) => (await ok(api.profile.$patch({ json }))).json(),
    onSuccess: (data) => queryClient.setQueryData(["profile"], data),
  });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    const heightM = parseHeight(height, unit);
    if (heightM === undefined || (heightM !== null && (heightM < 0.5 || heightM > 2.75))) {
      return setProblem("Height doesn't look right.");
    }
    const w = weight.trim() ? Number(weight) : null;
    if (w !== null && !(w > 0)) return setProblem("Weight must be a number.");
    const f = parseBodyFat(bodyFat);
    if (f === undefined) return setProblem("Body fat is a percentage, 1 to 75.");
    setProblem(undefined);
    try {
      await patch.mutateAsync({
        heightM,
        birthDate: birthDate || null,
        sex: (sex || null) as Profile["sex"],
      });
      // Weight and body fat are a history: only record a new reading when it changed.
      const newWeight = weight.trim() !== startWeight && w !== null ? toKg(w, unit) : null;
      const newFat = bodyFat.trim() !== startFat ? f : null;
      if (newWeight !== null || newFat !== null) await log.mutateAsync({ weightKg: newWeight, bodyFat: newFat });
      setSaved(true);
    } catch {
      setProblem("Could not save. Try again.");
    }
  }

  const pending = patch.isPending || log.isPending;
  const lastWeighedText =
    lastWeighed &&
    new Intl.DateTimeFormat(undefined, { timeZone: profile.timezone, day: "numeric", month: "short", year: "numeric" }).format(
      new Date(lastWeighed),
    );

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="label">Body</h2>
        <p className="text-sm text-muted">
          Used for trends and, later, energy estimates. Log new weigh-ins from the dashboard.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {unit === "metric" ? (
          <Field label="Height (cm)">
            <Input inputMode="numeric" value={height.cm} onChange={(e) => setHeight({ ...height, cm: e.target.value })} />
          </Field>
        ) : (
          <div className="flex flex-col gap-1 text-sm font-medium">
            Height
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2">
                <Input inputMode="numeric" aria-label="Feet" value={height.ft} onChange={(e) => setHeight({ ...height, ft: e.target.value })} />
                <span className="text-muted">ft</span>
              </label>
              <label className="flex items-center gap-2">
                <Input inputMode="numeric" aria-label="Inches" value={height.inch} onChange={(e) => setHeight({ ...height, inch: e.target.value })} />
                <span className="text-muted">in</span>
              </label>
            </div>
          </div>
        )}
        <Field label="Date of birth">
          <Input type="date" value={birthDate} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setBirthDate(e.target.value)} />
        </Field>
        <Field label={`Weight (${weightUnit(unit)})`}>
          <Input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </Field>
        <Field label="Body fat (%)">
          <Input inputMode="decimal" value={bodyFat} placeholder="Optional" onChange={(e) => setBodyFat(e.target.value)} />
        </Field>
        <Field label="Sex">
          <Select value={sex} onChange={(e) => setSex(e.target.value)}>
            <option value="">Not set</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </Select>
        </Field>
      </div>
      {lastWeighedText && <p className="text-xs text-muted">Last weighed {lastWeighedText}</p>}
      <ErrorText>{problem}</ErrorText>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {saved && !pending && <span className="text-sm text-muted">Saved</span>}
      </div>
    </form>
  );
}
