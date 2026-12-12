# Changelog

Notable changes to this template, in the format of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
The template is a fork-and-deploy starter rather than a published package: it has never been
tagged or released to a registry, so entries are grouped by date instead of version number.

## [Unreleased]

### Security

- `createFileUpload` no longer presigns for any caller. It checks the file name, checksum, type
  and size against the upload slot, requires an open job with that file field (or an open
  talent pool), and allows each visitor 10 presigns an hour. Before, anyone could call it in a
  loop to spend the site's Kit upload budget and the per-IP limit every visitor shares.
  `FileUpload` now takes a `target` prop naming its slot. README "Upload safeguards" covers the
  throttle's per-instance limits and the proxy header it trusts
- Extra file fields on the apply form now refuse, in the browser, the types and sizes Kit would
  reject (PDF, DOC, DOCX, PNG, JPEG, GIF, WEBP; 25 MB)

### Added

- Optional video replies on the application confirmation screen. Candidates see the text
  question and any recruiter introduction, then can record or choose a clip, review, retake, share or skip.
  Browsers without recording support offer a file picker. Recordings stay on the device
  until the candidate chooses **Share video**. See
  [Video answers](APPLY.md#video-answers) for hosting requirements and the upload contract.
- Applications carry optional submission context (`application.client`) and the campaign that
  brought the applicant (`application.utm`), so Kit sees the applicant rather than the server. The
  applicant IP comes only from Vercel's headers or the header named by `KIT_CLIENT_IP_HEADER`.
  The apply form adds a honeypot and a per-instance attempt limit per address. Requires
  `@startupkit-app/jobs` 0.9.0 and a Kit server that accepts `application.client`. See `APPLY.md`
- Optional questions after apply. When the employer asks candidates a few details in Kit, the apply
  success screen shows them one card at a time (`app/jobs/[token]/apply/insight-deck.tsx`): every
  question type, save per card, Skip without a request, Stop here, Review and Change, and Kit's own
  error message under the question. `submitApplication` keeps the answer token in an httpOnly
  session cookie per application (`kit_insights_<application id>`) signed with the secret key
  (`lib/insight-cookie.ts`), and `answerInsight` in `actions.ts` saves each answer only when that
  signature verifies, with `PATCH /api/public/v1/insight_answers/:id` and the token in the JSON
  body. Page JavaScript, client state, action arguments and URLs never carry the token, and a
  planted cookie never reaches Kit. Without questions the success screen is unchanged
- `lib/insight-answers.ts`: per-type answer values (tags as an array, numbers as typed) and
  display text, with unit tests; unit tests for the cookie signature; a browser regression for the
  deck against the fixture API
- `lib/format.ts` `formatJobLocation`: the API's `location_display` label, falling back to
  `location` on a Kit server that predates the field
- JSON-LD `jobLocation.address` built from `city` / `region` / `country_code` when the API sends
  them, and `applicantLocationRequirements` (named `Country` entries, `EU` expanded to the 27
  member states) from `remote_regions` next to `jobLocationType: "TELECOMMUTE"`. Jobs without
  the new fields produce the same JSON-LD as before
- `test/jsonld.test.mjs` covering the address and applicant-location output

### Changed

- Requires `@startupkit-app/jobs` 0.10.0. Video uploads now go through the SDK's
  `createInsightVideoUpload`; the fallback in `lib/kit.ts` stays for forks still on 0.9
- The job-alert form runs Turnstile quietly: hidden unless Cloudflare needs the visitor, started
  on the first interaction with the form, and a quick submit waits for the token. `Turnstile`
  takes a `quiet` prop; the apply and talent-pool forms keep the visible widget
- `@startupkit-app/jobs` dependency raised to `^0.7.0` for `insights` on the apply result and
  `answerInsight`
- `npm test` runs under `--conditions=react-server`, so unit tests can import `server-only`
  modules
- The job card, job page and apply page show one place label (`location_display`) and no
  separate "Remote" pill or suffix. `location` is free text typed by the recruiter and often
  already says "Remote", so the old `location` + "Remote" pairing printed
  "Remote (Poland) · Remote". The location filter, facets and "Remote only" checkbox are
  unchanged
- `@startupkit-app/jobs` dependency raised to `^0.6.0` for `location_display`, the structured
  location fields and the `locale` parameter

- Native Playwright campaign-navigation regressions against a local fixture API, covering
  browsing/filter clearing, application and talent-pool success returns, and missing-job
  recovery in production builds at both `/` and `/careers`; GitHub Actions runs them on PRs/main

- `CAREERS_URLS.md`: fixed `/jobs/:public_token` contract for Kit external job-page redirects,
  including nested deployments, opt-in configuration and application behavior
- Shared encoded job routes and `JobLink` to retain campaign UTM parameters and locale
  between job listings, descriptions and application forms without disabling ISR

- Kit job analytics, reported from the visitor's browser by the `@startupkit-app/jobs` 0.5
  tracker: `job_board.viewed` and `job.viewed` page views, `application.started` on the first
  keystroke, or focus other than the first field's autofocus, in the apply form,
  `application.submitted` and `talent_pool.joined` on success. Kit → Hiring → Analytics (views,
  unique visitors, traffic sources, UTM campaigns, countries, devices, landing pages,
  view → apply funnel) fills in for this site as it does for the hosted portal
- `NEXT_PUBLIC_STARTUPKIT_PUBLISHABLE_KEY` (`pk_…`) turns analytics on; unset, the tracker is a
  no-op. `NEXT_PUBLIC_STARTUPKIT_BASE_URL` is the browser-side counterpart of
  `STARTUPKIT_BASE_URL` for custom Kit domains
- `lib/kit-tracker.ts` (one client-safe tracker instance) and `components/kit-analytics.tsx`
  (`<TrackJobBoardView />`, `<TrackJobView />`)
- `ANALYTICS.md`: integration brief for adding the same analytics to another codebase
- Hiring-process timeline support for optional paid-stage compensation, presented as explicit
  eligibility for a one-time payment with responsive, accessible light/dark styling
- Talent-pool signup page at `/talent-pool`, rendered from `GET /api/public/v1/talent_pool` and submitted to `POST /api/public/v1/talent_pool/entries`
- Consent checkbox that starts unchecked, labelled with the API's disclosure HTML (sanitized server-side at the fetch boundary)
- The visitor's IP is forwarded as `consent_ip_address` so the consent receipt records the person, not this server's egress address
- `lib/talent-pool.ts`: cached form fetcher mirroring `lib/jobs.ts` (ISR 300s, `talent-pool` cache tag)
- Links to the talent pool from the job list heading and from the empty state
- `TALENT_POOL.md`: integration brief for adapting the flow into another codebase

### Changed

- Resume uploader moved to `components/file-upload.tsx` and its presign action to `lib/upload-actions.ts`, shared by both forms
- Shared submission-failure copy and API field-error shaping extracted to `lib/kit-errors.ts`; the rate-limit message now says "submissions" rather than "applications"
- `@startupkit-app/jobs` dependency raised to `^0.5.0` for `createTracker` (previously `^0.4.0`
  for the talent-pool methods and typed stage-level compensation contract)
- Minimum Node.js version raised to 20.19.0 to match the SDK's supported runtime floor

### Fixed

- Switching tabs during a video answer now releases the camera and microphone immediately
  and pauses playback. Candidates can review the finished take when they return. Leaving
  during camera setup keeps their previous take. Only **Share video** uploads a reply.
- `application.started` fired on every direct load of an apply page, so the funnel's "started"
  equalled apply-page views. The `mounted` ref only skipped React's autofocus on client-side
  navigation; on a hard load the form streams in behind `loading.tsx` and the browser focuses
  its server-rendered `autofocus` field after hydration, when the guard is already off. Focus on the autofocused field no longer counts;
  typing into it still does
- A blank `NEXT_PUBLIC_STARTUPKIT_BASE_URL=` line (as `.env.example` shipped it) crashed every
  page importing the tracker: Next.js inlines `""`, and `createTracker` in SDK 0.5.0 throws on
  `new URL("…", "")`. `lib/kit-tracker.ts` now passes `|| undefined`, and `.env.example` ships
  the variable commented out

### Upgrade guide for video answers

1. Start with a fork that supports [optional questions](#upgrade-guide-optional-questions-after-apply-for-existing-forks)
   and a Kit server that supports video questions. Jobs with no video question need no changes.
2. Bring over `insight-video.tsx`, `insight-deck.tsx`, `apply-form.tsx` and `actions.ts` from
   `app/jobs/[token]/apply/`. Include the updates to `lib/insight-answers.ts`,
   `lib/insight-cookie.ts`, `lib/upload-actions.ts`, `lib/upload-rules.ts` and the exported
   `putWithProgress` helper in `components/file-upload.tsx`.
3. Copy `lib/kit.ts` for compatibility with the current 0.9 SDK. When upgrading to
   `@startupkit-app/jobs@^0.10.0`, this adapter automatically uses the SDK's video method.
   Keep the secret key and answer token on the server. A publishable-key submission returns
   a 202 acknowledgment without the optional questions.
4. Copy the updated browser fixture, deck spec and answer unit test. Run `npm run lint`,
   `npm run typecheck`, `npm test` and `npm run test:browser`. Verify on your own HTTPS
   deployment that a video appears on the intended application after sharing and that a skip
   leaves the application complete.

### Upgrade guide: optional questions after apply for existing forks

Requires `@startupkit-app/jobs` 0.7.0 and the Kit server release that returns `insights`. Before
it, `insights` is absent and the success screen renders exactly as today.

1. `npm i @startupkit-app/jobs@^0.7.0`. A caret on `0.x` does not cross minors.
2. Copy `lib/insight-answers.ts`, `lib/insight-cookie.ts`,
   `app/jobs/[token]/apply/insight-deck.tsx`, `insight-question-input.tsx`, `answerInsight` +
   `InsightAnswerState` + `DeckInsights` from `actions.ts`, and `INSIGHT_SAVE_FAILED_MESSAGE` from
   `lib/kit-errors.ts`; add the `deck-enter` animation from `app/globals.css`.
3. In `submitApplication`, when `result.insights` has questions, set the
   `kit_insights_<application id>` cookie to `signInsightToken(result.id, insights.token)`
   (httpOnly, `sameSite: "strict"`, `secure` in production, no `maxAge`) and return the insights
   without the token. Render this under the success message:
   `<InsightDeck applicationId={state.applicationId} insights={state.insights} />`.
4. `insights.token` answers for the candidate until `expires_at`. It stays in that cookie: never in
   client state, a Server Action argument, a URL or a log line.
5. Verify: `npm run lint && npm run typecheck && npm test && npm run test:browser`. Against Kit, on
   a job that asks questions: apply, answer one, skip one, and the answer shows on the application
   with the Candidate source.

#### Prompt for your AI coding agent

````text
This site is a fork of github.com/startupkit-app/nextjs-job-board. Apply the "optional questions
after apply" change from that repo's CHANGELOG (Unreleased → Upgrade guide: optional questions
after apply); change nothing else.

1. Run `npm i @startupkit-app/jobs@^0.7.0` and confirm the lockfile resolves 0.7.0 or later.
2. Background: `kit.apply(...)` may now resolve with `insights: { token, expires_at, questions }`.
   Each question has an opaque `id`, a `type` (text, textarea, number, boolean, select, date, url,
   tags, rating), a `prompt` and per type `placeholder`, `choices`, `max`, `max_length`,
   `max_tags`. For `tags`, `choices` are suggestions; for `select` they are the closed set.
   `kit.answerInsight({ token, id, value })` saves one answer and returns `{ answer, remaining }`;
   a 422 throws `KitInsightError` with a `code`.
3. Port the files listed in step 2 of the guide, adapting styles to this site. Where the apply
   Server Action succeeds, store `<insights.token>.<mac>` in an httpOnly, sameSite=strict session
   cookie, secure in production, named per application id, where the mac is base64url
   HMAC-SHA256 of `<application id>.<insights.token>` keyed with the secret key, and return the
   insights without the token; the answer Server Action takes `(applicationId, id, value)`,
   verifies that cookie with a constant-time compare (missing, malformed or a bad mac: report the
   questions as closed without calling Kit) and calls `answerInsight` with the secret key. The
   token never reaches page JavaScript, client state, action arguments, a URL or a log.
4. Behaviour to keep: one question at a time; Skip and an empty Next send nothing; Stop here saves
   a valid draft and ends; choice cards save on a pointer tap, never on arrow keys; Enter on a tag
   checkbox never submits; focus moves to the question heading after every move or error; a
   rejected answer shows Kit's `error.message`; `not_askable` drops the question;
   `insights_closed` hides the questions and keeps the success message.
5. Run `npm run lint && npm run typecheck && npm test && npm run build` and fix any failure.
6. Tell me to verify against a Kit server on the matching release with a job that asks questions:
   apply, answer one, skip one, and confirm the answer shows on the application in Kit. A job with
   no questions keeps the current success screen.
````

### Upgrade guide: one place label for existing forks

Requires the Kit server release that adds `location_display` to the public jobs API and
`@startupkit-app/jobs` 0.6.0. Before that server release the field is absent and the pages fall
back to `location`, exactly as today.

1. `npm i @startupkit-app/jobs@^0.6.0`. A caret on `0.x` does not cross minors, so `^0.5.0`
   stays on 0.5 by itself.
2. `lib/format.ts`: add the helper.

   ```ts
   export function formatJobLocation(job: {
     location: string | null;
     location_display?: string | null;
   }): string | null {
     return job.location_display ?? job.location;
   }
   ```

3. `components/job-card.tsx`: read `const location = formatJobLocation(job);`, render it where
   `job.location` was, and delete the `job.remote && <span …>Remote</span>` pill.

   ```tsx
   // Before
   {job.department && job.location && <span aria-hidden="true">·</span>}
   {job.location && <span>{job.location}</span>}
   …
   {job.remote && <span className="…">Remote</span>}

   // After
   {job.department && location && <span aria-hidden="true">·</span>}
   {location && <span>{location}</span>}
   ```

4. `app/jobs/[token]/page.tsx`: same change on the badge row.

   ```tsx
   // Before
   {job.location && <Badge>{job.location}</Badge>}
   {employmentType && <Badge>{employmentType}</Badge>}
   {job.remote && <span className="…">Remote</span>}

   // After
   const location = formatJobLocation(job); // next to employmentType
   {location && <Badge>{location}</Badge>}
   {employmentType && <Badge>{employmentType}</Badge>}
   ```

5. `app/jobs/[token]/apply/page.tsx`: the subtitle.

   ```tsx
   // Before
   {[job.department, job.location].filter(Boolean).join(" · ")}
   {job.remote && " · Remote"}

   // After
   {[job.department, formatJobLocation(job)].filter(Boolean).join(" · ")}
   ```

6. `lib/jsonld.ts` (optional, Google for Jobs): replace the `jobLocation` block with the
   `postalAddress` / `applicantLocationRequirements` helpers from this repo's `lib/jsonld.ts`,
   or copy the file. `city` → `addressLocality`, `region` → `addressRegion`, `country_code` →
   `addressCountry`; `remote_regions` → `applicantLocationRequirements` with `"EU"` expanded.
7. Leave `app/page.tsx` facets, `components/job-filters.tsx` and the "Remote only" checkbox
   alone: they use `location` and `remote`, which did not change.
8. Verify: `npm run lint && npm run typecheck && npm test && npm run build`. Against a Kit server
   on the matching release, a job that is both in a city and remote shows the place once, e.g.
   "Poznań, Poland · Remote (Poland, EU)", on the list, the job page and the apply page, with no
   separate Remote pill. Against an older server the pages show `location` as before.

#### Prompt for your AI coding agent

````text
This site is a fork of github.com/startupkit-app/nextjs-job-board. Apply the "one place label"
change from that repo's CHANGELOG (Unreleased → Upgrade guide: one place label); change nothing
else.

1. Run `npm i @startupkit-app/jobs@^0.6.0` and confirm package.json has a range that includes
   0.6.0 and the lockfile resolves 0.6.0 or later.
2. Background: every job from the SDK now has `location_display: string | null`, a finished
   place label with each part said once ("Poznań, Poland · Remote (Poland, EU)", "Berlin",
   "Remote", or null when the job has neither). `location` is the recruiter's free text, which
   often already contains "Remote", and `remote` is a boolean; joining them prints
   "Remote (Poland) · Remote". Do not add any text-matching that tries to dedupe "Remote".
3. In lib/format.ts add
   `export function formatJobLocation(job: { location: string | null; location_display?: string | null }): string | null { return job.location_display ?? job.location; }`.
   The fallback exists only for a Kit server that has not shipped the field.
4. In components/job-card.tsx, app/jobs/[token]/page.tsx and app/jobs/[token]/apply/page.tsx
   (or this fork's equivalents, plus any other place that renders where a job is, such as meta
   descriptions or share text), render `formatJobLocation(job)` where `job.location` was and
   delete the separate "Remote" pill, badge or " · Remote" suffix that sat next to it.
5. In lib/jsonld.ts: when `job.city`, `job.region` or `job.country_code` is present, build
   `jobLocation.address` as `{ "@type": "PostalAddress", addressLocality: city, addressRegion:
   region, addressCountry: country_code }` with absent keys omitted; otherwise keep the existing
   `addressLocality: job.location` fallback. When `job.remote` and `job.remote_regions` is
   non-empty, add `applicantLocationRequirements`: one `{ "@type": "Country", name }` per code,
   names from `new Intl.DisplayNames(["en"], { type: "region" })`, with the literal "EU"
   expanded to the 27 member-state codes and duplicates removed. Keep
   `jobLocationType: "TELECOMMUTE"` as it is.
6. Do not change app/page.tsx facets, components/job-filters.tsx or the "Remote only"
   checkbox: they use `location` and `remote`, which are unchanged.
7. Run `npm run lint && npm run typecheck && npm test && npm run build` and fix any failure.
8. Tell me to verify in the browser against a Kit server on the matching release: a job that is
   both in a city and remote shows its place exactly once on the list, the job page and the
   apply page, with no extra Remote pill; a job with no location renders nothing broken where
   the place would be.
````

### Upgrade guide: job analytics for existing forks

Optional, and a no-op until `NEXT_PUBLIC_STARTUPKIT_PUBLISHABLE_KEY` is set. Requires the Kit
server release that ships `POST /api/public/v1/events`; before it, the tracker gets a 404,
reports it to `onError` and the page is unaffected.

1. `npm i @startupkit-app/jobs@^0.5.0`. A caret on `0.x` does not cross minors, so `^0.4.0`
   stays on 0.4 by itself.
2. In Kit → Hiring → Career Portal → Public API Keys, take the **publishable** key (`pk_…`), or
   create one. If it has an origin allowlist, add the site's origin. Set it as
   `NEXT_PUBLIC_STARTUPKIT_PUBLISHABLE_KEY` (locally and in Vercel). Only set
   `NEXT_PUBLIC_STARTUPKIT_BASE_URL` if you also set `STARTUPKIT_BASE_URL`.
3. Copy from this repo, or write from [ANALYTICS.md](ANALYTICS.md):
   - `lib/kit-tracker.ts` (new): the tracker instance. Client-safe, never imports `lib/kit.ts`.
   - `components/kit-analytics.tsx` (new): `<TrackJobBoardView />` and `<TrackJobView />`,
     `useEffect` guarded by a ref so StrictMode does not double-count.
   - `app/page.tsx`: render `<TrackJobBoardView />` in the job list.
   - `app/jobs/[token]/page.tsx`: render `<TrackJobView job={job.id} />` in the job detail.
   - `app/jobs/[token]/apply/apply-form.tsx`: `<form onFocus onInput>` →
     `tracker.applicationStarted(token)` (skipping focus on the autofocused field), and
     `tracker.applicationSubmitted(token)` in an effect on `state.status === "success"`.
   - `app/talent-pool/signup-form.tsx`: `tracker.talentPoolJoined()` in an effect on
     `state.status === "success"`.
   - `.env.example` and README: the two env vars.
4. Verify: `npm run lint && npm run typecheck && npm run build`; run the site with the key, open
   a job page, and DevTools → Network shows `POST /api/public/v1/events` → `202`. Kit → Hiring →
   Analytics shows the view shortly after. `401`/`403`: key or allowed origins; `404`: Kit
   server not on the release yet.

#### Prompt for your AI coding agent

````text
This site is a fork of github.com/startupkit-app/nextjs-job-board. Add Kit's browser-side job
analytics as described in ANALYTICS.md of that repo (fetch the raw file from its main branch
and follow it exactly).

1. Run `npm i @startupkit-app/jobs@^0.5.0` and confirm package.json has a range that includes
   0.5.0.
2. Add `NEXT_PUBLIC_STARTUPKIT_PUBLISHABLE_KEY` (and, only if this fork sets a custom
   STARTUPKIT_BASE_URL, `NEXT_PUBLIC_STARTUPKIT_BASE_URL`) to .env.example and the README's
   environment-variable table. Never put a secret key (sk_…) in a NEXT_PUBLIC_ variable:
   createTracker throws on one.
3. Create lib/kit-tracker.ts exporting one `tracker = createTracker({...})` as in ANALYTICS.md.
   It must not import lib/kit.ts (server-only) and must not be wrapped in guards: without a key
   or on the server it is already a no-op.
4. Create components/kit-analytics.tsx with `<TrackJobBoardView />` and `<TrackJobView job />`,
   each a "use client" component whose useEffect is guarded by a ref (StrictMode double-invoke).
5. Wire the calls, using the job's public token (`job.id` from listJobs/getJob, the `[token]`
   route param):
   - `<TrackJobBoardView />` in the jobs list page, after any "not configured" early return.
   - `<TrackJobView job={job.id} />` in the job detail page.
   - Apply form: `tracker.applicationStarted(token)` from the form's onFocus and onInput,
     ignoring focus events whose target is the autofocused field; `tracker.applicationSubmitted(token)`
     once, in an effect when the action state becomes success. Never on failure.
   - Talent-pool form: `tracker.talentPoolJoined()` once, in an effect when the action state
     becomes success. Never on failure.
