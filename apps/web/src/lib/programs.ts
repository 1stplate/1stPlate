/**
 * Training programs: weeks of sessions, dated from the Monday of week 1.
 * Holds the built-in starters, which are worked out to fit an event date.
 * Pure, so tests can load it.
 */
export type Phase = { name: string; weeks: number };

/** A block before its exercise is looked up: `sourceId` is the library's id. */
export type StarterBlock = {
  sourceId: string;
  sets?: number;
  reps?: number;
  percent?: number;
  distanceM?: number;
  notes?: string;
};
export type StarterSession = { week: number; weekday: number; name: string; notes: string | null; blocks: StarterBlock[] };

export const MAX_WEEKS = 52;

export const STARTERS = [
  { id: "5k", name: "5K", note: "3 runs a week, starting at 3 km (2 miles)", kind: "run", minWeeks: 6, maxWeeks: 12, usualWeeks: 8 },
  { id: "half-marathon", name: "Half marathon", note: "4 runs a week. Start once you can run 8 km (5 miles)", kind: "run", minWeeks: 8, maxWeeks: 16, usualWeeks: 12 },
  { id: "marathon", name: "Marathon", note: "4 runs a week. Start once you can run 13 km (8 miles)", kind: "run", minWeeks: 12, maxWeeks: 24, usualWeeks: 18 },
  { id: "strength-meet", name: "Strength meet", note: "Squat, bench press and deadlift, 4 days a week", kind: "lift", minWeeks: 8, maxWeeks: 16, usualWeeks: 12 },
] as const;
export type StarterId = (typeof STARTERS)[number]["id"];
export const STARTER_IDS = STARTERS.map((s) => s.id) as [StarterId, ...StarterId[]];

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const plus = (day: string, n: number) => new Date(at(day) + n * DAY).toISOString().slice(0, 10);
const weekdayOf = (day: string) => (new Date(at(day)).getUTCDay() + 6) % 7;

export const mondayOf = (day: string) => plus(day, -weekdayOf(day));
export const sessionDay = (startDay: string, s: { week: number; weekday: number }) => plus(startDay, s.week * 7 + s.weekday);
export const daysUntil = (today: string, day: string) => Math.round((at(day) - at(today)) / DAY);

/** The first Monday from `today` on. */
export const nextMonday = (today: string) => (weekdayOf(today) === 0 ? today : plus(mondayOf(today), 7));

/**
 * When a starter should run so its last week holds the event. Starts later
 * when there is more time than it needs; null when there is too little.
 */
export function fitToEvent(id: StarterId, today: string, eventDay: string) {
  const s = STARTERS.find((x) => x.id === id)!;
  const last = mondayOf(eventDay);
  const available = Math.round((at(last) - at(nextMonday(today))) / (7 * DAY)) + 1;
  if (available < s.minWeeks) return null;
  const weeks = Math.min(available, s.maxWeeks);
  return { weeks, startDay: plus(last, -7 * (weeks - 1)) };
}

/** The Monday that puts the event in the program's last week. */
export const startForEvent = (weeks: number, eventDay: string) => plus(mondayOf(eventDay), -7 * (weeks - 1));

/** Which week `today` is in, from 0; negative before the start, `weeks` or more after the end. */
export const weekOn = (startDay: string, today: string) => Math.floor((at(today) - at(startDay)) / (7 * DAY));

/** The phase a week is in. */
export function phaseOf(phases: Phase[], week: number) {
  let end = 0;
  for (const p of phases) {
    end += p.weeks;
    if (week < end) return p;
  }
  return null;
}

/** Split `weeks` by share, the last phase taking what is left. Every phase gets a week or more. */
function split(weeks: number, shares: [name: string, share: number][]): Phase[] {
  let left = weeks;
  return shares.map(([name, share], i) => {
    const after = shares.length - 1 - i;
    const n = after === 0 ? left : Math.max(1, Math.min(left - after, Math.round(weeks * share)));
    left -= n;
    return { name, weeks: n };
  });
}

type RunSpec = { race: string; raceM: number; from: number; to: number; taper: number; runs: 3 | 4; easy: [number, number]; mid: [number, number]; quality: [number, number] };

