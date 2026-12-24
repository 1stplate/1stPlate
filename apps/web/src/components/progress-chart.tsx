"use client";

import { useEffect, useRef, useState } from "react";

export type Point = { date: Date; value: number; label: string };

const HEIGHT = 200;
const PAD = { top: 12, right: 12, bottom: 24 };
/** Gap between a tick label and the plot. */
const LABEL_GAP = 8;

let ctx: CanvasRenderingContext2D | null | undefined;
/** Width in px of an 11px tick label in `font`. */
function labelWidth(text: string, font: string) {
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return text.length * 7;
  ctx.font = `11px ${font}`;
  return ctx.measureText(text).width;
}

/** Round tick values covering [min, max]. */
function niceTicks(min: number, max: number, count = 4) {
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  // Up to the first tick at or above the highest value, so no point is cut off.
  for (let t = start; ; t += step) {
    ticks.push(Number(t.toFixed(10)));
    if (t >= max - step * 1e-6) break;
  }
  return ticks;
}

/**
 * One series over time: a 2px line with markers, a crosshair that snaps to
 * the nearest session, and a tooltip. Arrow keys move between points. An
 * optional goal shows as a dashed line, and an optional normal range as a band.
 */
export function ProgressChart({
  points,
  format,
  formatDate,
  title,
  goal,
  band,
  scale = 1,
}: {
  points: Point[];
  format: (v: number) => string;
  formatDate: (d: Date) => string;
  title: string;
  goal?: number;
  /** A normal range to shade; either end may be open. */
  band?: readonly [number | null, number | null];
  /** Display units per stored unit (e.g. lb per kg), so ticks are round numbers as shown. */
  scale?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [font, setFont] = useState("");
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setFont(getComputedStyle(el).fontFamily);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const bandEnds = (band ? [...band] : []).filter((v): v is number => v !== null);
  // An open-ended band needs some room past its end to show.
  if (band && bandEnds.length === 1) bandEnds.push(band[0] === null ? bandEnds[0]! * 0.8 : bandEnds[0]! * 1.2);
  const values = [...points.map((p) => p.value), ...(goal === undefined ? [] : [goal]), ...bandEnds];
  const ticks = niceTicks(Math.min(...values) * scale, Math.max(...values) * scale).map((t) => t / scale);
  // Room for the widest tick label.
  const left =
    font ? Math.ceil(Math.max(...ticks.map((t) => labelWidth(format(t), font)))) + LABEL_GAP + 2 : 44;
  const lo = ticks[0];
  const hi = ticks.at(-1)!;
  const t0 = points[0].date.getTime();
  const t1 = points.at(-1)!.date.getTime();
  const plotW = Math.max(0, width - left - PAD.right);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (d: Date) => left + (t1 === t0 ? plotW / 2 : ((d.getTime() - t0) / (t1 - t0)) * plotW);
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.date)},${y(p.value)}`).join("");

  function nearest(clientX: number) {
    const rect = box.current!.getBoundingClientRect();
    const px = clientX - rect.left;
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(x(points[i].date) - px) < Math.abs(x(points[best].date) - px)) best = i;
    }
    return best;
  }

  const shown = active === null ? null : points[active];
  const last = points.at(-1)!;

  return (
    <div
      ref={box}
      className="relative touch-pan-y select-none text-muted [--line:var(--color-accent)]"
    >
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`${title}: ${points.length} sessions, latest ${format(last.value)}`}
          tabIndex={0}
          className="block outline-none focus-visible:ring-2 focus-visible:ring-accent"
          onPointerMove={(e) => setActive(nearest(e.clientX))}
          onPointerDown={(e) => setActive(nearest(e.clientX))}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            const by = e.key === "ArrowLeft" ? -1 : 1;
            setActive((a) => Math.min(points.length - 1, Math.max(0, (a ?? points.length) + by)));
          }}
        >
          {band && bandEnds.length > 0 && (
            <rect
              x={left}
              width={plotW}
              y={band[1] === null ? PAD.top : y(band[1])}
              height={Math.max(0, (band[0] === null ? PAD.top + plotH : y(band[0])) - (band[1] === null ? PAD.top : y(band[1])))}
              className="fill-accent-soft"
            />
          )}
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={left}
                x2={width - PAD.right}
                y1={y(t)}
                y2={y(t)}
                className="stroke-line"
                strokeWidth={1}
              />
              <text x={left - LABEL_GAP} y={y(t)} dy="0.32em" textAnchor="end" className="fill-current text-[11px] tabular-nums">
                {format(t)}
              </text>
            </g>
          ))}
          <text x={left} y={HEIGHT - 6} className="fill-current text-[11px]">
            {formatDate(points[0].date)}
          </text>
          {points.length > 1 && (
            <text x={width - PAD.right} y={HEIGHT - 6} textAnchor="end" className="fill-current text-[11px]">
              {formatDate(last.date)}
            </text>
          )}
          {goal !== undefined && (
            <g>
              <line
                x1={left}
                x2={width - PAD.right}
                y1={y(goal)}
                y2={y(goal)}
                className="stroke-muted"
                strokeWidth={1.5}
                strokeDasharray="4 4"
              />
              <text x={width - PAD.right} y={y(goal) - 5} textAnchor="end" className="fill-current text-[11px] font-medium">
                Goal {format(goal)}
              </text>
            </g>
          )}
          {shown && (
            <line
              x1={x(shown.date)}
              x2={x(shown.date)}
              y1={PAD.top}
              y2={PAD.top + plotH}
              className="stroke-muted"
              strokeWidth={1}
            />
          )}
          <path d={path} fill="none" stroke="var(--line)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <circle
              key={i}
              cx={x(p.date)}
              cy={y(p.value)}
              r={i === active ? 5 : 4}
              fill="var(--line)"
              className="stroke-background"
              strokeWidth={2}
            />
          ))}
        </svg>
      )}
      {shown && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 rounded-lg border border-line bg-background px-2.5 py-1.5 text-xs"
          style={{
            left: Math.min(Math.max(0, x(shown.date) - 70), Math.max(0, width - 140)),
            width: 140,
          }}
        >
          <span className="block font-semibold text-foreground tabular-nums">{format(shown.value)}</span>
          <span className="block">{formatDate(shown.date)}</span>
          <span className="block truncate">{shown.label}</span>
        </div>
      )}
    </div>
  );
}
