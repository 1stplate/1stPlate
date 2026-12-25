import assert from "node:assert/strict";
import { test } from "node:test";
import { dayKey, zonedInstant } from "../src/lib/schedule.ts";

test("a day starts on that day even when the clocks skip midnight", () => {
  // Cuba and Lebanon change their clocks at midnight, west and east of UTC.
  for (const [day, zone] of [["2026-03-08", "America/Havana"], ["2026-03-29", "Asia/Beirut"]]) {
    assert.equal(dayKey(zonedInstant(day, "00:00", zone), zone), day, zone);
  }
  assert.equal(zonedInstant("2026-07-01", "07:00", "America/New_York").toISOString(), "2026-07-01T11:00:00.000Z");
});
