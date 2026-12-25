import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createDb, schema } from "@1stplate/db";
import { eq } from "drizzle-orm";
import { origin, signUp } from "./client.ts";

/** These also change the database directly, so they need DATABASE_URL; the purge also needs PURGE_SECRET, as the server has it. */
const url = process.env.DATABASE_URL;
const secret = process.env.PURGE_SECRET;
const db = url ? createDb(url, { max: 1 }) : null;
after(() => db?.$client.end());

test("purge: an account with its own exercises and foods in use is deleted", async (t) => {
  if (!db || !secret) return t.skip("needs DATABASE_URL and PURGE_SECRET");
  const me = await signUp();
  const ok = async (method: string, path: string, body: unknown) => {
    const res = await me.call(method, path, body);
    assert.ok(res.status === 200 || res.status === 201, `${path}: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
  };
  const exercise = await ok("POST", "/exercises", { name: "My lift", trackingType: "weight_reps", category: "strength" });
  await ok("POST", "/templates", { name: "Mine", exercises: [{ exerciseId: exercise.id, sets: [{}] }] });
  const workout = await ok("POST", "/workouts", { name: "Mine" });
  await ok("PUT", `/workouts/${workout.id}`, { name: "Mine", exercises: [{ exerciseId: exercise.id, sets: [{ weightKg: 50, reps: 5 }] }] });
  await ok("POST", "/goals", { kind: "lift", exerciseId: exercise.id, recordKind: "weight", target: 100 });
  const food = await ok("POST", "/foods", { name: "My oats", energyKcal: 380, proteinKg: 0.013, carbsKg: 0.06, fatKg: 0.007 });
  await ok("POST", "/recipes", { name: "Porridge", servings: 1, ingredients: [{ foodId: food.id, massKg: 0.05 }] });

  await db.update(schema.user).set({ deletionRequestedAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(schema.user.email, me.email));
  const purge = await fetch(`${origin}/api/v1/cron/purge`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
  assert.equal(purge.status, 200, await purge.text());
  assert.equal((await db.select().from(schema.user).where(eq(schema.user.email, me.email))).length, 0);
});

test("export: says nothing about a quarantined photo", async (t) => {
  if (!db) return t.skip("needs DATABASE_URL");
  const me = await signUp();
  const userId = (await me.call("GET", "/me")).body.id;
  const photo = (status: "ready" | "quarantined") => ({
    userId, status, takenAt: new Date(), storageKey: crypto.randomUUID(), width: 1, height: 1, bytes: 1, statusReason: status === "ready" ? null : "secret-reason",
  });
  await db.insert(schema.progressPhoto).values([photo("ready"), photo("quarantined")]);
  const { status, body } = await me.call("GET", "/account/export");
  assert.equal(status, 200);
  assert.equal(body.progressPhotos.length, 1);
  assert.equal(body.progressPhotos[0].status, "ready");
  assert.doesNotMatch(JSON.stringify(body), /quarantined|secret-reason|storageKey/);
});
