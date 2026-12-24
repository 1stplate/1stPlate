import assert from "node:assert/strict";
import { test } from "node:test";
import { buildStarter, countdown, fitToEvent, nextMonday, phaseOf, sessionDay, STARTERS, startForEvent, weekOn } from "../src/lib/programs.ts";

const km = (s: { blocks: { distanceM?: number }[] }) => s.blocks[0]!.distanceM! / 1000;

test("every starter is sound at every length and event day", () => {
  for (const s of STARTERS)
    for (let weeks = s.minWeeks; weeks <= s.maxWeeks; weeks++)
      for (let eventWeekday = 0; eventWeekday < 7; eventWeekday++) {
        const p = buildStarter(s.id, { weeks, eventWeekday });
        const label = `${s.id} ${weeks} weeks, day ${eventWeekday}`;
        assert.equal(p.phases.reduce((n, x) => n + x.weeks, 0), weeks, label);
        assert.ok(p.phases.every((x) => x.weeks > 0), label);
        assert.ok(p.sessions.every((x) => x.week >= 0 && x.week < weeks && x.weekday >= 0 && x.weekday < 7 && Number.isInteger(x.weekday)), label);
        // The event is the last thing, with the day before it free.
        const last = p.sessions.at(-1)!;
        assert.deepEqual([last.week, last.weekday], [weeks - 1, eventWeekday], label);
        assert.ok(!p.sessions.some((x) => x.week === weeks - 1 && x.weekday === eventWeekday - 1), label);
        // Never two sessions in a day.
        assert.equal(new Set(p.sessions.map((x) => `${x.week}:${x.weekday}`)).size, p.sessions.length, label);
        for (const b of p.sessions.flatMap((x) => x.blocks)) if (b.percent !== undefined) assert.ok(b.percent >= 0.5 && b.percent <= 0.95, label);
      }
});

test("long runs build to a peak, then taper", () => {
  const { sessions } = buildStarter("marathon", { weeks: 18, eventWeekday: 6 });
  const long = sessions.filter((s) => s.name === "Long run").map(km);
  assert.equal(long[0], 13);
  assert.equal(Math.max(...long), 32);
  assert.equal(long.indexOf(32), 14);
  assert.ok(long.at(-1)! < 16);
  // No jump of more than 3 km over the longest run so far.
  let best = long[0]!;
  for (const d of long) {
    assert.ok(d <= best + 3, `${best} to ${d}`);
    best = Math.max(best, d);
  }
  assert.equal(km(sessions.at(-1)!), 42.195);
});

test("runs round to half miles for people who use them", () => {
  const { sessions } = buildStarter("half-marathon", { weeks: 12, eventWeekday: 5, imperial: true });
  for (const s of sessions.slice(0, -1)) {
    const halves = (km(s) / 1.609344) * 2;
    assert.ok(Math.abs(halves - Math.round(halves)) < 0.01);
  }
});

test("a starter ends in the event's week", () => {
  // 2026-12-24 is a Thursday, so week 1 starts on the 28th.
  assert.equal(nextMonday("2026-12-24"), "2026-12-28");
  assert.equal(nextMonday("2026-12-28"), "2026-12-28");
  assert.deepEqual(fitToEvent("5k", "2026-12-24", "2027-02-20"), { weeks: 8, startDay: "2026-12-28" });
  // Plenty of time: starts later rather than running long.
  const far = fitToEvent("marathon", "2026-12-24", "2027-10-10")!;
  assert.equal(far.weeks, 24);
  assert.equal(sessionDay(far.startDay, { week: 23, weekday: 6 }), "2027-10-10");
  assert.equal(fitToEvent("marathon", "2026-12-24", "2027-02-20"), null);
  assert.equal(startForEvent(8, "2027-02-20"), "2026-12-28");
});

test("weeks, phases and countdown", () => {
  assert.equal(weekOn("2026-12-28", "2026-12-27"), -1);
  assert.equal(weekOn("2026-12-28", "2027-01-04"), 1);
  const phases = [{ name: "Base", weeks: 2 }, { name: "Build", weeks: 1 }];
  assert.equal(phaseOf(phases, 1)?.name, "Base");
  assert.equal(phaseOf(phases, 2)?.name, "Build");
  assert.equal(phaseOf(phases, 3), null);
  assert.equal(countdown("2026-12-24", "2026-12-25"), "Tomorrow");
  assert.equal(countdown("2026-12-24", "2027-01-03"), "10 days to go");
  assert.equal(countdown("2026-12-24", "2027-03-04"), "10 weeks to go");
});
