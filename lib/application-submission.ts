import "server-only";

import { isIP } from "node:net";
import { APPLICATION_FIELDS, applicationUrl } from "./application-context.ts";
import { applicationUtm } from "./job-paths.ts";
import type { ApplicationClientContext, ApplicationUtm } from "./kit";

const MAX_FORM_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export type ApplicantIpSource = { vercel: boolean; header?: string };

export function applicationSubmission(
  data: FormData,
  request: Headers,
  { now = new Date(), ...source }: ApplicantIpSource & { now?: Date }
): { client: ApplicationClientContext; utm?: ApplicationUtm } {
  const country = source.vercel ? request.get("x-vercel-ip-country")?.trim() : undefined;
  const geoCountry = country && /^[A-Z]{2}$/.test(country) && country !== "XX" ? country : undefined;
  const geoTimeZone = source.vercel ? timeZone(request.get("x-vercel-ip-timezone")) : undefined;
  const elapsed = Number(formString(data, APPLICATION_FIELDS.formElapsedMs) || NaN);
  const turnstileToken = formString(data, "turnstile_token")?.trim();
  const utm = applicationUtm(data);

  return {
    client: {
      ip: applicantIp(request, source),
      user_agent: request.get("user-agent")?.slice(0, 512) || undefined,
      accept_language: request.get("accept-language")?.slice(0, 128) || undefined,
      referrer: applicationUrl(formString(data, APPLICATION_FIELDS.referrer)),
      landing_url: applicationUrl(formString(data, APPLICATION_FIELDS.landingUrl)),
      form_started_at: Number.isInteger(elapsed) && elapsed >= 0 && elapsed <= MAX_FORM_DURATION_MS
        ? new Date(now.getTime() - elapsed).toISOString()
        : undefined,
      submitted_at: now.toISOString(),
      timezone: timeZone(formString(data, APPLICATION_FIELDS.timezone)),
      geo: geoCountry || geoTimeZone ? { country: geoCountry, timezone: geoTimeZone } : undefined,
      portal_checks: {
        turnstile: turnstileToken ? undefined : "skipped",
        honeypot: "clean",
      },
    },
    utm: Object.keys(utm).length ? utm : undefined,
  };
}

/** Only a platform or the operator's own ingress sets these headers; anyone can send x-forwarded-for. */
export function applicantIp(request: Headers, { vercel, header }: ApplicantIpSource): string | undefined {
  const name = header?.trim().toLowerCase();
  if (name) {
    const value = request.get(name);
    return address(name === "x-forwarded-for" ? value?.split(",").at(-1) : value);
  }
  if (vercel) {
    return address(request.get("x-vercel-forwarded-for")) ?? address(request.get("x-forwarded-for")?.split(",")[0]);
  }
}

/** IPv6 clients usually hold a whole /64, so they are limited as one. */
export function throttleKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (isIP(ip) === 4 || mapped) return mapped ?? ip;

  const hex = ip.toLowerCase().replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) =>
    `${((+a << 8) | +b).toString(16)}:${((+c << 8) | +d).toString(16)}`
  );
  const [head, tail] = hex.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** Kit rejects the whole application for one bad optional field, so the retry drops what it names. */
export function withoutRejectedContext<T extends { client?: object }>(
  input: T,
  fields: Record<string, string[]> | undefined
): T {
  const { client, ...rest } = input;
  const paths = Object.keys(fields ?? {}).map((path) => path.split("."));
  if (!client || !paths.length || paths.some(([root, scope, key]) => root !== "application" || scope !== "client" || !key)) {
    return rest as T;
  }

  const next: Record<string, unknown> = { ...(client as Record<string, unknown>) };
  for (const [, , key, nested] of paths) {
    const group = next[key];
    if (nested && group && typeof group === "object") {
      const kept: Record<string, unknown> = { ...group };
      delete kept[nested];
      next[key] = Object.values(kept).some((value) => value !== undefined) ? kept : undefined;
    } else {
      next[key] = undefined;
    }
  }
  return { ...rest, client: next } as T;
}

function address(value: string | null | undefined): string | undefined {
  const candidate = value?.trim();
  if (!candidate || candidate.length > 45 || !/^[0-9a-f:.]+$/i.test(candidate)) return;
  return isIP(candidate) ? candidate : undefined;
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
