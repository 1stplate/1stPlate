import assert from "node:assert/strict";
import { test } from "node:test";
import { tidyServingName } from "./serving-name.ts";

test("tidies float noise in serving names", () => {
  assert.equal(tidyServingName("236.58799999999997g"), "236.6 g");
  assert.equal(tidyServingName("150.24969482421875 g"), "150.2 g");
  assert.equal(tidyServingName("112.99999999999999g"), "113 g");
  assert.equal(tidyServingName("150.0g"), "150 g");
  assert.equal(tidyServingName("15.0ml"), "15 ml");
  assert.equal(tidyServingName("0.25 g"), "0.3 g");
  assert.equal(tidyServingName("1 serving (3.4g / 1/5 pack)"), "1 serving (3.4 g / 1/5 pack)");
  assert.equal(tidyServingName("1 bottle (6.7500000001 fl oz)"), "1 bottle (6.75 fl oz)");
});

test("leaves tidy names alone", () => {
  for (const name of ["0.125 cup", "0.333 cup", "1 cup, mashed", "28.3 g", "1 bar (1.84 oz)", "2 eggs", "1 tbsp"]) {
    assert.equal(tidyServingName(name), name);
  }
});
