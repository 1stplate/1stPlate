"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { PrimaryAction } from "@/components/primary-action";
import { Button, ErrorText, Field, Input, PageHeader, Select } from "@/components/ui";
import { useMeasurements } from "@/lib/measurements";
import {
  dayIn,
  type Photo,
  type PhotoList,
  photoSrc,
  type Pose,
  POSE_LABELS,
  POSES,
  useDeletePhoto,
  usePhotos,
  useUploadPhoto,
} from "@/lib/photos";
import { useProfile } from "@/lib/profile";
import { zonedInstant } from "@/lib/schedule";
import { formatWeight, type UnitSystem, weightUnit } from "@/lib/units";

const dayLabel = (day: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(
    new Date(`${day}T12:00:00`),
  );

const shortDay = (day: string) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "2-digit" }).format(new Date(`${day}T12:00:00`));

export default function PhotosPage() {
  const profile = useProfile();
  const photos = usePhotos();
  const [mode, setMode] = useState<"timeline" | "add" | "compare">("timeline");
  const timeZone = profile.data?.timezone;
  const unit = profile.data?.unitSystem;
  const data = photos.data;
  const canAdd = data?.uploads.available;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Link href="/profile" className="text-sm text-muted hover:text-foreground">
        ← Profile
      </Link>
      <PageHeader title="Progress photos">
        {data && data.photos.length > 1 && mode === "timeline" && (
          <Button variant="secondary" onClick={() => setMode("compare")}>
            Compare
          </Button>
        )}
        {canAdd && mode === "timeline" && (
          <PrimaryAction label="Add photos" onClick={() => setMode("add")} />
        )}
      </PageHeader>

      <ErrorText>{(photos.isError || profile.isError) && "Could not load your photos. Reload to try again."}</ErrorText>
      {(photos.isPending || profile.isPending) && <p className="text-sm text-muted">Loading…</p>}

      {data && timeZone && unit && (
        <>
          <Status data={data} />
          {mode === "add" && <AddPhotos timeZone={timeZone} onClose={() => setMode("timeline")} />}
          {mode === "compare" && <Compare photos={data.photos} timeZone={timeZone} onClose={() => setMode("timeline")} />}
          {mode !== "compare" && <Timeline photos={data.photos} timeZone={timeZone} unit={unit} />}
        </>
      )}
    </div>
  );
}

/** Today's allowance, or why uploads are off. */
function Status({ data }: { data: PhotoList }) {
  if (!data.uploads.available) {
    return (
      <p className="text-sm text-muted">
        {data.uploads.reason === "no_storage"
          ? "Photo storage isn't set up on this server. See MEDIA_DIR in the setup docs."
          : "Photo uploads are coming soon."}
      </p>
    );
  }
  if (data.today.limit === null) return <p className="text-sm text-muted">Private to you.</p>;
  const left = Math.max(0, data.today.limit - data.today.used);
  return (
    <p className="text-sm text-muted">
      Private to you. {left} of {data.today.limit} uploads left today.
    </p>
  );
}

type Picked = { key: string; file: File; url: string; state: "waiting" | "uploading" | "done" | "failed" };