/** Long runs and limits on the others, in km. */
const RUNS: Record<"5k" | "half-marathon" | "marathon", RunSpec> = {
  "5k": { race: "5K", raceM: 5000, from: 3, to: 7, taper: 1, runs: 3, easy: [2, 4], mid: [2.5, 5], quality: [2.5, 5] },
  "half-marathon": { race: "Half marathon", raceM: 21_097.5, from: 8, to: 18, taper: 2, runs: 4, easy: [4, 7], mid: [5, 11], quality: [5, 10] },
  marathon: { race: "Marathon", raceM: 42_195, from: 13, to: 32, taper: 3, runs: 4, easy: [5, 9], mid: [7, 16], quality: [6, 13] },
};

/** Share of the longest run in each taper week, race week last. */
const TAPER: Record<number, number[]> = { 1: [0.4], 2: [0.6, 0.35], 3: [0.7, 0.45, 0.25] };

const KM_PER_MI = 1.609344;
const clamp = (n: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, n));

/** Metres, rounded to half a kilometre or half a mile. */
function metres(km: number, imperial: boolean) {
  const unit = imperial ? KM_PER_MI : 1;
  return Math.round(Math.max(1, Math.round((km / unit) * 2) / 2) * unit * 1000);
}

function runProgram(spec: RunSpec, weeks: number, raceWeekday: number, imperial: boolean) {
  const building = weeks - spec.taper;
  const phases = [...split(building, [["Base", 0.45], ["Build", 0.35], ["Peak", 0.2]]), { name: "Taper", weeks: spec.taper }];
  // Long runs sit on the race's day when that's a weekend, else Sunday.
  const long = raceWeekday >= 5 ? raceWeekday : 6;
  const sessions: StarterSession[] = [];
  const run = (week: number, weekday: number, name: string, km: number, notes: string | null) =>
    sessions.push({ week, weekday, name, notes, blocks: [{ sourceId: "outdoor-run", distanceM: metres(km, imperial) }] });

  for (let w = 0; w < weeks; w++) {
    const last = w === weeks - 1;
    const phase = phaseOf(phases, w)!.name;
    const peak = building === 1 ? spec.to : spec.from + ((spec.to - spec.from) * w) / (building - 1);
    // Every fourth week is easier, but not the longest one.
    const easier = phase !== "Taper" && w % 4 === 3 && w !== building - 1;
    const km = phase === "Taper" ? spec.to * TAPER[spec.taper]![w - building]! : easier ? peak * 0.75 : peak;

    const quality = {
      Base: { name: "Easy run and strides", notes: "Run easy. Finish with 6 quick 20 second bursts, walking between." },
      Build: { name: "Tempo run", notes: `Warm up for 10 minutes. Then ${Math.min(5, 3 + Math.floor(w / 4))} × 5 minutes comfortably hard, 2 minutes easy between.` },
      Peak:
        spec.race === "5K"
          ? { name: "Intervals", notes: "Warm up for 10 minutes. Then 6 × 400 m hard, 90 seconds easy between." }
          : { name: "Race pace run", notes: "Run the middle half at your race pace." },
      Taper: { name: "Short run at race pace", notes: "Run easy, with 3 × 3 minutes at your race pace." },
    }[phase]!;
    const week: [weekday: number, name: string, km: number, notes: string | null][] = [
      [long - 5, quality.name, clamp(km * 0.5, spec.quality), quality.notes],
      [long - 3, "Easy run", clamp(km * 0.55, spec.mid), "You should be able to talk."],
      ...(spec.runs === 4 ? [[long - 1, "Easy run", clamp(km * 0.35, spec.easy), "Short and easy."] as [number, string, number, string]] : []),
      [long, "Long run", km, easier ? "An easier week. Keep it slow." : "Slower than race pace."],
    ];
    for (const [weekday, name, distance, notes] of week) {
      // The day before the race is for rest, and nothing comes after it.
      if (last && weekday >= raceWeekday - 1) continue;
      run(w, weekday, name, last ? Math.min(distance, spec.easy[0]) : distance, last ? "Short and easy. Save your legs." : notes);
    }
    if (last)
      sessions.push({ week: w, weekday: raceWeekday, name: `${spec.race} race day`, notes: "Start slower than you want to.", blocks: [{ sourceId: "outdoor-run", distanceM: spec.raceM }] });
  }
  return { phases, sessions };
}

