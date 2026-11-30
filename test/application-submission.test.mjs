import assert from "node:assert/strict";
import test from "node:test";
import { APPLICATION_FIELDS, applicationUrl } from "../lib/application-context.ts";
import {
  applicantIp,
  applicationSubmission,
  throttleKey,
  withoutRejectedContext,
} from "../lib/application-submission.ts";

const now = new Date("2026-11-30T10:02:00.000Z");
const payload = (data, headers, options = {}) => applicationSubmission(data, new Headers(headers), {
  vercel: false, now, ...options,
});
const ip = (headers, source) => applicantIp(new Headers(headers), { vercel: false, ...source });
const plain = (value) => JSON.parse(JSON.stringify(value));

test("submits bounded browser and Vercel context without URL credentials or query data", () => {
  const data = new FormData();
  data.set(APPLICATION_FIELDS.formElapsedMs, "120000");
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

  assert.deepEqual(plain(client), {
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

test("without a trusted source, forwarding headers and form values never become the IP", () => {
  const data = new FormData();
  data.set(APPLICATION_FIELDS.timezone, "Bad/Zone");
  data.set(APPLICATION_FIELDS.formElapsedMs, "-5");
  data.set(APPLICATION_FIELDS.landingUrl, "javascript:alert(1)");
  data.set("ip", "203.0.113.99");
  const headers = { "x-forwarded-for": "203.0.113.8", "x-real-ip": "203.0.113.7", "x-vercel-ip-country": "PL" };

  assert.deepEqual(plain(payload(data, headers).client), {
    submitted_at: "2026-11-30T10:02:00.000Z",
    portal_checks: { turnstile: "skipped", honeypot: "clean" },
  });
  assert.equal(payload(data, headers).utm, undefined);
});

test("a configured ingress header names the IP, and x-forwarded-for trusts only the hop it appended", () => {
  const spoofed = { "x-forwarded-for": "192.0.2.1, 203.0.113.7", "x-real-ip": "198.51.100.2" };

  assert.equal(ip(spoofed, { header: "X-Real-IP" }), "198.51.100.2");
  assert.equal(ip(spoofed, { header: "x-forwarded-for" }), "203.0.113.7");
  assert.equal(ip({ "cf-connecting-ip": "2001:db8::7" }, { header: "cf-connecting-ip" }), "2001:db8::7");
  assert.equal(ip({ "x-real-ip": "192.0.2.1, 203.0.113.7" }, { header: "x-real-ip" }), undefined);
  assert.equal(ip({ "x-real-ip": "fe80::1%eth0" }, { header: "x-real-ip" }), undefined);
  assert.equal(ip({ "x-real-ip": "unknown" }, { header: "x-real-ip" }), undefined);
  assert.equal(ip({ "x-vercel-forwarded-for": "garbage", "x-forwarded-for": "203.0.113.7" }, { vercel: true }), "203.0.113.7");
});

test("URLs are reduced to what Kit's parser accepts, within its length limit", () => {
  assert.equal(applicationUrl("https://board.example/a|b[c]^d%zz`e?q=1"), "https://board.example/a%7Cb%5Bc%5D%5Ed%25zz%60e");
  assert.equal(applicationUrl("https://board.example/caf%C3%A9/(x)*'y'"), "https://board.example/caf%C3%A9/(x)*'y'");
  assert.equal(applicationUrl("http://[2001:db8::1]:8080/jobs"), "http://[2001:db8::1]:8080/jobs");
  assert.equal(applicationUrl("https://a{b}.example/"), undefined);
  assert.equal(applicationUrl(`https://board.example/${"é".repeat(1000)}`), undefined);
  assert.equal(applicationUrl("ftp://board.example/file"), undefined);
});

test("time zones keep the name the browser reported, and anything else is omitted", () => {
  const zone = (value) => {
    const data = new FormData();
    data.set(APPLICATION_FIELDS.timezone, value);
    return payload(data, {}).client.timezone;
  };

  assert.equal(zone("Europe/Kyiv"), "Europe/Kyiv");
  assert.equal(zone("+01:00"), undefined);
  assert.equal(zone("Etc/Unknown"), undefined);
});

test("form duration comes from the browser's own elapsed time, bounded to a week", () => {
  const startedAt = (value) => {
    const data = new FormData();
    data.set(APPLICATION_FIELDS.formElapsedMs, value);
    return payload(data, {}).client.form_started_at;
  };

  assert.equal(startedAt("0"), "2026-11-30T10:02:00.000Z");
  assert.equal(startedAt(String(8 * 24 * 60 * 60 * 1000)), undefined);
  assert.equal(startedAt("1.5"), undefined);
  assert.equal(startedAt(""), undefined);
});

test("campaign values are cut on code point boundaries", () => {
  const data = new FormData();
  data.set("utm_campaign", `${"x".repeat(254)}😀tail`);
  assert.equal(payload(data, {}).utm.utm_campaign, `${"x".repeat(254)}😀`);
});

test("IPv6 clients share one limit per /64", () => {
  assert.equal(throttleKey("2001:db8:1:2:a::1"), "2001:db8:1:2::/64");
  assert.equal(throttleKey("2001:0db8:0001:0002:ffff:ffff:ffff:ffff"), "2001:db8:1:2::/64");
  assert.equal(throttleKey("2001:db8::"), "2001:db8:0:0::/64");
  assert.equal(throttleKey("64:ff9b::192.0.2.1"), "64:ff9b:0:0::/64");
  assert.equal(throttleKey("::ffff:203.0.113.7"), "203.0.113.7");
  assert.equal(throttleKey("203.0.113.7"), "203.0.113.7");
});

test("a field Kit rejects is dropped from the resend, and an unnamed rejection drops all context", () => {
  const input = {
    email: "applicant@example.test",
    utm: { utm_source: "board" },
    client: { ip: "203.0.113.7", timezone: "Europe/Warsaw", geo: { country: "XK" } },
  };

  assert.deepEqual(plain(withoutRejectedContext(input, { "application.client.geo.country": ["must be an ISO country code"] })), {
    email: "applicant@example.test",
    utm: { utm_source: "board" },
    client: { ip: "203.0.113.7", timezone: "Europe/Warsaw" },
  });
  assert.deepEqual(plain(withoutRejectedContext(input, { "application.client.timezone": ["must be an IANA time zone"] })).client, {
    ip: "203.0.113.7",
    geo: { country: "XK" },
  });
  assert.deepEqual(withoutRejectedContext(input, { "application.client": ["has unsupported keys"] }), {
    email: "applicant@example.test",
    utm: { utm_source: "board" },
  });
  assert.equal(withoutRejectedContext(input, undefined).client, undefined);
});
