"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import Link from "next/link";
import { useState } from "react";
import { DashboardSettings } from "@/components/dashboard-settings";
import { DeleteAccountSection } from "@/components/delete-account";
import { GoalsCard } from "@/components/goals-card";
import { Icon, type IconName } from "@/components/icons";
import { PlanSection } from "@/components/plan-section";
import { Button, DetailList, ErrorText, Field, Input, PageHeader, SectionHeading, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { DISCORD_URL, ROADMAP_URL } from "@/lib/links";
import { formatBodyFat, parseBodyFat, useLogBody, useMeasurements } from "@/lib/measurements";
import { scanKey, useScanStatus } from "@/lib/scan";
import { signOut } from "@/lib/sign-out";
import { useProfile } from "@/lib/profile";
import { applyTheme, GLASS_SCENES, type GlassScene, type Theme, THEMES } from "@/lib/theme";
import { type FoodUnit, formatWeight, heightParts, parseHeight, toKg, type UnitSystem, weightUnit } from "@/lib/units";

type Profile = InferResponseType<typeof api.profile.$get, 200>;
type ProfilePatch = Partial<Pick<Profile, "unitSystem" | "foodUnit" | "timezone" | "theme" | "glassScene" | "sectionsOpen" | "aiPhotos" | "supersetTickAll" | "heightM" | "birthDate" | "sex">>;

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await ok(api.me.$get())).json(),
  });
  const profile = useProfile();
  const scans = useScanStatus();
  const save = useMutation({
    mutationFn: async (json: ProfilePatch) => (await ok(api.profile.$patch({ json }))).json(),
    // The finish saves as soon as it is picked. Show it straight away; put the old one back if the save fails.
    onMutate: (json) => {
      const previous = profile.data;
      if (previous && (json.theme || json.glassScene)) applyTheme(json.theme ?? previous.theme, json.glassScene ?? previous.glassScene);
      return { previous };
    },
    onError: (_err, json, context) => {
      if ((json.theme || json.glassScene) && context?.previous) applyTheme(context.previous.theme, context.previous.glassScene);
    },
    onSuccess: (data, json) => {
      queryClient.setQueryData(["profile"], data);
      if (json.aiPhotos !== undefined) void queryClient.invalidateQueries({ queryKey: scanKey });
    },
  });

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <PageHeader title="Profile" />

      {me.data && (
        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Icon name="profile" size={18} />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold">{me.data.name}</span>
            <span className="truncate text-sm text-muted">{me.data.email}</span>
          </span>
        </div>
      )}

      {profile.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{profile.isError && "Could not load your settings."}</ErrorText>

      {profile.data && (
        <>
          <section className="flex flex-col gap-3">
            <h2 className="label">Progress</h2>
            <LinkCard href="/profile/photos" icon="camera" title="Progress photos" note="Private, side by side over time" />
          </section>

          <GoalsCard unit={profile.data.unitSystem} timeZone={profile.data.timezone} />

          <BodySection profile={profile.data} />
          <PreferencesSection profile={profile.data} />

          <FinishPicker
            value={profile.data.theme}
            scene={profile.data.glassScene}
            disabled={save.isPending}
            onChange={(theme) => save.mutate({ theme })}
            onScene={(glassScene) => save.mutate({ glassScene })}
          />
          <Field label="Collapsible sections start">
            <Select
              value={profile.data.sectionsOpen ? "open" : "closed"}
              disabled={save.isPending}
              onChange={(e) => save.mutate({ sectionsOpen: e.target.value === "open" })}
            >
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </Select>
          </Field>
          <div className="flex flex-col gap-1">
            <Field label="Supersets">
              <Select
                value={profile.data.supersetTickAll ? "all" : "one"}
                disabled={save.isPending}
                onChange={(e) => save.mutate({ supersetTickAll: e.target.value === "all" })}
              >
                <option value="one">Tick each set</option>
                <option value="all">Last exercise ticks the round</option>
              </Select>
            </Field>
            <p className="text-sm text-muted">With the round setting, ticking a set of the last exercise in a superset ticks the same set of the others.</p>
          </div>
          {scans.data?.available && (
            <div className="flex flex-col gap-1">
              <Field label="Food photo scans">
                <Select
                  value={profile.data.aiPhotos ? "on" : "off"}
                  disabled={save.isPending}
                  onChange={(e) => save.mutate({ aiPhotos: e.target.value === "on" })}
                >
                  <option value="on">On</option>
                  <option value="off">Off</option>
                </Select>
              </Field>
              <p className="text-sm text-muted">Photos are sent to {scans.data.sentTo} to read and aren&apos;t kept.</p>
            </div>
          )}
          <ErrorText>{save.isError && "Could not save. Try again."}</ErrorText>

          <DashboardSettings hidden={profile.data.dashboardHidden} />
        </>
      )}

      <PlanSection />

      <section className="flex flex-col gap-3">
        <h2 className="label">This device</h2>
        <LinkCard href="/profile/notifications" icon="bell" title="Notifications" note="Routine reminders on this device" />
        <LinkCard href="/profile/install" icon="download" title="Add to your phone" note="Put 1stPlate on your home screen" />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="label">Connections</h2>
        <LinkCard href="/profile/connections" icon="spark" title="Connections" note="AI apps, tokens, the API and webhooks" />
        <LinkCard href="/coach/ai" icon="key" title="Your AI" note="Choose the AI for the coach and photo scans" />
        <LinkCard href="/profile/import" icon="upload" title="Import history" note="From Strong, Hevy or a fitness.md file" />
        <LinkCard href="/api/v1/account/export" download icon="download" title="Download my data" note="Everything in your account, as a JSON file" />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="label">Community</h2>
        <LinkCard href={DISCORD_URL} external icon="chat" title="Join the Discord" note="Get help, suggest features and talk training" />
        <LinkCard href={ROADMAP_URL} external icon="map" title="Roadmap" note="What's coming to 1stPlate" />
      </section>

      <div className="flex flex-col gap-8 border-t border-line pt-8">
        <div>
          <Button variant="secondary" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
        <DeleteAccountSection />
      </div>
    </div>
  );
}

