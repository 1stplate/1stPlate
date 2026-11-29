import type { ReactNode } from "react";

/*
 * Outline previews of planned screens, drawn from the Bare Metal designs.
 * Shapes only, no data: grey bars for text, accent for what the screen is about.
 * Decorative, so hidden from screen readers; the card's title says what it is.
 */

type W = `${number}%`;

/** A line of text. */
export function Bar({ w = "100%", accent, thick }: { w?: W; accent?: boolean; thick?: boolean }) {
  return <span className={`block shrink-0 rounded-full ${thick ? "h-3" : "h-2"} ${accent ? "bg-accent" : "bg-raised"}`} style={{ width: w }} />;
}

/** A progress bar: track with a fill. */
function Meter({ fill }: { fill: number }) {
  return (
    <span className="block h-1.5 w-full rounded-full bg-raised">
      <span className="block h-full rounded-full bg-accent" style={{ width: `${fill}%` }} />
    </span>
  );
}

/** Title over detail, with an optional value on the right. */
function Row({ w = "55%", value = true, chip }: { w?: W; value?: boolean; chip?: boolean }) {
  return (
    <span className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
      <span className="flex flex-1 flex-col gap-1.5">
        <Bar w={w} />
        <Bar w="35%" />
      </span>
      {chip && <span className="h-4 w-9 rounded bg-accent-soft" />}
      {value && <Bar w="14%" />}
    </span>
  );
}

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`flex flex-col gap-2.5 rounded-lg border border-line bg-background/40 p-3 ${className}`}>{children}</span>;
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="label text-[0.5625rem]!">{children}</span>;
}

/** Vertical bars, the last one accented. */
function Columns({ heights }: { heights: number[] }) {
  return (
    <span className="flex h-14 items-end gap-1">
      {heights.map((h, i) => (
        <span key={i} className={`flex-1 rounded-sm ${i === heights.length - 1 ? "bg-accent" : "bg-raised"}`} style={{ height: `${h}%` }} />
      ))}
    </span>
  );
}

/** A trend line over scattered points. */
function Trend() {
  return (
    <svg viewBox="0 0 200 60" className="h-14 w-full" preserveAspectRatio="none">
      {[8, 22, 30, 44, 58, 70, 86, 100, 114, 128, 142, 158, 172, 188].map((x, i) => (
        <circle key={x} cx={x} cy={18 + ((i * 37) % 23) + i * 1.6} r="2" className="fill-raised" />
      ))}
      <polyline points="4,22 50,30 100,36 150,42 196,48" className="fill-none stroke-accent" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Pills({ n, active = 0 }: { n: number; active?: number }) {
  return (
    <span className="flex gap-1.5">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={`h-5 w-12 rounded-full ${i === active ? "bg-accent-soft" : "border border-line"}`} />
      ))}
    </span>
  );
}

function Button({ w = "100%" }: { w?: W }) {
  return <span className="block h-7 rounded-md bg-accent" style={{ width: w }} />;
}

// ── Nutrition ──────────────────────────────────────────────

export function FoodLogPreview() {
  return (
    <>
      <Card>
        <Eyebrow>Today</Eyebrow>
        <Bar w="45%" thick />
        <Meter fill={66} />
        <span className="grid grid-cols-3 gap-2">
          {[70, 55, 40].map((f) => (
            <span key={f} className="flex flex-col gap-1.5">
              <Bar w="50%" />
              <Meter fill={f} />
            </span>
          ))}
        </span>
      </Card>
      <Card>
        {["Breakfast", "Lunch", "Snacks"].map((m) => (
          <Row key={m} w="40%" />
        ))}
      </Card>
    </>
  );
}

export function TargetsPreview() {
  return (
    <Card>
      <span className="flex justify-between">
        <Eyebrow>Daily targets</Eyebrow>
        <Bar w="12%" accent />
      </span>
      <Bar w="50%" thick />
      {[80, 60, 45].map((f) => (
        <span key={f} className="flex flex-col gap-1.5">
          <span className="flex justify-between">
            <Bar w="25%" />
            <Bar w="20%" />
          </span>
          <Meter fill={f} />
        </span>
      ))}
    </Card>
  );
}

