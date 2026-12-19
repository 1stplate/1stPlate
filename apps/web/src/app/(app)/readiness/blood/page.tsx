"use client";

import Link from "next/link";
import { FlagChip, outOfRange, shownValue } from "@/components/blood";
import { Icon } from "@/components/icons";
import { ErrorText, PageHeader } from "@/components/ui";
import { markerHref, seriesByMarker, useBloodDraws, useBloodMarkers } from "@/lib/blood-data";
import { formatDay } from "@/lib/goals";
import { useProfile, useUnitSystem } from "@/lib/profile";

export default function BloodWorkPage() {
  const system = useUnitSystem() ?? "metric";
  const draws = useBloodDraws();
  const markers = useBloodMarkers();
  const profile = useProfile();
  const byMetric = new Map((markers.data ?? []).map((m) => [m.metric, m]));
  const series = draws.data ? [...seriesByMarker(draws.data)] : [];

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href="/readiness" className="text-sm text-muted hover:text-foreground">
        ← Readiness
      </Link>
      <PageHeader title="Blood work" eyebrow="Readiness">
        <Link
          href="/readiness/blood/new"
          className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90"
        >
          <Icon name="plus" size={16} strokeWidth={2} />
          Add blood test
        </Link>
      </PageHeader>

      <ErrorText>{draws.isError && "Could not load your blood work. Reload to try again."}</ErrorText>
      {draws.isPending && <p className="text-sm text-muted">Loading…</p>}
      {profile.data && !profile.data.sex && (
        <p className="rounded-xl border border-line bg-surface p-3 text-sm">
          Add your sex on your{" "}
          <Link href="/profile" className="font-medium text-accent">
            Profile
          </Link>{" "}
          to flag markers whose range depends on it, like ferritin and testosterone.
        </p>
      )}
      {draws.data?.length === 0 && (
        <p className="text-sm text-muted">No blood tests yet. Add one to see each marker over time, flagged against its normal range.</p>
      )}

      {series.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="label">Markers</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {series.map(([metric, points]) => {
              const latest = points.at(-1)!;
              return (
                <li key={metric}>
                  <Link href={markerHref(metric)} className="flex items-center gap-3 p-4 hover:bg-raised">
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm font-medium">{latest.result.label}</span>
                      <span className="text-xs text-muted">
                        {formatDay(latest.day)}
                        {points.length > 1 && ` · ${points.length} results`}
                      </span>
                    </span>
                    <span className="font-mono text-sm">{shownValue(byMetric.get(metric), latest.result.value, latest.result.unit, system)}</span>
                    <FlagChip flag={latest.result.flag} />
                    <Icon name="chevron" size={16} className="text-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {draws.data && draws.data.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="label">Tests</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {draws.data.map((d) => (
              <li key={d.id}>
                <Link href={`/readiness/blood/${d.id}`} className="flex items-center gap-3 p-4 hover:bg-raised">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium">{formatDay(d.day)}</span>
                    <span className="truncate text-xs text-muted">
                      {[d.lab, `${d.results.length} ${d.results.length === 1 ? "result" : "results"}`, outOfRange(d)].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Icon name="chevron" size={16} className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