6. Do not change any existing API calls or server actions.
7. Verify `npm run lint && npm run typecheck && npm run build` pass, then run the site with the
   key set, open a job page and confirm in DevTools → Network a `POST /api/public/v1/events`
   returning 202. 401/403 means the key or its allowed origins are wrong in Kit (Hiring →
   Career Portal → Public API Keys); 404 means the Kit server is not on a release with the
   endpoint yet. The page must work either way.
````

### Upgrade guide: analytics fixes for forks that already added analytics

Skip this if you have not added analytics yet: the guide above already includes both fixes.

1. `app/jobs/[token]/apply/apply-form.tsx`: replace the `mounted` / `handleInteraction` block
   with the one below, and change the form to `<form onFocus={handleFocus} onInput={handleInput} …>`.

   ```tsx
   const mounted = useRef(false);
   useEffect(() => {
     mounted.current = true;
   }, []);
   const handleFocus = useCallback(
     (event: React.FocusEvent<HTMLFormElement>) => {
       const target = event.target as HTMLElement;
       if (mounted.current && !target.autofocus) tracker.applicationStarted(token);
     },
     [token]
   );
   const handleInput = useCallback(() => tracker.applicationStarted(token), [token]);
   ```

2. `lib/kit-tracker.ts`: `baseUrl: process.env.NEXT_PUBLIC_STARTUPKIT_BASE_URL || undefined`.
   In `.env.example` (and any real `.env*` file), comment out a blank
   `NEXT_PUBLIC_STARTUPKIT_BASE_URL=` line.