export function FoodSearchPreview() {
  return (
    <>
      <span className="flex gap-2">
        <span className="h-8 flex-1 rounded-md border border-line" />
        <span className="flex h-8 w-8 items-center justify-center rounded-md border border-line">
          <span className="flex h-3.5 items-end gap-px">
            {[3, 1, 2, 1, 3, 2, 1].map((w, i) => (
              <span key={i} className="h-full bg-muted" style={{ width: w }} />
            ))}
          </span>
        </span>
      </span>
      <Pills n={4} />
      <Card>
        <Row chip />
        <Row w="45%" />
        <Row w="60%" chip />
      </Card>
    </>
  );
}

export function TrendWeightPreview() {
  return (
    <Card>
      <span className="flex justify-between">
        <Bar w="35%" thick />
        <Bar w="20%" accent />
      </span>
      <Trend />
      <span className="grid grid-cols-2 gap-3 border-t border-line pt-2.5">
        <span className="flex flex-col gap-1.5">
          <Eyebrow>Expenditure</Eyebrow>
          <Bar w="50%" />
        </span>
        <span className="flex flex-col gap-1.5">
          <Eyebrow>Intake</Eyebrow>
          <Bar w="45%" />
        </span>
      </span>
    </Card>
  );
}

export function ImportPreview() {
  return (
    <>
      <span className="flex gap-1.5">
        {["01", "02", "03"].map((s, i) => (
          <span key={s} className={`flex h-6 flex-1 items-center rounded-full px-2 font-mono text-[0.5625rem] ${i === 1 ? "bg-accent-soft text-accent" : "border border-line text-muted"}`}>
            {s}
          </span>
        ))}
      </span>
      <Card>
        <span className="grid grid-cols-4 gap-2">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="flex flex-col gap-1.5">
              <Bar w="70%" thick />
              <Bar w="50%" />
            </span>
          ))}
        </span>
      </Card>
      <Card>
        <Row value={false} />
        <Row w="45%" value={false} />
      </Card>
    </>
  );
}

export function CoachChatPreview() {
  return (
    <Card>
      <span className="ml-auto flex w-3/5 flex-col gap-1.5 rounded-lg bg-accent-soft p-2.5">
        <Bar w="90%" />
        <Bar w="60%" />
      </span>
      <span className="flex w-4/5 flex-col gap-1.5 rounded-lg border border-line p-2.5">
        <Bar w="95%" />
        <Bar w="80%" />
        <Bar w="50%" />
      </span>
      <span className="h-8 rounded-md border border-line" />
    </Card>
  );
}

export function PhotoLogPreview() {
  return (
    <>
      <span className="relative flex aspect-[4/3] items-center justify-center rounded-lg border border-line bg-raised/40">
        {["left-2 top-2 border-l-2 border-t-2", "right-2 top-2 border-r-2 border-t-2", "bottom-2 left-2 border-b-2 border-l-2", "bottom-2 right-2 border-b-2 border-r-2"].map((c) => (
          <span key={c} className={`absolute h-4 w-4 border-accent ${c}`} />
        ))}
        <span className="h-10 w-10 rounded-full border-2 border-line" />
      </span>
      <Card>
        <Row chip />
      </Card>
    </>
  );
}

// ── Recovery ──────────────────────────────────────────────

export function CheckInPreview() {
  return (
    <Card>
      {["Mood", "Stress", "Energy"].map((s, r) => (
        <span key={s} className="flex flex-col gap-1.5">
          <Eyebrow>{s}</Eyebrow>
          <span className="grid grid-cols-5 gap-1.5">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className={`h-6 rounded-md ${i === 3 - (r % 2) ? "bg-accent" : "border border-line"}`} />
            ))}
          </span>
        </span>
      ))}
    </Card>
  );
}

