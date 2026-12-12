"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { putWithProgress } from "@/components/file-upload";
import { formatBytes } from "@/lib/format";
import type { InsightQuestion } from "@/lib/kit";
import { md5Base64 } from "@/lib/md5";
import { createFileUpload } from "@/lib/upload-actions";
import { VIDEO_CONSTRAINTS } from "@/lib/upload-rules";
import { answerInsight, type InsightAnswerState } from "./actions";

const button =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-wait disabled:opacity-60";
const primary = `${button} bg-indigo-600 text-white hover:bg-indigo-700`;
const secondary = `${button} border border-zinc-400 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`;
const frame = "w-full max-h-[min(34svh,20rem)] rounded-lg bg-zinc-950 object-contain";
const hint = "text-center text-[0.8125rem] leading-5 text-pretty text-zinc-600 dark:text-zinc-400";

function CameraIcon() {
  return (
    <svg aria-hidden="true" className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="5" width="14" height="14" rx="3" />
      <path d="M16 10l6-4v12l-6-4" strokeLinejoin="round" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg aria-hidden="true" className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 16V3m-6 6 6-6 6 6M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function VideoLabel() {
  return <span className="flex items-center gap-2 text-sm font-semibold"><CameraIcon /> Optional video</span>;
}

function clockTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export async function shareVideo(
  applicationId: string,
  id: string,
  file: File,
  onProgress: (percent: number) => void
): Promise<InsightAnswerState> {
  const upload = await createFileUpload({ kind: "insight_video", applicationId, id }, {
    filename: file.name,
    content_type: file.type,
    byte_size: file.size,
    checksum: md5Base64(await file.arrayBuffer()),
  });
  if (!upload.ok) {
    if (upload.code === "insights_closed") return { status: "closed" };
    if (upload.code === "not_askable") return { status: "not_askable" };
    return { status: "failed", message: upload.error };
  }
  await putWithProgress(upload.url, upload.headers, file, onProgress);
  return answerInsight(applicationId, id, upload.signedId);
}

function PromptVideo({ src, player }: { src: string; player: React.RefObject<HTMLVideoElement | null> }) {
  const [offerSound, setOfferSound] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const video = player.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let started = false;
    let visible = false;
    const autoplay = () => {
      if (started || !visible || document.hidden) return;
      started = true;
      video.play().catch((error) => {
        if (!video.isConnected || document.hidden || !visible || error.name !== "NotAllowedError") return;
        video.muted = true;
        setOfferSound(true);
        void video.play().catch(() => {}); // The native controls still work.
      });
    };
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.5;
      if (visible) autoplay();
      else video.pause();
    }, { threshold: 0.5 });
    visibility.observe(video);
    document.addEventListener("visibilitychange", autoplay);
    return () => {
      document.removeEventListener("visibilitychange", autoplay);
      visibility.disconnect();
      video.pause();
    };
  }, [player]);

  if (unavailable) return null;
  return (
    <div className="relative">
      <video
        ref={player}
        aria-label="Video from the hiring team"
        className={frame}
        src={src}
        controls
        playsInline
        preload="metadata"
        onError={() => setUnavailable(true)}
        onVolumeChange={(event) => { if (!event.currentTarget.muted) setOfferSound(false); }}
      />
      {offerSound && (
        <button
          type="button"
          className={`${button} absolute top-2 left-2 bg-black/75 px-3 text-white focus-visible:outline-white`}
          onClick={() => {
            const video = player.current!;
            video.currentTime = 0;
            video.muted = false;
            void video.play().catch(() => {});
          }}
        >
          <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Play with sound
        </button>
      )}
    </div>
  );
}

function stopRecording(recorder: MediaRecorder | null) {
  if (!recorder) return;
  // The final chunk and stop event arrive asynchronously, even after the
  // devices have been released. Keep both handlers until the take is ready.
  if (recorder.state === "recording") recorder.stop();
  recorder.stream.getTracks().forEach((track) => track.stop());
}

function release(recorder: MediaRecorder) {
  recorder.onstop = recorder.onerror = recorder.ondataavailable = null;
  stopRecording(recorder);
}