3. Verify: `npm run lint && npm run typecheck && npm run build`; run the site with the key set,
   open `/jobs/<token>/apply` directly (a hard reload, not a click from the job page) and
   DevTools → Network shows no `POST /api/public/v1/events` whose body contains
   `application.started`. Type one character into the first field: exactly one
   `application.started` is sent (batches flush after about a second). Against a fast local API
   the old code may not misfire: it does once the form streams in after hydration, as it does
   with the real Kit API's latency.

#### Prompt for your AI coding agent

````text
This site is a fork of github.com/startupkit-app/nextjs-job-board with Kit analytics already
added. Apply two fixes from that repo's CHANGELOG (Unreleased → Fixed); change nothing else.

1. In the apply form client component (app/jobs/[token]/apply/apply-form.tsx or its
   equivalent), `tracker.applicationStarted` must not fire for the autofocused first field's
   focus. On a direct page load the browser focuses the server-rendered `autofocus` field after
   hydration, so a mounted-ref guard alone does not skip it. Replace the single
   onFocus/onInput handler with two:
   - handleFocus(event: React.FocusEvent<HTMLFormElement>): call
     tracker.applicationStarted(token) only if the mounted ref is set AND
     `(event.target as HTMLElement).autofocus` is false.
   - handleInput(): always call tracker.applicationStarted(token).
   Wire them as <form onFocus={handleFocus} onInput={handleInput}>. Keep the existing
   applicationSubmitted effect unchanged.