const SQUAT = "Barbell_Squat";
const BENCH = "Barbell_Bench_Press_-_Medium_Grip";
const DEADLIFT = "Barbell_Deadlift";

function meetProgram(weeks: number, meetWeekday: number) {
  const phases = [...split(weeks - 1, [["Volume", 0.5], ["Strength", 0.3], ["Peak", 0.2]]), { name: "Meet week", weeks: 1 }];
  /** Sets and reps in each phase, and the share of max from its first week to its last. */
  const loads: Record<string, { sets: number; reps: number; from: number; to: number }> = {
    Volume: { sets: 5, reps: 5, from: 0.68, to: 0.77 },
    Strength: { sets: 4, reps: 3, from: 0.8, to: 0.86 },
    Peak: { sets: 3, reps: 1, from: 0.88, to: 0.93 },
  };
  const sessions: StarterSession[] = [];
  let start = 0;
  for (const phase of phases) {
    for (let i = 0; i < phase.weeks; i++) {
      const week = start + i;
      const load = loads[phase.name];
      if (!load) {
        const light = (sourceId: string) => ({ sourceId, sets: 3, reps: 2, percent: 0.7 });
        if (meetWeekday > 1) sessions.push({ week, weekday: 0, name: "Light squat and bench", notes: "Fast, easy sets. Nothing heavy.", blocks: [light(SQUAT), light(BENCH)] });
        if (meetWeekday > 3) sessions.push({ week, weekday: 2, name: "Light bench", notes: "The last lift before the meet.", blocks: [light(BENCH)] });
        sessions.push({
          week,
          weekday: meetWeekday,
          name: "Meet day",
          notes: "Open near 90%, a weight you could lift three times.",
          blocks: [SQUAT, BENCH, DEADLIFT].map((sourceId) => ({ sourceId, sets: 3, reps: 1 })),
        });
        continue;
      }
      const easier = week % 4 === 3 && phase.name !== "Peak";
      const base = phase.weeks === 1 ? load.to : load.from + ((load.to - load.from) * i) / (phase.weeks - 1);
      const percent = Number((easier ? base - 0.1 : base).toFixed(2));
      const main = (sourceId: string, less = 0): StarterBlock => ({ sourceId, sets: easier ? 3 : load.sets, reps: load.reps, percent: Number((percent - less).toFixed(2)) });
      const extra = (sourceId: string, reps: number): StarterBlock => ({ sourceId, sets: phase.name === "Peak" ? 2 : 3, reps });
      const notes = easier ? "An easier week. Leave feeling fresh." : null;
      sessions.push(
        { week, weekday: 0, name: "Squat day", notes, blocks: [main(SQUAT), extra("Leg_Press", 10)] },
        { week, weekday: 2, name: "Bench day", notes, blocks: [main(BENCH), extra("Bent_Over_Barbell_Row", 8), extra("Close-Grip_Barbell_Bench_Press", 8)] },
        { week, weekday: 4, name: "Deadlift day", notes, blocks: [main(DEADLIFT), extra("Romanian_Deadlift", 8), extra("Wide-Grip_Lat_Pulldown", 10)] },
        { week, weekday: 5, name: "Light bench day", notes, blocks: [main(BENCH, 0.08), extra("Standing_Military_Press", 8), extra("Bent_Over_Barbell_Row", 10)] },
      );
    }
    start += phase.weeks;
  }
  return { phases, sessions };
}

/** A starter's phases and sessions over `weeks`, with the event on `eventWeekday` of the last week. */
export function buildStarter(id: StarterId, o: { weeks: number; eventWeekday: number; imperial?: boolean }) {
  const built = id === "strength-meet" ? meetProgram(o.weeks, o.eventWeekday) : runProgram(RUNS[id], o.weeks, o.eventWeekday, o.imperial ?? false);
  return { ...built, sessions: built.sessions.sort((a, b) => a.week - b.week || a.weekday - b.weekday) };
}

/** "Today", "Tomorrow", "12 days to go", "10 weeks to go", "3 days ago". */
export function countdown(today: string, day: string) {
  const n = daysUntil(today, day);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n < 0) return n === -1 ? "Yesterday" : `${-n} days ago`;
  return n < 21 ? `${n} days to go` : `${Math.floor(n / 7)} weeks to go`;
}
