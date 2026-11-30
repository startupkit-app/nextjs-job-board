import { applicationUtm } from "./job-paths.ts";

export const APPLICATION_FIELDS = {
  landingUrl: "__kit_landing_url",
  referrer: "__kit_referrer",
  startedAt: "__kit_form_started_at",
  timezone: "__kit_timezone",
  website: "__kit_website",
} as const;

/** Keep only a public URL's scheme, host and path, with the API's length bound. */
export function applicationUrl(value: string | null | undefined): string | undefined {
  if (!value || value.length > 2048) return;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return;
    return `${url.origin}${url.pathname}`;
  } catch {
    return;
  }
}

type ApplicationVisit = {
  landingUrl?: string;
  referrer?: string;
  utm: ReturnType<typeof applicationUtm>;
};

export function rememberApplicationVisit(job: string) {
  try {
    sessionStorage.setItem(visitKey(job), JSON.stringify(currentVisit()));
  } catch {
    // Storage can be unavailable, but campaign values in the URL still work.
  }
}

export function addApplicationContext(data: FormData, job: string, startedAt: string) {
  const current = currentVisit();
  const remembered = storedVisit(job);
  data.set(APPLICATION_FIELDS.landingUrl, remembered?.landingUrl ?? current.landingUrl ?? "");
  data.set(APPLICATION_FIELDS.referrer, remembered?.referrer ?? current.referrer ?? "");
  data.set(APPLICATION_FIELDS.startedAt, startedAt);
  data.set(APPLICATION_FIELDS.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone);
  const utm = Object.keys(current.utm).length ? current.utm : remembered?.utm ?? {};
  for (const [key, value] of Object.entries(utm)) data.set(key, value);
}

function currentVisit(): ApplicationVisit {
  return {
    landingUrl: applicationUrl(window.location.href),
    referrer: applicationUrl(document.referrer),
    utm: applicationUtm(new URLSearchParams(window.location.search)),
  };
}

function visitKey(job: string) {
  return `kit:application-visit:${job}`;
}

function storedVisit(job: string): ApplicationVisit | undefined {
  try {
    const value = sessionStorage.getItem(visitKey(job));
    if (!value) return;

    const visit = JSON.parse(value);
    return {
      landingUrl: typeof visit.landingUrl === "string" ? applicationUrl(visit.landingUrl) : undefined,
      referrer: typeof visit.referrer === "string" ? applicationUrl(visit.referrer) : undefined,
      utm: applicationUtm({ get: (key: string) => visit.utm?.[key] }),
    };
  } catch {
    return;
  }
}
