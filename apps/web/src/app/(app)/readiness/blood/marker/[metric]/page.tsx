"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { FlagChip } from "@/components/blood";
import { ProgressChart } from "@/components/progress-chart";
import { Button, ErrorText, PageHeader } from "@/components/ui";
import { displayUnit, formatBlood, formatRange, fromStored, roundBlood } from "@/lib/blood";
import { seriesByMarker, useBloodDraws, useBloodMarkers, useBloodMutations } from "@/lib/blood-data";
import { formatDay } from "@/lib/goals";
import { useUnitSystem } from "@/lib/profile";

export default function BloodMarkerPage({ params }: PageProps<"/readiness/blood/marker/[metric]">) {
  const metric = decodeURIComponent(use(params).metric);
  const router = useRouter();
  const system = useUnitSystem() ?? "metric";
  const draws = useBloodDraws();
  const markers = useBloodMarkers();
  const { removeMarker } = useBloodMutations();
  const [confirming, setConfirming] = useState(false);
  const marker = markers.data?.find((m) => m.metric === metric);
  const points = draws.data ? (seriesByMarker(draws.data).get(metric) ?? []) : [];
  const unit = marker ? displayUnit(marker, system) : null;
  const usual = marker && unit ? formatRange(marker.range, unit) : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href="/readiness/blood" className="text-sm text-muted hover:text-foreground">
        ← Blood work
      </Link>
      {(draws.isPending || markers.isPending) && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{(draws.isError || markers.isError) && "Could not load this marker. Reload to try again."}</ErrorText>
      {markers.data && !marker && <p className="text-sm text-muted">This marker does not exist.</p>}
      {marker && unit && draws.data && (
        <>
          <PageHeader title={marker.label} eyebrow="Blood work" />
          {usual && (
            <p className="text-sm text-muted">
              Usual range {usual} {unit.name}. Your lab&apos;s range, when entered, is used instead.
            </p>
          )}
          {points.length === 0 ? (
            <p className="text-sm text-muted">No results yet.</p>
          ) : (
            <>
              <ProgressChart
                points={points.map((p) => ({ date: new Date(`${p.day}T12:00:00Z`), value: p.result.value, label: p.result.flag ? `${p.result.flag[0]!.toUpperCase()}${p.result.flag.slice(1)}` : "" }))}
                title={marker.label}
                format={(v) => String(roundBlood(fromStored(v, unit)))}
                formatDate={(d) => new Intl.DateTimeFormat(undefined, { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" }).format(d)}
                scale={1 / unit.factor}
                band={marker.range}
              />
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {[...points].reverse().map((p) => (
                  <li key={p.result.id}>
                    <Link href={`/readiness/blood/${p.drawId}`} className="flex items-center gap-3 p-4 hover:bg-raised">
                      <span className="flex-1 text-sm">{formatDay(p.day)}</span>
                      {p.result.labRange && <span className="text-xs text-muted">Lab {formatRange(p.result.labRange, unit)}</span>}
                      <span className="font-mono text-sm">{formatBlood(p.result.value, unit)}</span>
                      <FlagChip flag={p.result.flag} />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`/profile/goals?add&metric=${encodeURIComponent(metric)}`} className="text-sm font-semibold text-accent">
              Set a goal
            </Link>
            {marker.id &&
              (confirming ? (
                <span className="ml-auto flex items-center gap-2">
                  <span className="text-sm text-muted">Delete this marker and its results?</span>
                  <Button
                    type="button"
                    variant="danger"
                    disabled={removeMarker.isPending}
                    onClick={() => removeMarker.mutate(marker.id!, { onSuccess: () => router.push("/readiness/blood") })}
                  >
                    Delete
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
                    Keep
                  </Button>
                </span>
              ) : (
                <button type="button" className="ml-auto text-sm font-medium text-danger" onClick={() => setConfirming(true)}>
                  Delete marker
                </button>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
