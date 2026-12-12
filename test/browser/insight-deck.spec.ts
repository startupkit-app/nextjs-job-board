import { createHash } from "node:crypto";
import { expect, test, type APIRequestContext, type JSHandle, type Locator, type Page } from "@playwright/test";
import { INSIGHT_TOKEN, insightQuestions, videoQuestion } from "./mock-api.mjs";

const prefix = process.env.KIT_TEST_BASE_PATH ?? "";
const apiUrl = process.env.KIT_TEST_API_URL!;
const [city, onCall, work, withdrawn, stack] = insightQuestions;

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

test.beforeEach(async ({ context, request, baseURL }) => {
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()
  );
  await request.delete(`${apiUrl}/__submissions`);
});

async function captureUploads(page: Page, kind: "resume" | "video") {
  const uploads: Buffer[] = [];
  await page.route(`https://storage.example.test/${kind}`, async (route) => {
    expect(route.request().method()).toBe("PUT");
    uploads.push(route.request().postDataBuffer()!);
    await route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  return uploads;
}

async function apply(page: Page, job = "engineering-token") {
  await page.goto(`${prefix}/jobs/${job}/apply`);
  await page.getByRole("textbox", { name: "First name", exact: true }).fill("Maja");
  await page.getByRole("textbox", { name: "Last name", exact: true }).fill("Kowalczyk");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("maja@example.test");
  const resume = await page.pdf();
  const resumeUploads = await captureUploads(page, "resume");
  await page.getByLabel("Resume / CV").setInputFiles({ name: "resume.pdf", mimeType: "application/pdf", buffer: resume });
  await expect(page.getByRole("button", { name: "Replace", exact: true })).toBeVisible();
  expect(resumeUploads).toEqual([resume]);
  await page.getByRole("button", { name: "Submit application", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Application submitted", exact: true })).toBeVisible();
  return page.getByRole("region", { name: /A few quick questions|An optional video question/ });
}

async function insightRequests(request: APIRequestContext) {
  const sent = (await (await request.get(`${apiUrl}/__submissions`)).json()) as { path: string; body: unknown }[];
  return sent.filter((entry) => entry.path.startsWith("/api/public/v1/insight_answers/"));
}

const answer = (id: string, value: unknown) => ({
  path: `/api/public/v1/insight_answers/${id}`,
  body: { token: INSIGHT_TOKEN, answer: { value } },
});

test("optional questions save one card at a time, skip without a request and end on what was saved", async ({ page, request, baseURL }) => {
  // Read through route.fetch: response.text() on a streamed Server Action reply comes back empty on CI.
  const bodies: string[] = [];
  await page.route(
    (url) => url.origin === baseURL,
    async (route) => {
      const response = await route.fetch({ maxRedirects: 0 });
      bodies.push(await response.text());
      await route.fulfill({ response });
    }
  );

  const deck = await apply(page);
  await expect(deck.getByText("Question 1 of 5")).toBeVisible();

  const cityField = deck.getByRole("textbox", { name: city.prompt });
  await cityField.fill("Gdańsk");
  await cityField.press("Enter");
  await expect(deck.getByRole("heading", { name: onCall.prompt })).toBeFocused();
  await expect(deck.getByRole("status")).toHaveText("Saved.");

  await deck.getByRole("radio", { name: "Yes", exact: true }).click();
  await expect(deck.getByRole("heading", { name: work.prompt })).toBeFocused();

  const link = deck.getByRole("textbox", { name: work.prompt });
  await link.fill("my github");
  await deck.getByRole("button", { name: "Next", exact: true }).click();
  await expect(link).toHaveAccessibleDescription("Use a link that starts with https://.");
  await expect(deck.getByRole("heading", { name: work.prompt })).toBeFocused();
  await expect(link).toHaveValue("my github");

  await deck.getByRole("button", { name: "Skip", exact: true }).click();
  await deck.getByRole("textbox", { name: withdrawn.prompt }).fill("Three months");
  await deck.getByRole("button", { name: "Next", exact: true }).click();
  await expect(deck.getByRole("heading", { name: stack.prompt })).toBeFocused();
  await expect(deck.getByText("Question 4 of 4")).toBeVisible();

  const postgres = deck.getByRole("checkbox", { name: "PostgreSQL", exact: true });
  await postgres.check();
  await postgres.press("Enter");
  await expect(deck.getByRole("heading", { name: stack.prompt })).toBeVisible();
  await deck.getByRole("textbox", { name: "Add your own", exact: true }).fill("Terraform, Kafka Streams");
  await deck.getByRole("button", { name: "Next", exact: true }).click();

  await expect(deck.getByRole("heading", { name: "3 answers saved", exact: true })).toBeFocused();
  await expect(deck.getByText("PostgreSQL, Terraform, Kafka Streams")).toBeVisible();
  await expect(deck.getByText(work.prompt)).toHaveCount(0);
  await expect(deck.getByText(withdrawn.prompt)).toHaveCount(0);

  await deck.getByRole("button", { name: `Change: ${city.prompt}`, exact: true }).click();
  await deck.getByRole("textbox", { name: city.prompt }).fill("Kraków");
  await deck.getByRole("button", { name: "Save", exact: true }).click();
  await expect(deck.getByRole("heading", { name: "3 answers saved", exact: true })).toBeFocused();
  await expect(deck.getByText("Kraków")).toBeVisible();

  expect(await insightRequests(request)).toEqual([
    answer(city.id, "Gdańsk"),
    answer(onCall.id, true),
    answer(work.id, "my github"),
    answer(withdrawn.id, "Three months"),
    answer(stack.id, ["PostgreSQL", "Terraform", "Kafka Streams"]),
    answer(city.id, "Kraków"),
  ]);

  const received = bodies.join("\n");
  expect(received).toContain(stack.prompt);
  expect(received).not.toContain(INSIGHT_TOKEN);
  expect(await page.evaluate(() => document.cookie)).not.toContain(INSIGHT_TOKEN);
});

test("arrow keys only move a choice, and Stop here saves it and ends", async ({ page, request }) => {
  const deck = await apply(page);
  await deck.getByRole("button", { name: "Skip", exact: true }).click();

  await deck.getByRole("radio", { name: "Yes", exact: true }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(deck.getByRole("radio", { name: "No", exact: true })).toBeChecked();
  await expect(deck.getByRole("heading", { name: onCall.prompt })).toBeVisible();

  await deck.getByRole("button", { name: "Stop here", exact: true }).click();
  await expect(deck.getByRole("heading", { name: "1 answer saved", exact: true })).toBeFocused();
  expect(await insightRequests(request)).toEqual([answer(onCall.id, false)]);
});

test("review lists what was saved, Change returns to it and the rest stay open", async ({ page, request }) => {
  const deck = await apply(page);
  const cityField = deck.getByRole("textbox", { name: city.prompt });
  await cityField.fill("Gdańsk");
  await cityField.press("Enter");

  await deck.getByRole("button", { name: "1 saved · Review", exact: true }).click();
  await expect(deck.getByRole("heading", { name: "Your saved answers", exact: true })).toBeFocused();
  await expect(deck.getByRole("listitem")).toHaveCount(1);
  await expect(deck.getByRole("listitem")).toContainText("Gdańsk");

  await deck.getByRole("button", { name: `Change: ${city.prompt}`, exact: true }).click();
  await expect(deck.getByText("Changing your answer")).toBeVisible();
  await cityField.fill("Kraków");
  await deck.getByRole("button", { name: "Save", exact: true }).click();
  await expect(deck.getByRole("heading", { name: "Your saved answers", exact: true })).toBeFocused();
  await expect(deck.getByRole("listitem")).toContainText("Kraków");

  await deck.getByRole("button", { name: "4 more you can answer", exact: true }).click();
  await expect(deck.getByRole("heading", { name: onCall.prompt })).toBeFocused();
  await expect(deck.getByText("Question 2 of 5")).toBeVisible();
  expect(await insightRequests(request)).toEqual([answer(city.id, "Gdańsk"), answer(city.id, "Kraków")]);
});

test("closed questions end the deck and leave the application as it is", async ({ page, request }) => {
  const deck = await apply(page);
  await request.post(`${apiUrl}/__insights_closed`);

  await deck.getByRole("textbox", { name: city.prompt }).fill("Gdańsk");
  await deck.getByRole("button", { name: "Next", exact: true }).click();
  await expect(deck.getByRole("heading", { name: "These questions are closed.", exact: true })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Application submitted", exact: true })).toBeVisible();
  expect(await insightRequests(request)).toHaveLength(1);
});

test("an answer token without this site's signature never reaches Kit", async ({ page, context, request, baseURL }) => {
  const deck = await apply(page);
  await context.clearCookies();
  await context.addCookies([{ name: "kit_insights_app_fixture", value: INSIGHT_TOKEN, url: baseURL! }]);

  await deck.getByRole("textbox", { name: city.prompt }).fill("Gdańsk");
  await deck.getByRole("button", { name: "Next", exact: true }).click();
  await expect(deck.getByRole("heading", { name: "These questions are closed.", exact: true })).toBeFocused();
  expect(await insightRequests(request)).toEqual([]);
});

test.describe("video answers", () => {
  test.use({
    // The local proxy represents a separate applicant for these uploads.
    extraHTTPHeaders: { "x-forwarded-for": "192.0.2.20" },
    permissions: ["camera", "microphone"],
    viewport: { width: 390, height: 844 },
  });

  // Headless Chromium keeps every Playwright page visible, even the background ones.
  async function switchTabs(page: Page, stream?: JSHandle<MediaStream>) {
    const devices = await page.evaluate((stream) => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
      const state = stream?.getTracks().map((track) => track.readyState);
      // A browser can send both events before MediaRecorder delivers its final chunk.
      if (stream) window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      Reflect.deleteProperty(document, "hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      return state;
    }, stream);
    if (stream) expect(devices).toEqual(["ended", "ended"]);
  }

  async function expectPauseOnHide(page: Page, player: Locator) {
    await player.evaluate((video: HTMLVideoElement) => {
      video.loop = true; // Reaching the end of the clip must not satisfy the pause assertion.
      return video.play();
    });
    await switchTabs(page);
    await expect(player).toHaveJSProperty("paused", true);
  }

  async function expectCameraFrames(camera: Locator, after = 0) {
    // The UI clock can advance while a busy runner is still starting its camera.
    await expect.poll(() => camera.evaluate((video: HTMLVideoElement) =>
      video.videoWidth > 0 && video.readyState >= video.HAVE_CURRENT_DATA ? video.currentTime : 0
    )).toBeGreaterThan(after);
  }

  async function expectRecordedTake(player: Locator, previous: string | null = null) {
    // A blob URL can be present before Chromium has decoded even one frame.
    // Wait for this take's picture and report decoder diagnostics on failure.
    await expect(player).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => player.evaluate((video: HTMLVideoElement, previous) => ({
      source: video.currentSrc === video.src && video.src !== previous,
      decoded: video.readyState >= video.HAVE_CURRENT_DATA && video.videoWidth > 0,
      error: video.error?.message ?? null,
    }), previous)).toEqual({ source: true, decoded: true, error: null });
    await player.evaluate((video: HTMLVideoElement) => video.play());
    await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0);
    await player.evaluate((video: HTMLVideoElement) => video.pause());
    const tracks = await player.evaluate((video: HTMLVideoElement & { captureStream(): MediaStream }) =>
      video.captureStream().getTracks().map((track) => track.kind).sort());
    expect(tracks).toEqual(["audio", "video"]);
    return player.getAttribute("src");
  }

  async function promptClip(page: Page) {
    // Give the native player a short, locally generated prompt.
    return page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 300;
      const ctx = canvas.getContext("2d")!;
      const media = new MediaRecorder(canvas.captureStream(10), { mimeType: "video/webm" });
      const chunk = new Promise<Blob>((resolve) => media.ondataavailable = (event) => resolve(event.data));
      media.start();
      for (const colour of ["#211a50", "#282366", "#343080"]) {
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "white";
        ctx.font = "bold 30px sans-serif";
        ctx.fillText("Thanks for applying!", 40, 150);
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      media.stop();
      return Array.from(new Uint8Array(await (await chunk).arrayBuffer()));
    });
  }

  async function capture(page: Page, step: string) {
    const directory = process.env.KIT_CAPTURE_VIDEO;
    if (!directory || prefix) return;
    await page.screenshot({ path: `${directory}/mobile-${step}.png`, fullPage: true, animations: "disabled" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: `${directory}/desktop-${step}.png`, fullPage: true, animations: "disabled" });
    await page.setViewportSize({ width: 390, height: 844 });
  }

  test("a browser without camera support can preview a file and skip without sharing", async ({ page, request }) => {
    const clip = Buffer.from(await promptClip(page));
    await page.addInitScript(() => Object.defineProperty(navigator, "mediaDevices", { value: undefined }));
    await page.route(videoQuestion.prompt_video_url, (route) =>
      route.fulfill({ contentType: "video/webm", body: clip })
    );
    const deck = await apply(page, "video-token");
    const upload = deck.getByRole("button", { name: "Upload video" });
    await expect(upload).toBeInViewport({ ratio: 1 });
    await expect(deck.getByRole("button", { name: "Record video" })).toHaveCount(0);
    await capture(page, "file-only");
    const chooser = page.waitForEvent("filechooser");
    await upload.press("Enter");
    await (await chooser).setFiles({ name: "take.webm", mimeType: "video/webm", buffer: clip });
    await expect(deck.getByRole("button", { name: "Change file" })).toBeVisible();
    await expect(deck.getByRole("button", { name: "Share video" })).toBeEnabled();
    await deck.getByRole("button", { name: "Skip", exact: true }).press("Enter");
    await expect(deck.getByRole("heading", { name: "Video skipped" })).toBeFocused();
    expect(await insightRequests(request)).toEqual([]);
  });

  test("candidates can replay with sound and share a file after watching it locally", async ({ page, request }) => {
    const clip = Buffer.from(await promptClip(page));
    await page.route(videoQuestion.prompt_video_url, (route) =>
      route.fulfill({ contentType: "video/webm", body: clip })
    );
    // Model a browser that requires a gesture for audible autoplay.
    await page.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      let first = true;
      HTMLMediaElement.prototype.play = function () {
        if (first && !this.muted) {
          first = false;
          return Promise.reject(new DOMException("Gesture required", "NotAllowedError"));
        }
        return play.call(this);
      };
    });
    const uploads = await captureUploads(page, "video");
    const deck = await apply(page, "video-token");
    const intro = deck.getByLabel("Video from the hiring team");
    await intro.scrollIntoViewIfNeeded();
    await expect(deck.getByRole("button", { name: "Play with sound" })).toBeVisible();
    await capture(page, "muted");
    await deck.getByRole("button", { name: "Play with sound" }).click();
    await expect(intro).toHaveJSProperty("muted", false);
    const chooser = page.waitForEvent("filechooser");
    await deck.getByRole("button", { name: "Upload video" }).click();
    await (await chooser).setFiles({ name: "personal-file.webm", mimeType: "video/webm", buffer: clip });
    const preview = deck.getByLabel("Your recording");
    const review = deck.getByRole("heading", { name: "Review your video" });
    await expect(review).toBeFocused();
    await expect(preview).toHaveAttribute("src", /^blob:/);
    const original = await preview.getAttribute("src");
    const replace = deck.getByRole("button", { name: "Change file" });
    const cancelPicker = page.waitForEvent("filechooser");
    await replace.press("Enter");
    await (await cancelPicker).setFiles([]);
    await expect(preview).toHaveAttribute("src", original!);
    await deck.getByRole("button", { name: "Record video" }).press("Enter");
    await deck.getByRole("button", { name: "Back", exact: true }).press("Enter");
    await expect(preview).toHaveAttribute("src", original!);
    const replacement = Buffer.from(await promptClip(page));
    const chooseAgain = page.waitForEvent("filechooser");
    await replace.press("Enter");
    await (await chooseAgain).setFiles({ name: "take-2.webm", mimeType: "video/webm", buffer: replacement });
    await expect(review).toBeFocused();
    await expect(preview).not.toHaveAttribute("src", original!);
    await preview.evaluate((video: HTMLVideoElement) => video.play());
    await expect(deck.getByRole("button", { name: "Share video" })).toBeEnabled();
    await capture(page, "file-preview");
    expect(await insightRequests(request)).toEqual([]);
    expect(uploads).toHaveLength(0);
    await deck.getByRole("button", { name: "Share video" }).click();
    await expect(deck.getByRole("heading", { name: "Video shared" })).toBeFocused();
    expect(uploads).toEqual([replacement]);
    expect(await insightRequests(request)).toHaveLength(2);
  });

  test("previews, retakes and uploads just the shared recording directly to storage", async ({ page, request }) => {
    const prompt = await promptClip(page);
    await page.route(videoQuestion.prompt_video_url, (route) =>
      route.fulfill({ contentType: "video/webm", body: Buffer.from(prompt) })
    );
    const uploads = await captureUploads(page, "video");
    const deck = await apply(page, "video-token");
    await expect(page.getByRole("heading", { level: 1, name: "Application submitted" })).toBeFocused();
    await expect(page.getByText("Product Engineer", { exact: true })).toBeVisible();
    await expect(deck.getByRole("heading", { name: videoQuestion.prompt })).toBeVisible();
    await expect(deck.getByLabel("Video from the hiring team")).toHaveAttribute("src", videoQuestion.prompt_video_url);
    await expect(deck.getByText(/90 seconds/)).toBeVisible();
    const intro = deck.getByLabel("Video from the hiring team");
    await intro.scrollIntoViewIfNeeded();
    await expect.poll(() => intro.evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0);
    for (const name of ["Record video", "Upload video", "Skip"]) {
      await expect(deck.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    await capture(page, "intro");

    await deck.getByRole("button", { name: "Record video" }).click();
    const preview = deck.getByLabel("Your recording");
    let previous: string | null = null;
    for (let take = 0; take < 2; take++) {
      if (take) await deck.getByRole("button", { name: "Retake" }).click();
      const camera = deck.getByLabel("Camera preview");
      await expectCameraFrames(camera);
      const start = deck.getByRole("button", { name: "Start recording" });
      await expect(start).toBeFocused();
      if (!take) await capture(page, "camera");
      await start.press("Enter");
      const startTime = await camera.evaluate((video: HTMLVideoElement) => video.currentTime);
      await expect(deck.getByText("0:01", { exact: true })).toBeVisible();
      await expect(deck.getByRole("timer")).toContainText("1:30");
      await expectCameraFrames(camera, startTime + 1);
      if (!take) await capture(page, "recording");
      await deck.getByRole("button", { name: "Stop recording" }).press("Enter");
      await expect(deck.getByRole("heading", { name: "Review your video" })).toBeFocused();
      await expect(deck.getByRole("button", { name: "Skip", exact: true })).toBeInViewport({ ratio: 1 });
      previous = await expectRecordedTake(preview, previous);
    }
    expect(await insightRequests(request)).toEqual([]);
    expect(uploads).toHaveLength(0);
    await capture(page, "preview");
    await deck.getByRole("button", { name: "Share video" }).click();
    await expect(deck.getByRole("heading", { name: "Video shared" })).toBeFocused();
    await capture(page, "saved");
    expect(uploads).toHaveLength(1);
    expect(uploads[0].length).toBeGreaterThan(1_000);
    expect(await insightRequests(request)).toEqual([
      {
        path: `/api/public/v1/insight_answers/${videoQuestion.id}/video_upload`,
        body: {
          token: INSIGHT_TOKEN,
          blob: {
            filename: expect.stringMatching(/\.(webm|mp4)$/),
            byte_size: uploads[0].length,
            checksum: createHash("md5").update(uploads[0]).digest("base64"),
            content_type: expect.stringMatching(/^video\/(webm|mp4)$/),
          },
        },
      },
      answer(videoQuestion.id, "signed_fixture_video"),
    ]);
    await deck.getByRole("button", { name: `Change: ${videoQuestion.prompt}` }).click();
    await deck.getByRole("button", { name: "Cancel" }).click();
    await expect(deck.getByRole("heading", { name: "Video shared" })).toBeFocused();
    expect(await insightRequests(request)).toHaveLength(2);
  });

  test("switching tabs releases the devices and keeps the recorded answer private until shared", async ({ page, request }) => {
    const clip = Buffer.from(await promptClip(page));
    await page.route(videoQuestion.prompt_video_url, (route) =>
      route.fulfill({ contentType: "video/webm", body: clip })
    );
    const uploads = await captureUploads(page, "video");

    const deck = await apply(page, "video-token");
    await expectPauseOnHide(page, deck.getByLabel("Video from the hiring team"));
    await deck.getByRole("button", { name: "Record video" }).click();
    const camera = deck.getByLabel("Camera preview");
    await expectCameraFrames(camera);
    const stream = await camera.evaluateHandle((video: HTMLVideoElement) => video.srcObject as MediaStream);
    await deck.getByRole("button", { name: "Start recording" }).click();
    const startTime = await camera.evaluate((video: HTMLVideoElement) => video.currentTime);
    await expect(deck.getByText("0:01", { exact: true })).toBeVisible();
    await expectCameraFrames(camera, startTime + 1);
    await switchTabs(page, stream);

    const preview = deck.getByLabel("Your recording");
    const draft = await expectRecordedTake(preview);
    await expectPauseOnHide(page, preview);
    await deck.getByRole("button", { name: "Retake" }).click();
    const retake = await camera.evaluateHandle((video: HTMLVideoElement) => video.srcObject as MediaStream);
    await switchTabs(page, retake);
    await expect(preview).toHaveAttribute("src", draft!);

    // Permission may arrive after the applicant has already left the tab.
    const permission = await page.evaluateHandle(async () => {
      const devices = navigator.mediaDevices;
      const stream = await devices.getUserMedia({ video: true, audio: true });
      const grant = Promise.withResolvers<MediaStream>();
      devices.getUserMedia = () => grant.promise;
      return { stream, allow: () => grant.resolve(stream) };
    });
    await deck.getByRole("button", { name: "Retake" }).click();
    await expect(deck.getByText(/Waiting for camera/)).toBeVisible();
    await switchTabs(page);
    await permission.evaluate((p) => p.allow());
    await expect.poll(() => permission.evaluate((p) => p.stream.getTracks().map((t) => t.readyState))).toEqual(["ended", "ended"]);
    await expect(preview).toHaveAttribute("src", draft!);
    const reviewed = await preview.evaluate(async (video: HTMLVideoElement) => {
      const bytes = await (await fetch(video.src)).arrayBuffer();
      return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
    });
    expect(await insightRequests(request)).toEqual([]);
    expect(uploads).toHaveLength(0);
    await deck.getByRole("button", { name: "Share video" }).click();
    await expect(deck.getByRole("heading", { name: "Video shared" })).toBeFocused();
    expect(uploads).toHaveLength(1);
    expect(createHash("sha256").update(uploads[0]).digest()).toEqual(Buffer.from(reviewed));
    expect(await insightRequests(request)).toHaveLength(2);
  });

  test("skipping with the camera open releases it and keeps the submitted application", async ({ page, request }) => {
    const deck = await apply(page, "video-token");
    await deck.getByRole("button", { name: "Record video" }).click();
    const camera = deck.getByLabel("Camera preview");
    const stream = await camera.evaluateHandle((video: HTMLVideoElement) => video.srcObject as MediaStream);
    await deck.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(deck.getByText("Your application is complete as it is.")).toBeVisible();
    await capture(page, "skipped");
    await expect.poll(() => stream.evaluate((s) => s.getTracks().map((t) => t.readyState))).toEqual(["ended", "ended"]);
    await deck.getByRole("button", { name: "Add video" }).press("Enter");
    await expect(deck.getByRole("heading", { name: videoQuestion.prompt })).toBeFocused();
    await deck.getByRole("button", { name: "Cancel" }).press("Enter");
    await expect(deck.getByRole("heading", { name: "Video skipped" })).toBeFocused();
    expect(await insightRequests(request)).toEqual([]);
  });
});
