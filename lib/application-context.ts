import { applicationUtm } from "./job-paths.ts";
import type { ApplicationUtm } from "./kit";

export const APPLICATION_FIELDS = {
  landingUrl: "__kit_landing_url",
  referrer: "__kit_referrer",
  formElapsedMs: "__kit_form_elapsed_ms",
  timezone: "__kit_timezone",
  website: "__kit_website",
} as const;

const URL_LIMIT = 2048;

/** Keep only a public URL's scheme, host and path, in a form Kit's RFC 3986 parser accepts. */
export function applicationUrl(value: string | null | undefined): string | undefined {
  if (!value || value.length > URL_LIMIT) return;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (!/^(?:[a-z0-9._~-]+|\[[0-9a-f:.]+\])$/i.test(url.hostname)) return;

  const path = url.pathname.replace(/%(?![0-9a-f]{2})|[^a-z0-9\-._~!$&'()*+,;=:@/%]/giu, encodeURIComponent);
  const result = `${url.origin}${path}`;
  return result.length <= URL_LIMIT ? result : undefined;
}

type ApplicationVisit = {
  landingUrl?: string;
  referrer?: string;
  utm: ApplicationUtm;
};

/** A later plain visit to the role keeps the campaign that first brought the applicant here. */
export function rememberApplicationVisit(job: string) {
  const current = currentVisit();
  try {
    if (!Object.keys(current.utm).length && storedVisit(job)) return;
    sessionStorage.setItem(visitKey(job), JSON.stringify(current));
  } catch {
    // Storage can be unavailable, but campaign values in the URL still work.
  }
}

export function addApplicationContext(data: FormData, job: string, openedAt: number | undefined) {
  const current = currentVisit();
  const remembered = storedVisit(job);
  data.set(APPLICATION_FIELDS.landingUrl, remembered?.landingUrl ?? current.landingUrl ?? "");
  data.set(APPLICATION_FIELDS.referrer, remembered?.referrer ?? current.referrer ?? "");
  if (openedAt !== undefined) {
    data.set(APPLICATION_FIELDS.formElapsedMs, String(Math.max(0, Math.round(performance.now() - openedAt))));
  }
  data.set(APPLICATION_FIELDS.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone);
  const utm = Object.keys(current.utm).length ? current.utm : remembered?.utm ?? {};
  for (const [key, value] of Object.entries(utm)) data.set(key, value);
}

function currentVisit(): ApplicationVisit {
  const utm = applicationUtm(new URLSearchParams(window.location.search));
  return {
    landingUrl: applicationUrl(window.location.href),
    referrer: applicationUrl(document.referrer),
    utm: Object.keys(utm).length ? utm : sameSiteReferrerUtm(),
  };
}

// A link followed before hydration has no campaign query, but the page it left still does.
function sameSiteReferrerUtm(): ApplicationUtm {
  try {
    const referrer = new URL(document.referrer);
    return referrer.origin === window.location.origin ? applicationUtm(referrer.searchParams) : {};
  } catch {
    return {};
  }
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
