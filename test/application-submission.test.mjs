import assert from "node:assert/strict";
import test from "node:test";
import { APPLICATION_FIELDS } from "../lib/application-context.ts";
import { applicationSubmission } from "../lib/application-submission.ts";

const now = new Date("2026-11-30T10:02:00.000Z");
const payload = (data, headers, options = {}) => applicationSubmission(data, new Headers(headers), {
  vercel: false, trustProxy: false, now, ...options,
});

test("submits bounded browser and Vercel context without URL credentials or query data", () => {
  const data = new FormData();
  data.set(APPLICATION_FIELDS.startedAt, "2026-11-30T10:00:00.000Z");
  data.set(APPLICATION_FIELDS.landingUrl, "https://careers.example/jobs/open?id=private#fragment");
  data.set(APPLICATION_FIELDS.referrer, "https://user:pass@board.example/jobs/123?secret=private");
  data.set(APPLICATION_FIELDS.timezone, "Europe/Warsaw");
  data.set("utm_source", " board ");
  data.set("utm_medium", "x".repeat(300));
  data.set("locale", "pl");
  data.set("gclid", "do-not-forward");
  data.set("turnstile_token", "example-turnstile-token");
  const { client, utm } = payload(data, {
    "x-forwarded-for": "198.51.100.2",
    "x-vercel-forwarded-for": "203.0.113.7",
    "x-vercel-ip-country": "PL",
    "x-vercel-ip-timezone": "Europe/Warsaw",
    "user-agent": "x".repeat(520),
    "accept-language": "pl,en;q=0.8",
  }, { vercel: true });

  assert.deepEqual(JSON.parse(JSON.stringify(client)), {
    ip: "203.0.113.7",
    user_agent: "x".repeat(512),
    accept_language: "pl,en;q=0.8",
    referrer: "https://board.example/jobs/123",
    landing_url: "https://careers.example/jobs/open",
    form_started_at: "2026-11-30T10:00:00.000Z",
    submitted_at: "2026-11-30T10:02:00.000Z",
    timezone: "Europe/Warsaw",
    geo: { country: "PL", timezone: "Europe/Warsaw" },
    portal_checks: { honeypot: "clean" },
  });
  assert.deepEqual(utm, { utm_source: "board", utm_medium: "x".repeat(255) });
});

test("only trusted ingress can supply IP and invalid optional values are omitted", () => {
  const data = new FormData();
  data.set(APPLICATION_FIELDS.timezone, "Bad/Zone");
  data.set(APPLICATION_FIELDS.startedAt, "2026-11-30T10:03:00.000Z");
  data.set(APPLICATION_FIELDS.landingUrl, "javascript:alert(1)");
  data.set("ip", "203.0.113.99");
  const headers = { "x-real-ip": "203.0.113.7", "x-vercel-ip-country": "PL" };
  const { client, utm } = payload(data, headers);
  assert.deepEqual(JSON.parse(JSON.stringify(client)), {
    submitted_at: "2026-11-30T10:02:00.000Z",
    portal_checks: { turnstile: "skipped", honeypot: "clean" },
  });
  assert.equal(utm, undefined);
  assert.equal(payload(data, headers, { trustProxy: true }).client.ip, "203.0.113.7");
  assert.equal(payload(data, { "x-forwarded-for": "invalid" }, { trustProxy: true }).client.ip, undefined);
});