2. In lib/kit-tracker.ts pass `baseUrl: process.env.NEXT_PUBLIC_STARTUPKIT_BASE_URL || undefined`
   so an empty string never reaches createTracker. In .env.example, comment out the
   NEXT_PUBLIC_STARTUPKIT_BASE_URL line if it is an empty assignment.
3. Run `npm run lint && npm run typecheck && npm run build` and fix any failure.
4. Tell me to verify in the browser: a hard reload of /jobs/<token>/apply sends no
   application.started in POST /api/public/v1/events; typing one character sends exactly one.
````

## 2026-08-13

### Changed

- Consume `@startupkit-app/jobs` 0.2.0, which declares `application_form.resume.required`; the interim `lib/kit-compat.ts` shim is deleted
- Exempt first-party `@startupkit-app` packages from the npm release cooldown, since they are published from our own repositories via Trusted Publishing
- Dependabot ignores TypeScript 7.0.x and ESLint 10, both of which break `npm run lint` via `eslint-config-next`'s plugin tree
- Bump the transitive `axe-core` to 4.13.0 and `@types/node` to 26.1.2 (development only)

## 2026-08-12

### Fixed

- Webhook revalidation could never authenticate: the endpoint expected a bearer token, but Kit signs deliveries with `X-Webhook-Signature`, so every real delivery was rejected
- Webhook payloads were read from `data.job.id`, which matches no public token, so the per-job cache tag was never busted
- Cache invalidation now covers `paused`, `closed` and `reopened` as well as `published`; a cached page no longer advertises a closed role
- The resume requirement was inferred from a form field the API had stopped sending, so uploads never showed as required and applicants were rejected on submit
- Rate-limit responses (429) on the apply and presign paths now explain what happened instead of falling through to a generic error