/** A row that opens another page. */
function LinkCard({
  href,
  icon,
  title,
  note,
  external = false,
  download = false,
}: {
  href: string;
  icon: IconName;
  title: string;
  note: string;
  external?: boolean;
  /** A file to save, so a plain link rather than a page change. */
  download?: boolean;
}) {
  const body = (
    <>
      <span className="flex items-center gap-3">
        <Icon name={icon} size={18} className="text-accent" />
        <span className="flex flex-col">
          <span className="text-sm font-semibold">{title}</span>
          <span className="text-xs text-muted">{note}</span>
        </span>
      </span>
      {external ? (
        <>
          <Icon name="external" size={16} className="text-muted" />
          <span className="sr-only">(opens in a new tab)</span>
        </>
      ) : (
        <Icon name="chevron" size={16} className="text-muted" />
      )}
    </>
  );
  const className = "flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 hover:bg-raised";
  if (download) {
    return (
      <a href={href} download className={className}>
        {body}
      </a>
    );
  }
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {body}
    </a>
  ) : (
    <Link href={href} className={className}>
      {body}
    </Link>
  );
}

const unitLabels: Record<UnitSystem, string> = {
  metric: "Metric (kg, cm, km)",
  imperial: "Imperial (lb, ft, mi)",
};
const foodUnitLabels: Record<FoodUnit, string> = { g: "Grams", oz: "Ounces" };

