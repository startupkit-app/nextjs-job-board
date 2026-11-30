import "server-only";

import { isIP } from "node:net";
import { APPLICATION_FIELDS, applicationUrl } from "./application-context.ts";
import { clientIp } from "./client-ip.ts";
import { applicationUtm } from "./job-paths.ts";

export function applicationSubmission(
  data: FormData,
  request: Headers,
  { vercel, trustProxy, now = new Date() }: { vercel: boolean; trustProxy: boolean; now?: Date }
) {
  // Vercel's platform header takes precedence when a rewrite changes forwarded-for.
  const platformIp = vercel ? request.get("x-vercel-forwarded-for")?.trim() : undefined;
  const forwardedIp = vercel || trustProxy ? clientIp(request) : undefined;
  const address = platformIp && isIP(platformIp) ? platformIp : forwardedIp;
  const ip = address?.includes("%") ? undefined : address;
  const country = vercel ? request.get("x-vercel-ip-country")?.trim() : undefined;
  const geoCountry = country && /^[A-Z]{2}$/.test(country) && country !== "XX" ? country : undefined;
  const geoTimeZone = vercel ? timeZone(request.get("x-vercel-ip-timezone")) : undefined;
  const startedAt = formString(data, APPLICATION_FIELDS.startedAt);
  const started = startedAt && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(startedAt) ? Date.parse(startedAt) : NaN;
  const turnstileToken = formString(data, "turnstile_token")?.trim();
  const utm = applicationUtm(data);

  return {
    client: {
      ip,
      user_agent: request.get("user-agent")?.slice(0, 512),
      accept_language: request.get("accept-language")?.slice(0, 128),
      referrer: applicationUrl(formString(data, APPLICATION_FIELDS.referrer)),
      landing_url: applicationUrl(formString(data, APPLICATION_FIELDS.landingUrl)),
      form_started_at: Number.isFinite(started) && started <= now.getTime() ? new Date(started).toISOString() : undefined,
      submitted_at: now.toISOString(),
      timezone: timeZone(formString(data, APPLICATION_FIELDS.timezone)),
      geo: geoCountry || geoTimeZone ? { country: geoCountry, timezone: geoTimeZone } : undefined,
      portal_checks: {
        turnstile: turnstileToken ? undefined : "skipped" as const,
        honeypot: "clean" as const,
      },
    },
    utm: Object.keys(utm).length ? utm : undefined,
  };
}

function formString(data: FormData, name: string): string | undefined {
  const value = data.get(name);
  return typeof value === "string" ? value : undefined;
}

function timeZone(value: string | null | undefined): string | undefined {
  if (!value || value.length > 64 || !/^[A-Za-z][A-Za-z0-9_+\/-]*$/.test(value)) return;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return value;
  } catch {
    return;
  }
}
