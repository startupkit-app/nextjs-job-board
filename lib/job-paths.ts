import type { ApplicationUtm } from "./kit";

/** SDK job.id is Kit's public token, never the internal database ID or title. */
export function jobPath(token: string): string {
  return `/jobs/${encodeURIComponent(token)}`;
}

export function jobApplyPath(token: string): string {
  return `${jobPath(token)}/apply`;
}

const CAMPAIGN_FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

export function applicationUtm(source: Pick<URLSearchParams, "get"> | Pick<FormData, "get">): ApplicationUtm {
  const utm: ApplicationUtm = {};
  for (const key of CAMPAIGN_FIELDS) {
    const value = source.get(key);
    // Code points, not UTF-16 units: a split surrogate pair is invalid JSON to Kit's parser.
    if (typeof value === "string" && value.trim()) utm[key] = Array.from(value.trim()).slice(0, 255).join("");
  }
  return utm;
}

/** Carry campaign attribution to the application without forwarding routing controls. */
export function withJobAttribution(path: string, source: URLSearchParams): string {
  const params = new URLSearchParams();
  for (const key of [...CAMPAIGN_FIELDS, "locale"]) {
    const value = source.get(key);
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
