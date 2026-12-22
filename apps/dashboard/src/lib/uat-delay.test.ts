import { test } from "node:test";
import assert from "node:assert/strict";
import { uatDelayMs } from "./uat-delay.ts";

test("the UAT delay never applies in production, needs a positive number and is capped at five seconds", () => {
  assert.equal(uatDelayMs({ NODE_ENV: "production", UAT_DELAY_MS: "800" }), 0);
  assert.equal(uatDelayMs({ NODE_ENV: "development" }), 0);
  assert.equal(uatDelayMs({ NODE_ENV: "development", UAT_DELAY_MS: "abc" }), 0);
  assert.equal(uatDelayMs({ NODE_ENV: "development", UAT_DELAY_MS: "-5" }), 0);
  assert.equal(uatDelayMs({ NODE_ENV: "development", UAT_DELAY_MS: "800" }), 800);
  assert.equal(uatDelayMs({ NODE_ENV: "development", UAT_DELAY_MS: "999999" }), 5000);
});
