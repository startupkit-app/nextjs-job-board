# Native applications

The local form at `/jobs/[token]/apply` uses the posting's public token and the form returned by Kit. It renders the application's privacy disclosure, uploads files directly to storage, and sends the application from a Server Action using `STARTUPKIT_SECRET_KEY`. See the [Public Jobs API](https://startupkit.app/docs/public-jobs-api).

## Submission context

The form passes optional connection and browser details in `application.client`. URLs are reduced to their scheme, host and path. The form duration is measured in the browser and dated by the server's clock, so a wrong device clock does not skew it. Explain which connection and form details your site sends in the privacy notice applicants see before submitting.

The five standard UTM parameters travel on the site's links and are submitted in `application.utm`. The job page also remembers them for that role in tab-local session storage, so a later visit without a campaign, or a link that dropped the query, keeps the campaign that brought the applicant. The tab stores no application answers.

Every `client` value is optional. If Kit rejects one, for example a time zone newer than its time zone database, the Server Action resends the application without that value instead of showing the applicant an error.

- **Vercel.** The Server Action reads the applicant IP from Vercel's request headers, with the country and network time zone when available. See [Vercel request headers](https://vercel.com/docs/headers/request-headers). With your own proxy in front of Vercel, set `KIT_CLIENT_IP_HEADER` to the header that proxy sets, and make sure the deployment cannot be reached without it.
- **Other hosts.** Set `KIT_CLIENT_IP_HEADER` to the header your ingress sets to the applicant's address, such as `x-real-ip` or `cf-connecting-ip`, only where every request passes through that ingress. For `x-forwarded-for` only the last entry, the one your ingress added, is used. Without it the template omits the IP.
- **Spam protection.** A hidden honeypot field stops automated submissions before they reach Kit. Each running instance also allows 12 attempts per 10 minutes from one address, or one IPv6 /64, when the address is known. For a shared limit across instances, configure your ingress or host firewall. Configure Cloudflare Turnstile for the job portal in Kit and use its matching site key on this form. Kit verifies the forwarded token.

To verify an integration, submit a synthetic application and inspect the request sent to Kit. Confirm that the optional `client` values are available through your ingress, the apply URL has no private query data and the UTM values arrive under `application.utm`. If you host behind a proxy, also verify the IP through that deployment's normal path, and that a request with a made-up `x-forwarded-for` header does not change it.

## Video answers

Enable a video question for a job in Kit. The template uses a secret key in its Server Action.
That path returns a **201** application result with an ID and any optional questions. A browser
using a publishable key gets a **202** acknowledgment without the application ID or questions.
Keep the secret key on the server.

Kit offers optional questions after accepting an application with a résumé attached.
A recruiter can supply the question as text alone or add an introduction.
Include the full question in the text so candidates can respond without sound. If you host your
own prompt, use an HTTPS MP4 or WebM URL that a visitor's browser can play directly.

- The card shows the text and tries to play the introduction with sound when it comes into view.
  If the browser blocks audio, **Play with sound** restarts it. Visitors who prefer reduced motion
  can press play themselves.
- **Record video** requests camera and microphone access. **Start recording** starts a take.
  Switching tabs stops the camera and microphone and pauses playback. The take stays on
  the device for review when the candidate returns to the tab.
  Candidates can review it, retake it or skip. **Upload video** opens the local file picker
  for MP4 and WebM files. On browsers without recording support, the picker is the primary
  action. **Change file** opens it again and canceling keeps the current draft.
  The default limits are 90 seconds and 25 MiB.
  Only **Share video** sends a recording. **Change** lets the candidate replace a shared reply
  while questions are open.
- Serve the site over HTTPS or localhost. If you restrict browser features, allow the camera and
  microphone on your site. If you use a Content Security Policy, allow the approved prompt hosts
  and `blob:` under `media-src`, plus the upload destination under `connect-src`. The browser
  contacts the prompt host directly. Use a host your organization approves.

### Adapting the flow

1. Read the `video` card's `prompt`, optional `prompt_video_url`, `max_duration_seconds` and
   `max_bytes` from `kit.apply(...).insights.questions`. The application-specific answer token
   stays in the signed httpOnly cookie used by the rest of the deck.
2. On share, compute the base64 MD5 checksum of the recording in the browser. Pass the application
   ID, question ID and file metadata to `createFileUpload` with `kind: "insight_video"`. Use
   `video/webm` or `video/mp4` without codec parameters. The Server Action verifies the cookie
   and calls `createInsightVideoUpload({ token, id, blob })`.
3. PUT the recording directly to the returned URL with the supplied headers. After that succeeds,
   call the existing `answerInsight(applicationId, id, signedId)` Server Action. A shared reply is
   represented by `true` in the review list. Keep the upload URL and signed ID out of that list.

Run `npm run test:browser` to exercise playback, recording, retakes, sharing and skipping at
both `/` and `/careers`. The tests use a synthetic Chromium camera and a local Kit fixture.
