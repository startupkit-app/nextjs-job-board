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
