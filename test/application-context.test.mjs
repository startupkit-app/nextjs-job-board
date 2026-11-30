import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { addApplicationContext, APPLICATION_FIELDS, rememberApplicationVisit } from "../lib/application-context.ts";

const stored = new Map();
globalThis.sessionStorage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, String(value)),
};

function browse(href, referrer = "") {
  const { search, origin } = new URL(href);
  globalThis.window = { location: { href, search, origin } };
  globalThis.document = { referrer };
}

function submitted(job, openedAt = performance.now()) {
  const data = new FormData();
  addApplicationContext(data, job, openedAt);
  return data;
}

beforeEach(() => stored.clear());

test("a plain revisit keeps the campaign and referrer that brought the applicant, a new campaign replaces them", () => {
  browse("https://careers.example/jobs/abc?utm_source=board&gclid=private", "https://board.example/listings/42?session=private");
  rememberApplicationVisit("abc");
  browse("https://careers.example/jobs/abc", "https://careers.example/");
  rememberApplicationVisit("abc");
  browse("https://careers.example/jobs/abc/apply");

  let data = submitted("abc", performance.now() - 1_500);
  assert.equal(data.get("utm_source"), "board");
  assert.equal(data.get("gclid"), null);
  assert.equal(data.get(APPLICATION_FIELDS.landingUrl), "https://careers.example/jobs/abc");
  assert.equal(data.get(APPLICATION_FIELDS.referrer), "https://board.example/listings/42");
  assert.ok(Number(data.get(APPLICATION_FIELDS.formElapsedMs)) >= 1_500);

  browse("https://careers.example/jobs/abc?utm_source=newsletter");
  rememberApplicationVisit("abc");
  browse("https://careers.example/jobs/abc/apply");
  data = submitted("abc");
  assert.equal(data.get("utm_source"), "newsletter");
  assert.equal(data.get(APPLICATION_FIELDS.referrer), "");
});

test("a link followed before hydration takes the campaign from the careers page it left, never another site", () => {
  browse("https://careers.example/jobs/abc/apply", "https://careers.example/jobs/abc?utm_source=board&utm_medium=feed");
  assert.equal(submitted("abc").get("utm_medium"), "feed");

  browse("https://careers.example/jobs/abc/apply", "https://board.example/jobs?utm_source=elsewhere");
  assert.equal(submitted("abc").get("utm_source"), null);
});