function AddPhotos({ timeZone, onClose }: { timeZone: string; onClose: () => void }) {
  const upload = useUploadPhoto();
  const today = dayIn(new Date(), timeZone);
  const [day, setDay] = useState(today);
  const [pose, setPose] = useState<Pose>("front");
  const [picked, setPicked] = useState<Picked[]>([]);
  const [problem, setProblem] = useState<string>();
  const busy = picked.some((p) => p.state === "uploading");
  const left = picked.filter((p) => p.state !== "done");

  // Free the preview URLs when the form closes.
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  function add(list: FileList | null) {
    const next = [...(list ?? [])].map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { key: url, file, url, state: "waiting" as const };
    });
    setPicked((p) => [...p, ...next]);
  }

  const setState = (key: string, state: Picked["state"]) =>
    setPicked((p) => p.map((x) => (x.key === key ? { ...x, state } : x)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setProblem(undefined);
    const takenAt = day === today ? new Date().toISOString() : zonedInstant(day, "12:00", timeZone).toISOString();
    for (const p of left) {
      setState(p.key, "uploading");
      try {
        await upload.mutateAsync({ file: p.file, pose, takenAt });
        setState(p.key, "done");
      } catch (err) {
        setState(p.key, "failed");
        setProblem((err as Error).message);
        return;
      }
    }
    onClose();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Photos">
          <Input
            type="file"
            accept="image/*"
            multiple
            disabled={busy}
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
            className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-raised file:px-2 file:py-1 file:text-foreground"
          />
        </Field>
        <Field label="Pose">
          <Select value={pose} onChange={(e) => setPose(e.target.value as Pose)}>
            {POSES.map((p) => (
              <option key={p} value={p}>
                {POSE_LABELS[p]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Day">
          <Input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value || today)} />
        </Field>
      </div>
      {picked.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {picked.map((p) => (
            <div key={p.key} className="relative aspect-[3/4] overflow-hidden rounded-lg border border-line bg-raised">
              {/* Shown when the browser can't preview the format (HEIC outside Safari). */}
              <span className="absolute inset-0 flex items-center justify-center break-all p-2 text-center text-[0.625rem] text-muted">
                {p.file.name}
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview of a file not yet uploaded */}
              <img
                src={p.url}
                alt={p.file.name}
                className={`absolute inset-0 h-full w-full object-cover ${p.state === "done" ? "opacity-50" : ""}`}
                onError={(e) => (e.currentTarget.style.display = "none")}
              />
              {p.state !== "waiting" && (
                <span className="absolute bottom-1 left-1 rounded bg-background/80 px-1.5 py-0.5 text-[0.625rem] font-medium">
                  {{ uploading: "Uploading…", done: "Done", failed: "Failed" }[p.state]}
                </span>
              )}
              {!busy && p.state !== "done" && (
                <button
                  type="button"
                  aria-label={`Remove ${p.file.name}`}
                  onClick={() => setPicked((all) => all.filter((x) => x.key !== p.key))}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-background/80 text-sm"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-muted">Location and camera details are removed.</p>
      <ErrorText>{problem}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || left.length === 0}>
          {busy ? "Uploading…" : left.length > 1 ? `Upload ${left.length}` : "Upload"}
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function groupByDay(photos: Photo[], timeZone: string) {
  const days = new Map<string, Photo[]>();
  for (const p of photos) {
    const day = dayIn(p.takenAt, timeZone);
    days.set(day, [...(days.get(day) ?? []), p]);
  }
  // Front, side, back within a day.
  return [...days.entries()].map(([day, items]) => [day, items.sort((a, b) => POSES.indexOf(a.pose) - POSES.indexOf(b.pose))] as const);
}

function Timeline({ photos, timeZone, unit }: { photos: Photo[]; timeZone: string; unit: UnitSystem }) {
  const weights = useMeasurements("body_mass", 500);
  const [open, setOpen] = useState<Photo>();
  const days = useMemo(() => groupByDay(photos, timeZone), [photos, timeZone]);
  const weightOn = useMemo(() => {
    const map = new Map<string, number>();
    // Newest first, so the day's last weigh-in wins.
    for (const w of weights.data ?? []) {
      const day = dayIn(w.recordedAt, timeZone);
      if (!map.has(day)) map.set(day, w.value);
    }
    return map;
  }, [weights.data, timeZone]);

  if (photos.length === 0) {
    return <p className="text-sm text-muted">No photos yet. Front, side and back every week or two works well.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      {open && <Viewer photo={open} onClose={() => setOpen(undefined)} />}
      {days.map(([day, items]) => (
        <section key={day} className="flex flex-col gap-2">
          <h2 className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-semibold">{dayLabel(day)}</span>
            {weightOn.has(day) && (
              <span className="font-mono text-xs text-muted">
                {formatWeight(weightOn.get(day)!, unit)} {weightUnit(unit)}
              </span>
            )}
          </h2>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {items.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setOpen(p)}
                className="relative aspect-[3/4] overflow-hidden rounded-lg border border-line bg-raised"
              >
                {p.status === "ready" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- private image served by the API
                  <img src={photoSrc(p.id, "thumb")} alt={`${POSE_LABELS[p.pose]}, ${dayLabel(day)}`} loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center p-2 text-xs text-muted">Removed</span>
                )}
                <span className="absolute bottom-1 left-1 rounded bg-background/80 px-1.5 py-0.5 text-[0.625rem] font-medium">
                  {POSE_LABELS[p.pose]}
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Viewer({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const remove = useDeletePhoto();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3">
      {photo.status === "ready" ? (
        // eslint-disable-next-line @next/next/no-img-element -- private image served by the API
        <img src={photoSrc(photo.id, "full")} alt={POSE_LABELS[photo.pose]} className="max-h-[70vh] w-full rounded-lg object-contain" />
      ) : (
        <p className="text-sm">Removed by 1stPlate{photo.statusReason ? `: ${photo.statusReason}` : "."}</p>
      )}
      <ErrorText>{remove.isError && "Could not delete. Try again."}</ErrorText>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
        {confirming ? (
          <Button variant="danger" className="ml-auto" disabled={remove.isPending} onClick={() => remove.mutate(photo.id, { onSuccess: onClose })}>
            {remove.isPending ? "Deleting…" : "Delete for good"}
          </Button>
        ) : (
          <Button variant="danger" className="ml-auto" onClick={() => setConfirming(true)}>
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}

/** Two days side by side, one pose. */
function Compare({ photos, timeZone, onClose }: { photos: Photo[]; timeZone: string; onClose: () => void }) {
  const ready = photos.filter((p) => p.status === "ready");
  const days = groupByDay(ready, timeZone).map(([day]) => day);
  const [pose, setPose] = useState<Pose>(ready[0]?.pose ?? "front");
  const [before, setBefore] = useState(days.at(-1) ?? "");
  const [after, setAfter] = useState(days[0] ?? "");
  const pick = (day: string) => ready.find((p) => p.pose === pose && dayIn(p.takenAt, timeZone) === day);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Before">
          <Select value={before} onChange={(e) => setBefore(e.target.value)}>
            {days.map((d) => (
              <option key={d} value={d}>
                {shortDay(d)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="After">
          <Select value={after} onChange={(e) => setAfter(e.target.value)}>
            {days.map((d) => (
              <option key={d} value={d}>
                {shortDay(d)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="col-span-2 sm:col-span-1">
          <Field label="Pose">
            <Select value={pose} onChange={(e) => setPose(e.target.value as Pose)}>
              {POSES.map((p) => (
                <option key={p} value={p}>
                  {POSE_LABELS[p]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[before, after].map((day, i) => {
          const p = pick(day);
          return (
            <figure key={i} className="flex flex-col gap-1">
              <div className="aspect-[3/4] overflow-hidden rounded-lg border border-line bg-raised">
                {p ? (
                  // eslint-disable-next-line @next/next/no-img-element -- private image served by the API
                  <img src={photoSrc(p.id, "full")} alt={`${POSE_LABELS[pose]}, ${dayLabel(day)}`} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center p-2 text-center text-xs text-muted">
                    No {POSE_LABELS[pose].toLowerCase()} photo that day
                  </span>
                )}
              </div>
              <figcaption className="text-xs text-muted">{day && dayLabel(day)}</figcaption>
            </figure>
          );
        })}
      </div>
      <div>
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
}