/** Units and time zone: shown as values, changed and saved together through Edit. */
function PreferencesSection({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [unitSystem, setUnitSystem] = useState(profile.unitSystem);
  const [foodUnit, setFoodUnit] = useState(profile.foodUnit);
  const [timezone, setTimezone] = useState(profile.timezone);
  const save = useMutation({
    mutationFn: async (json: ProfilePatch) => (await ok(api.profile.$patch({ json }))).json(),
    onSuccess: (data) => {
      queryClient.setQueryData(["profile"], data);
      setEditing(false);
    },
  });

  function edit() {
    setUnitSystem(profile.unitSystem);
    setFoodUnit(profile.foodUnit);
    setTimezone(profile.timezone);
    save.reset();
    setEditing(true);
  }

  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title="Units and time zone" onEdit={editing ? undefined : edit} />
      {editing ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({ unitSystem, foodUnit, timezone });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Units">
              <Select value={unitSystem} onChange={(e) => setUnitSystem(e.target.value as UnitSystem)}>
                <option value="metric">{unitLabels.metric}</option>
                <option value="imperial">{unitLabels.imperial}</option>
              </Select>
            </Field>
            <Field label="Food weights">
              <Select value={foodUnit} onChange={(e) => setFoodUnit(e.target.value as FoodUnit)}>
                <option value="g">{foodUnitLabels.g}</option>
                <option value="oz">{foodUnitLabels.oz}</option>
              </Select>
            </Field>
            <Field label="Time zone">
              <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                {[...new Set(["UTC", profile.timezone, ...Intl.supportedValuesOf("timeZone")])].map((tz) => (
                  <option key={tz} value={tz}>
                    {tz.replaceAll("_", " ")}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <ErrorText>{save.isError && "Could not save. Try again."}</ErrorText>
          <FormActions pending={save.isPending} onCancel={() => setEditing(false)} />
        </form>
      ) : (
        <DetailList
          items={[
            { label: "Units", value: unitLabels[profile.unitSystem] },
            { label: "Food weights", value: foodUnitLabels[profile.foodUnit] },
            { label: "Time zone", value: profile.timezone.replaceAll("_", " ") },
          ]}
        />
      )}
    </section>
  );
}

/** Save and Cancel at the foot of a section being edited. */
function FormActions({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
      <Button type="button" variant="secondary" disabled={pending} onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

/** One line showing the current finish; opens to the choices. */
function FinishPicker({
  value,
  scene,
  disabled,
  onChange,
  onScene,
}: {
  value: Theme;
  scene: GlassScene;
  disabled: boolean;
  onChange: (theme: Theme) => void;
  onScene: (scene: GlassScene) => void;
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
            <span key={t.id} data-theme={t.id} data-scene={scene} className="size-3 rounded-full border border-line bg-accent" />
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
        <div id="finish-options" role="radiogroup" aria-label="Finish" className="grid gap-3 sm:grid-cols-2">
          {THEMES.map((t) => {
            const selected = value === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-theme={t.id}
                data-scene={scene}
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

      {value === "glass" && (
        <div role="radiogroup" aria-label="Glass background" className="grid grid-cols-3 gap-3">
          {GLASS_SCENES.map((s) => {
            const selected = scene === s.id;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-theme="glass"
                data-scene={s.id}
                disabled={disabled}
                onClick={() => onScene(s.id)}
                className={`flex h-24 items-end rounded-xl border p-2 text-foreground ${selected ? "border-accent ring-1 ring-accent" : "border-line hover:border-muted"}`}
              >
                <span className="rounded-md bg-(--t-bar) px-2 py-0.5 text-xs font-semibold">{s.name}</span>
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
  const startHeight =
    profile.heightM === null ? { cm: "", ft: "", inch: "" } : heightParts(profile.heightM, unit);
  const startWeight = latestKg === null ? "" : formatWeight(latestKg, unit);
  const startFat = latestFat === null ? "" : formatBodyFat(latestFat).replace("%", "");
  const empty =
    profile.heightM === null && !profile.birthDate && !profile.sex && latestKg === null && latestFat === null;
  // Nothing to show yet: go straight to the form.
  const [editing, setEditing] = useState(empty);
  const [height, setHeight] = useState(startHeight);
  const [birthDate, setBirthDate] = useState(profile.birthDate ?? "");
  const [sex, setSex] = useState(profile.sex ?? "");
  const [weight, setWeight] = useState(startWeight);
  const [bodyFat, setBodyFat] = useState(startFat);
  const [problem, setProblem] = useState<string>();
  const log = useLogBody();
  const patch = useMutation({
    mutationFn: async (json: ProfilePatch) => (await ok(api.profile.$patch({ json }))).json(),
    onSuccess: (data) => queryClient.setQueryData(["profile"], data),
  });

  /** Put the fields back to what is saved and close the form. */
  function cancel() {
    setHeight(startHeight);
    setBirthDate(profile.birthDate ?? "");
    setSex(profile.sex ?? "");
    setWeight(startWeight);
    setBodyFat(startFat);
    setProblem(undefined);
    setEditing(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const heightM = parseHeight(height, unit);
    // Unchanged fields aren't sent: they'd come back rounded.
    const sameHeight = JSON.stringify(height) === JSON.stringify(startHeight);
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
        ...(!sameHeight && { heightM }),
        birthDate: birthDate || null,
        sex: (sex || null) as Profile["sex"],
      });
      // Weight and body fat are a history: only record a new reading when it changed.
      const newWeight = weight.trim() !== startWeight && w !== null ? toKg(w, unit) : null;
      const newFat = bodyFat.trim() !== startFat ? f : null;
      if (newWeight !== null || newFat !== null) await log.mutateAsync({ weightKg: newWeight, bodyFat: newFat });
      setEditing(false);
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
  const heading = (
    <SectionHeading
      title="Body"
      description="Used for trends and, later, energy estimates. Log new weigh-ins from the dashboard."
      onEdit={editing ? undefined : () => setEditing(true)}
    />
  );

  if (!editing) {
    return (
      <section className="flex flex-col gap-4">
        {heading}
        <DetailList
          items={[
            {
              label: "Height",
              value:
                profile.heightM === null
                  ? null
                  : unit === "metric"
                    ? `${startHeight.cm} cm`
                    : `${startHeight.ft} ft ${startHeight.inch} in`,
            },
            {
              label: "Date of birth",
              value: profile.birthDate ? formatBirthDate(profile.birthDate) : null,
              note: profile.birthDate ? `${ageOn(profile.birthDate)} years old` : undefined,
            },
            {
              label: "Weight",
              value: latestKg === null ? null : `${startWeight} ${weightUnit(unit)}`,
              note: lastWeighedText ? `Last weighed ${lastWeighedText}` : undefined,
            },
            { label: "Body fat", value: latestFat === null ? null : formatBodyFat(latestFat) },
            { label: "Sex", value: profile.sex ? sexLabels[profile.sex] : null },
          ]}
        />
      </section>
    );
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {heading}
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
      {/* With nothing saved yet there is nothing to go back to, so no Cancel. */}
      {empty ? (
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      ) : (
        <FormActions pending={pending} onCancel={cancel} />
      )}
    </form>
  );
}

const sexLabels: Record<NonNullable<Profile["sex"]>, string> = { female: "Female", male: "Male" };

/** "12 Mar 1990". A birth date is a calendar date, so format it in UTC to keep the day. */
const formatBirthDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** Whole years from a YYYY-MM-DD birth date to today. */
function ageOn(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const now = new Date();
  const month = now.getMonth() + 1;
  const hadBirthday = month > m || (month === m && now.getDate() >= d);
  return now.getFullYear() - y - (hadBirthday ? 0 : 1);
}
