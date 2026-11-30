# Native applications

The local form at `/jobs/[token]/apply` uses the posting's public token and the form returned by Kit. It renders the application's privacy disclosure, uploads files directly to storage, and sends the application from a Server Action using `STARTUPKIT_SECRET_KEY`. See the [Public Jobs API](https://startupkit.app/docs/public-jobs-api).

## Submission context

The form passes optional connection and browser details in `application.client`. It keeps the five standard UTM parameters on the links and in tab-local session storage for the current role, then submits them in `application.utm`. URLs are reduced to their scheme, host and path. The tab stores no application answers. Explain which connection and form details your site sends in the privacy notice applicants see before submitting.

- **Vercel.** The Server Action uses Vercel's request headers for the applicant IP and any available country and network time zone. Deployments with a custom proxy in front of Vercel should configure trusted forwarding before relying on the applicant address. See [Vercel request headers](https://vercel.com/docs/headers/request-headers).
- **Other hosts.** Set `KIT_TRUST_PROXY_HEADERS=true` only where the application is reachable solely through an ingress that overwrites client-supplied forwarding headers with the actual applicant address. Otherwise the template omits the IP.
- **Spam protection.** The form keeps a hidden honeypot and limits submission attempts per trusted IP within each running instance. For a shared limit across instances, configure your ingress or host firewall. Configure Cloudflare Turnstile for the job portal in Kit and use its matching site key on this form. Kit verifies the forwarded token.

To verify an integration, submit a synthetic application and inspect the request sent to Kit. Confirm that the optional `client` values are available through your ingress, the apply URL has no private query data and the UTM values arrive under `application.utm`. If you host behind a proxy, also verify the IP through that deployment's normal path.