### Security

- `.npmrc` sets `min-release-age=7` and `.github/dependabot.yml` mirrors the window, so installs skip versions too new to have been vetted; `engines.npm` declares the 11.10.0 floor the setting needs

### Changed

- `REVALIDATE_SECRET` renamed to `KIT_WEBHOOK_SIGNING_SECRET`, since the value is now Kit's signing secret rather than one the operator chooses
- Dependencies updated to their newest cooldown-eligible versions (Next 16.3.0, React 19.2.8, TypeScript 6.0.3, Tailwind 4.3.3)

## 2026-06-11 — Initial release

### Added

- Next.js 16 App Router job board on Kit's public hiring API: job list with URL-driven filters and pagination, job detail pages, ISR with tag-based revalidation
- Application form rendered from the API schema, covering all field and question types, with inline validation and keyboard/screen-reader support
- Direct-to-storage resume uploads: browser-side MD5, a Server Action presigns, the file PUTs straight to storage
- schema.org `JobPosting` JSON-LD on detail pages, statically generated via `generateStaticParams`
- Optional Cloudflare Turnstile spam protection and an optional webhook revalidation endpoint
- Tailwind CSS v4 styling with dark mode and no UI-kit dependencies

### Security

- API-supplied HTML (`description_html`, `consent_disclosure_html`) is sanitized server-side at the fetch boundary, before any `dangerouslySetInnerHTML`
- Turnstile tokens are required whenever the employer's key has Turnstile configured, matching the API's own verification

### Changed

- Depend on the published `@startupkit-app/jobs` SDK and delete the 300-line local shim; `lib/kit.ts` is the single re-export point