export function SessionsPreview() {
  return (
    <>
      <span className="grid grid-cols-2 gap-2">
        {[0, 1].map((i) => (
          <Card key={i}>
            <span className="h-5 w-5 rounded-md border border-accent" />
            <Bar w="60%" />
          </Card>
        ))}
      </span>
      <span className="flex aspect-[2/1] items-center justify-center rounded-lg border border-line">
        <span className="flex aspect-square h-3/4 flex-col items-center justify-center gap-1.5 rounded-md border-2 border-line">
          <Bar w="20%" thick />
          <span className="label text-[0.5rem]! text-accent!">In · 4</span>
        </span>
      </span>
    </>
  );
}

export function SleepPreview() {
  return (
    <Card>
      <Eyebrow>Last night</Eyebrow>
      <Bar w="40%" thick />
      <span className="flex h-2 gap-0.5">
        <span className="w-[45%] rounded-l-full bg-accent" />
        <span className="w-[6%] bg-raised" />
        <span className="flex-1 rounded-r-full bg-accent" />
      </span>
      <Columns heights={[70, 85, 60, 90, 75, 80, 88]} />
    </Card>
  );
}

export function LabsPreview() {
  return (
    <Card>
      {[40, 72, 20].map((dot, i) => (
        <span key={dot} className="flex flex-col gap-1.5 border-t border-line pt-2 first:border-t-0 first:pt-0">
          <span className="flex items-center justify-between gap-2">
            <Bar w="35%" />
            {i === 1 && <span className="h-4 w-9 rounded bg-accent-soft" />}
            <Bar w="18%" />
          </span>
          <span className="relative block h-1.5 rounded-full bg-raised">
            <span className="absolute inset-y-0 left-1/4 right-1/3 rounded-full bg-line" />
            <span className={`absolute -top-0.5 h-2.5 w-2.5 rounded-full ${i === 1 ? "bg-accent" : "bg-muted"}`} style={{ left: `${dot}%` }} />
          </span>
        </span>
      ))}
    </Card>
  );
}

export function ConnectionsPreview() {
  return (
    <Card>
      <svg viewBox="0 0 200 70" className="h-16 w-full" preserveAspectRatio="none">
        <polyline points="0,50 30,40 60,46 90,28 120,34 150,20 200,26" className="fill-none stroke-accent" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        <polyline points="0,58 30,52 60,56 90,40 120,46 150,34 200,38" className="fill-none stroke-muted" strokeWidth="2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="flex flex-col gap-1.5 border-t border-line pt-2.5">
        <Bar w="85%" />
        <Bar w="60%" />
      </span>
    </Card>
  );
}

// ── Fitness ──────────────────────────────────────────────

export function WearablesPreview() {
  return (
    <Card>
      <span className="flex items-center justify-between">
        <Eyebrow>Heart rate</Eyebrow>
        <Bar w="15%" accent />
      </span>
      <svg viewBox="0 0 200 50" className="h-12 w-full" preserveAspectRatio="none">
        <polyline points="0,38 20,36 35,20 50,24 70,12 90,18 110,10 130,22 150,16 170,28 200,30" className="fill-none stroke-accent" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="grid grid-cols-3 gap-2 border-t border-line pt-2.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className="flex flex-col gap-1.5">
            <Bar w="60%" thick />
            <Bar w="40%" />
          </span>
        ))}
      </span>
    </Card>
  );
}

export function CoachPreview() {
  return (
    <Card>
      <span className="flex items-center gap-2.5">
        <span className="h-8 w-8 rounded-full bg-raised" />
        <span className="flex flex-1 flex-col gap-1.5">
          <Bar w="45%" />
          <Bar w="30%" />
        </span>
      </span>
      <Row w="60%" chip />
      <Row w="50%" />
      <span className="flex w-4/5 flex-col gap-1.5 rounded-lg border border-line p-2.5">
        <Bar w="90%" />
        <Bar w="55%" />
      </span>
    </Card>
  );
}

