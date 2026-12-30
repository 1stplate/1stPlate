import assert from "node:assert/strict";
import { test } from "node:test";
import { sourceLink } from "../src/lib/recipe-source.ts";

test("recipe source: only a web address becomes a link", () => {
  assert.deepEqual(sourceLink(" https://www.example.com/oats?x=1 "), { href: "https://www.example.com/oats?x=1", site: "example.com" });
  assert.deepEqual(sourceLink("www.example.com"), { href: "https://www.example.com/", site: "example.com" });
  for (const text of ["Grandma", "Salt, Fat, Acid, Heat, p. 40", "javascript:alert(1)", "https://", "https://a b"]) assert.equal(sourceLink(text), null, text);
});
