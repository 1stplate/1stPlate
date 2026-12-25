import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeRows, pick } from "../src/lib/merge.ts";

type Item = { id: string; v?: number };
const rows = (text: string): Item[] => text.split(" ").filter(Boolean).map((t) => ({ id: t[0], v: Number(t.slice(1)) || 0 }));
const merge = (base: string, mine: string, theirs: string) =>
  mergeRows(rows(base), rows(mine), rows(theirs), pick).map((r) => `${r.id}${r.v || ""}`).join(" ");

test("rows added on either side stay", () => {
  assert.equal(merge("a", "a b", "a c"), "a c b");
});

test("rows deleted on either side go", () => {
  assert.equal(merge("a b c", "a c", "a b"), "a");
});

test("a changed row beats an unchanged one, and mine wins when both changed", () => {
  assert.equal(merge("a1 b1 c1", "a2 b1 c2", "a1 b3 c3"), "a2 b3 c2");
});

test("a new order is kept, whoever made it", () => {
  assert.equal(merge("a b c", "c a b", "a b c"), "c a b");
  assert.equal(merge("a b c", "a b c", "b a c"), "b a c");
});