export function FormFeedbackPreview() {
  return (
    <>
      <span className="relative flex aspect-video items-center justify-center rounded-lg border border-line bg-raised/40">
        <svg viewBox="0 0 60 80" className="h-3/4">
          <circle cx="30" cy="10" r="6" className="fill-none stroke-muted" strokeWidth="2" />
          <polyline points="30,16 30,44 18,62 18,78" className="fill-none stroke-muted" strokeWidth="2" />
          <polyline points="30,44 42,62 42,78" className="fill-none stroke-muted" strokeWidth="2" />
          <polyline points="10,26 30,24 50,26" className="fill-none stroke-accent" strokeWidth="2.5" />
        </svg>
      </span>
      <Card>
        <Row w="50%" chip value={false} />
        <Row w="65%" value={false} />
      </Card>
    </>
  );
}

// ── Dashboard and app-wide ──────────────────────────────────────────────

export function DashboardPreview() {
  return (
    <>
      <span className="grid grid-cols-2 gap-2">
        {[66, 40, 80, 55].map((f, i) => (
          <Card key={i}>
            <Bar w="50%" />
            <Bar w="70%" thick />
            <Meter fill={f} />
          </Card>
        ))}
      </span>
      <Card>
        <Row chip />
        <Row w="45%" />
      </Card>
    </>
  );
}

export function CalendarPreview() {
  return (
    <Card>
      <span className="grid grid-cols-7 gap-1">
        {Array.from({ length: 21 }, (_, i) => (
          <span key={i} className={`flex aspect-square flex-col justify-end gap-0.5 rounded-sm p-0.5 ${i === 9 ? "border border-accent" : "border border-line"}`}>
            {i % 3 !== 2 && <span className="h-1 rounded-full bg-accent" />}
            {i % 2 === 0 && <span className="h-1 rounded-full bg-raised" />}
          </span>
        ))}
      </span>
    </Card>
  );
}

export function MobilePreview() {
  return (
    <span className="mx-auto flex w-32 flex-col gap-2 rounded-[1.25rem] border-2 border-line p-2.5">
      <span className="mx-auto h-1 w-8 rounded-full bg-raised" />
      <Bar w="50%" thick />
      <span className="grid grid-cols-2 gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="flex h-10 flex-col justify-end gap-1 rounded-md border border-line p-1.5">
            <Meter fill={30 + i * 15} />
          </span>
        ))}
      </span>
      <Bar w="80%" />
      <Bar w="60%" />
      <span className="mt-1 flex justify-between border-t border-line pt-1.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-2.5 w-2.5 rounded-sm ${i === 0 ? "bg-accent" : "bg-raised"}`} />
        ))}
      </span>
    </span>
  );
}

export function ApiPreview() {
  return (
    <Card>
      <span className="flex flex-col gap-1.5 rounded-md bg-raised/60 p-2.5 font-mono text-[0.625rem] text-muted">
        <span>
          <span className="text-accent">GET</span> /api/v1/workouts
        </span>
        <span>
          <span className="text-accent">POST</span> /webhooks
        </span>
      </span>
      <Row w="40%" value={false} chip />
    </Card>
  );
}

export function ExportPreview() {
  return (
    <Card>
      <Row w="35%" value={false} />
      <Row w="45%" value={false} />
      <Button w="45%" />
    </Card>
  );
}

// ── Profile ──────────────────────────────────────────────

export function MedicationPreview() {
  return (
    <Card>
      {[0, 1, 2].map((i) => (
        <span key={i} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
          <span className={`h-4 w-4 rounded-full ${i < 2 ? "bg-accent" : "border border-line"}`} />
          <span className="flex flex-1 flex-col gap-1.5">
            <Bar w={i === 1 ? "40%" : "55%"} />
            <Bar w="30%" />
          </span>
          <Bar w="14%" />
        </span>
      ))}
    </Card>
  );
}