export function VideoAnswer({
  card, headingId, headingRef, counterId, hiringTeam, pending, progress, editing, onShare, onSkip, onStop,
}: {
  card: InsightQuestion;
  headingId: string;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  counterId?: string;
  hiringTeam: string;
  pending: boolean;
  progress: number;
  editing: boolean;
  onShare: (file: File) => void;
  onSkip: () => void;
  onStop?: () => void;
}) {
  const limit = card.max_duration_seconds ?? 90;
  const maxBytes = card.max_bytes ?? VIDEO_CONSTRAINTS.max_byte_size;
  const mimeType = typeof window !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function"
    ? VIDEO_CONSTRAINTS.content_types.find((type) => window.MediaRecorder?.isTypeSupported?.(type))
    : undefined;
  const [stage, setStage] = useState<"intro" | "opening" | "ready" | "recording" | "preview">("intro");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [take, setTake] = useState<{ file: File; url: string; recorded: boolean } | null>(null);
  const [playable, setPlayable] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const recordButton = useRef<HTMLButtonElement>(null);
  const camera = useRef<MediaRecorder | null>(null);
  const attempt = useRef<symbol | null>(null);

  const hide = useEffectEvent(() => {
    player.current?.pause();
    attempt.current = null; // Ignore a pending grant, even after returning to the tab.
    stopRecording(camera.current);
    if (stage === "opening" || stage === "ready") setStage(take ? "preview" : "intro");
  });

  useEffect(() => {
    function visibilityChanged() {
      if (document.hidden) hide();
    }
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("pagehide", hide);
    return () => {
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("pagehide", hide);
      attempt.current = null;
      if (camera.current) release(camera.current);
    };
  }, []);

  useEffect(() => () => {
    if (take) URL.revokeObjectURL(take.url);
  }, [take]);

  // Each camera step replaces the button that had focus. A new file also needs
  // to announce the review step, even when replacing a previous draft.
  useEffect(() => {
    if (stage === "preview") headingRef.current?.focus();
    else if (stage !== "intro" || attempt.current) recordButton.current?.focus();
  }, [stage, take, headingRef]);

  useEffect(() => {
    if (stage !== "recording") return;
    const start = performance.now();
    const clock = window.setInterval(() => setSeconds(Math.floor((performance.now() - start) / 1000)), 250);
    const recorder = camera.current;
    const stop = window.setTimeout(() => stopRecording(recorder), limit * 1000);
    return () => {
      clearInterval(clock);
      clearTimeout(stop);
    };
  }, [stage, limit]);

  async function openCamera() {
    if (!mimeType || document.hidden) return;
    player.current?.pause();
    setError("");
    const request = Symbol();
    attempt.current = request;
    setStage("opening");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user" } });
      if (request !== attempt.current || document.hidden) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      camera.current = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 96_000 });
      setStage("ready");
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (request !== attempt.current) return;
      setStage(take ? "preview" : "intro");
      setError("Allow camera and microphone access to record, choose a file or skip this question.");
    }
  }

  function preview(blob: Blob, recorded: boolean) {
    const type = blob.type.split(";")[0].trim().toLowerCase();
    if (!VIDEO_CONSTRAINTS.content_types.includes(type) || !blob.size || blob.size > maxBytes) {
      setError(`Choose an MP4 or WebM video up to ${formatBytes(maxBytes)}.`);
      setStage(take ? "preview" : "intro");
      return;
    }
    // Use a neutral name and the bare media type, without MediaRecorder's codec suffix.
    const file = new File([blob], type === "video/mp4" ? "answer.mp4" : "answer.webm", { type });
    setError("");
    setPlayable(false);
    setTake({ file, recorded, url: URL.createObjectURL(file) });
    setStage("preview");
  }

  function record() {
    const recorder = camera.current!;
    const parts: Blob[] = [];
    function failed(message: string) {
      release(recorder);
      setError(message);
      setStage(take ? "preview" : "intro");
    }
    recorder.ondataavailable = ({ data }) => parts.push(data);
    recorder.onerror = () => failed("We couldn’t record that take. Try again or skip this question.");
    recorder.onstop = () => {
      release(recorder);
      preview(new Blob(parts, { type: recorder.mimeType }), true);
    };
    try {
      recorder.start();
      setSeconds(0);
      setStage("recording");
    } catch {
      failed("We couldn’t start recording. Try again or skip this question.");
    }
  }

  function chooseFile() {
    player.current?.pause();
    picker.current?.click();
  }

  return (
    <div className="space-y-2.5 sm:space-y-3">
      <div className="flex items-center justify-between gap-2">
        <VideoLabel />
        <button
          type="button"
          className={`${button} -mr-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800`}
          disabled={pending}
          onClick={onSkip}
        >
          {editing ? "Cancel" : "Skip"}
        </button>
      </div>
      <h3
        ref={headingRef}
        id={headingId}
        tabIndex={-1}
        aria-describedby={counterId}
        className="pb-1 text-[1.375rem] leading-tight font-bold tracking-tight text-balance [overflow-wrap:anywhere] outline-none sm:text-2xl"
      >
        {stage === "preview" ? "Review your video" : card.prompt}
      </h3>
      <input
        ref={picker}
        type="file"
        hidden
        accept={VIDEO_CONSTRAINTS.content_types.join(",")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) preview(file, false);
          event.target.value = "";
        }}
      />
      {stage === "intro" && (
        <>
          {card.prompt_video_url && <PromptVideo src={card.prompt_video_url} player={player} />}
          <p className={hint}>{limit} seconds max · MP4 or WebM · {formatBytes(maxBytes)}</p>
          <div className={mimeType ? "grid gap-2 sm:grid-cols-2" : "grid"}>
            {mimeType && (
              <button type="button" ref={recordButton} className={primary} onClick={openCamera}>
                <CameraIcon /> Record video
              </button>
            )}
            <button type="button" className={mimeType ? secondary : primary} onClick={chooseFile}>
              <UploadIcon /> Upload video
            </button>
          </div>
          <p className={`${hint} flex items-center justify-center gap-1.5`}>
            <svg aria-hidden="true" className="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="5" y="10" width="14" height="11" rx="2" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
            </svg>
            Only shared when you send it.
          </p>
        </>
      )}
      {stage === "opening" && <p role="status" className={hint}>Waiting for camera and microphone access…</p>}
      {(stage === "ready" || stage === "recording") && (
        <>
          <div className="relative">
            <video
              aria-label="Camera preview"
              ref={(video) => {
                if (video && !video.srcObject) video.srcObject = camera.current!.stream;
              }}
              className={`${frame} -scale-x-100`}
              autoPlay
              playsInline
              muted
            />
            {stage === "recording" && (
              <div role="timer" className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-1 text-sm font-medium text-white tabular-nums">
                <span aria-hidden="true" className="size-2.5 rounded-full bg-red-500" />
                <span>{clockTime(seconds)}</span> / {clockTime(limit)}
              </div>
            )}
          </div>
          {stage === "ready" ? (
            <>
              <p className={hint}>Camera and mic ready · {limit} seconds max</p>
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <button type="button" ref={recordButton} className={primary} onClick={record}>
                  <span aria-hidden="true" className="size-3 rounded-full bg-white" />
                  Start recording
                </button>
                <button type="button" className={`${secondary} px-4`} onClick={() => {
                  if (camera.current) release(camera.current);
                  setStage(take ? "preview" : "intro");
                }}>Back</button>
              </div>
            </>
          ) : (
            <button type="button" ref={recordButton} className={`${primary} w-full`} onClick={() => stopRecording(camera.current)}>
              <span aria-hidden="true" className="size-3 rounded-xs bg-white" />
              Stop recording
            </button>
          )}
        </>
      )}
      {stage === "preview" && take && (
        <>
          <video
            ref={player}
            aria-label="Your recording"
            src={take.url}
            className={frame}
            controls
            playsInline
            preload="auto"
            onLoadedMetadata={({ currentTarget: video }) => {
              if (Number.isFinite(video.duration) && video.duration > limit + 0.5) {
                setError(`Choose a video up to ${limit} seconds long.`);
              } else if (video.videoWidth > 0) {
                setPlayable(true);
              } else {
                setError("Choose a video with a picture.");
              }
            }}
            onError={() => {
              setPlayable(false);
              setError("This video can’t play here. Choose another video.");
            }}
          />
          <p className={hint} role="status">
            {pending ? `Sharing video… ${progress}%` : `Private until you share with ${hiringTeam}.`}
          </p>
          <button type="button" className={`${primary} w-full`} disabled={pending || !playable} onClick={() => onShare(take.file)}>
            Share video
          </button>
          <div className="grid auto-cols-fr grid-flow-col gap-2 max-[22rem]:[&_svg]:hidden">
            <button
              type="button"
              className={secondary}
              disabled={pending}
              onClick={take.recorded ? openCamera : chooseFile}
            >
              {take.recorded ? (
                <>
                  <svg aria-hidden="true" className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M3 5v6h6M3 11a9 9 0 1 1 2.5 7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Retake
                </>
              ) : <><UploadIcon /> Change file</>}
            </button>
            {mimeType && (
              <button
                type="button"
                className={secondary}
                disabled={pending}
                onClick={take.recorded ? chooseFile : openCamera}
              >
                {take.recorded ? <><UploadIcon /> Upload video</> : <><CameraIcon /> Record video</>}
              </button>
            )}
          </div>
        </>
      )}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {onStop && <button type="button" className={button} disabled={pending} onClick={onStop}>Stop here</button>}
    </div>
  );
}
