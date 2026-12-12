import "server-only";

// ─── SDK ──────────────────────────────────────────────────────────────────────
// The single point where this template depends on the Kit SDK. Re-exported so the
// rest of the app imports types + the client from `@/lib/kit`.
export * from "@startupkit-app/jobs";
import {
  createClient,
  DEFAULT_BASE_URL,
  KitApiError,
  type InsightQuestion as SdkQuestion,
  type UploadMeta,
  type UploadTicket,
} from "@startupkit-app/jobs";

/**
 * Server-side Kit client, authenticated with the SECRET key. The `server-only`
 * import above guarantees this module (and therefore the key) can never be
 * bundled into client components.
 */
export const kit = createClient({
  secretKey: process.env.STARTUPKIT_SECRET_KEY,
  baseUrl: process.env.STARTUPKIT_BASE_URL,
});

/** True once STARTUPKIT_SECRET_KEY is configured. Used for friendly setup hints. */
export const kitConfigured = Boolean(process.env.STARTUPKIT_SECRET_KEY);

// Keep forks on jobs 0.9 working until they upgrade to 0.10.
export type InsightQuestion = Omit<SdkQuestion, "type"> & {
  type: SdkQuestion["type"] | "video";
  prompt_video_url?: string;
  max_duration_seconds?: number;
  max_bytes?: number;
};

type VideoUpload = { token: string; id: string; blob: UploadMeta };

export async function createInsightVideoUpload(input: VideoUpload): Promise<UploadTicket> {
  const client = kit as typeof kit & { createInsightVideoUpload?(input: VideoUpload): Promise<UploadTicket> };
  if (client.createInsightVideoUpload) return client.createInsightVideoUpload(input);

  const { token, id, blob } = input;
  const path = `/api/public/v1/insight_answers/${encodeURIComponent(id)}/video_upload`;
  const response = await fetch(new URL(path, process.env.STARTUPKIT_BASE_URL?.trim() || DEFAULT_BASE_URL), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.STARTUPKIT_SECRET_KEY}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ token, blob }),
  });
  const result = await response.json();
  if (!response.ok) throw new KitApiError({ ...result.error, status: response.status });
  return result;
}
