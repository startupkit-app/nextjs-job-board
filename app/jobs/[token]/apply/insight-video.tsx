"use client";

import { useEffect, useRef, useState } from "react";
import { putWithProgress } from "@/components/file-upload";
import { formatBytes } from "@/lib/format";
import type { InsightQuestion } from "@/lib/kit";
import { md5Base64 } from "@/lib/md5";
import { createFileUpload } from "@/lib/upload-actions";
import { VIDEO_CONSTRAINTS } from "@/lib/upload-rules";
import { answerInsight, type InsightAnswerState } from "./actions";

const button =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-wait disabled:opacity-60";
const primary = `${button} bg-indigo-600 text-white hover:bg-indigo-700`;
const secondary = `${button} border border-zinc-400 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800`;
const frame = "w-full max-h-[min(46svh,24rem)] rounded-lg bg-zinc-950 object-contain";
const hint = "text-center text-sm leading-5 text-zinc-600 dark:text-zinc-400";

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

function PromptVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [offerSound, setOfferSound] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let started = false;
    const visibility = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < 0.5) {
        video.pause();
      } else if (!started) {
        started = true;
        video.play().catch((error) => {
          if (!video.isConnected || error.name !== "NotAllowedError") return;
          video.muted = true;
          setOfferSound(true);
          void video.play().catch(() => {}); // The native controls still work.
        });
      }
    }, { threshold: 0.5 });
    visibility.observe(video);
    return () => {
      visibility.disconnect();
      video.pause();
    };
  }, []);

  if (unavailable) return null;
  return (
    <div className="relative">
      <video
        ref={ref}
        aria-label="Video from the hiring team"
        className={`${frame} max-sm:max-h-56`}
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
          className={`${button} absolute top-2 left-1/2 -translate-x-1/2 bg-black/80 whitespace-nowrap text-white`}
          onClick={() => {
            const video = ref.current!;
            video.currentTime = 0;
            video.muted = false;
            void video.play().catch(() => {});
          }}
        >
          Play with sound
        </button>
      )}
    </div>
  );
}

function release(recorder: MediaRecorder) {
  recorder.onstop = null;
  recorder.onerror = null;
  if (recorder.state === "recording") recorder.stop();
  recorder.stream.getTracks().forEach((track) => track.stop());
}

export function VideoAnswer({
  card, pending, progress, editing, onShare, onSkip, onStop,
}: {
  card: InsightQuestion;
  pending: boolean;
  progress: number;
  editing: boolean;
  onShare: (file: File) => void;
  onSkip?: () => void;
  onStop?: () => void;
}) {
  const limit = card.max_duration_seconds ?? 90;
  const maxBytes = card.max_bytes ?? VIDEO_CONSTRAINTS.max_byte_size;
  const [stage, setStage] = useState<"intro" | "opening" | "ready" | "recording" | "preview">("intro");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [take, setTake] = useState<{ file: File; url: string; recorded: boolean } | null>(null);
  const [playable, setPlayable] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<MediaRecorder | null>(null);
  const attempt = useRef(0);

  useEffect(() => {
    function close() {
      attempt.current++;
      if (camera.current) release(camera.current);
    }
    function hide() {
      close();
      setStage((current) => current === "preview" ? "preview" : "intro");
    }
    window.addEventListener("pagehide", hide);
    return () => {
      window.removeEventListener("pagehide", hide);
      close();
    };
  }, []);

  useEffect(() => () => {
    if (take) URL.revokeObjectURL(take.url);
  }, [take]);

  useEffect(() => {
    if (stage !== "recording") return;
    const start = performance.now();
    const clock = window.setInterval(() => setSeconds(Math.floor((performance.now() - start) / 1000)), 250);
    const stop = window.setTimeout(() => camera.current?.stop(), limit * 1000);
    return () => {
      clearInterval(clock);
      clearTimeout(stop);
    };
  }, [stage, limit]);

  async function openCamera() {
    setError("");
    const mimeType = VIDEO_CONSTRAINTS.content_types.find((type) => window.MediaRecorder?.isTypeSupported(type));
    if (!mimeType || !navigator.mediaDevices?.getUserMedia) {
      setError("This browser can’t record video. You can skip this question.");
      return;
    }
    const request = ++attempt.current;
    setStage("opening");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user" } });
      if (request !== attempt.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      camera.current = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 96_000 });
      setTake(null);
      setStage("ready");
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (request !== attempt.current) return;
      setStage(take ? "preview" : "intro");
      setError("Allow camera and microphone access to record, or skip this question.");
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
      setStage("intro");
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

  const skip = onSkip && (
    <button type="button" className={stage === "preview" ? secondary : button} disabled={pending} onClick={onSkip}>
      {editing ? "Cancel" : "Skip"}
    </button>
  );

  return (
    <div className="mt-3 space-y-2 sm:mt-4 sm:space-y-3">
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
          {card.prompt_video_url && <PromptVideo src={card.prompt_video_url} />}
          <p className={hint}>Up to {limit} seconds · MP4 or WebM · {formatBytes(maxBytes)} max</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className={primary} onClick={openCamera}>
              <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="5" width="14" height="14" rx="3" />
                <path d="M16 10l6-4v12l-6-4" strokeLinejoin="round" />
              </svg>
              Record video
            </button>
            <button type="button" className={secondary} onClick={() => picker.current?.click()}>
              <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 16V3m-6 6 6-6 6 6M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Upload video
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
          {stage === "ready" ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" className={primary} onClick={record}>Start recording</button>
              <button type="button" className={secondary} onClick={() => {
                if (camera.current) release(camera.current);
                setStage("intro");
              }}>Back</button>
            </div>
          ) : (
            <button type="button" className={`${button} w-full bg-red-700 text-white`} onClick={() => camera.current?.stop()}>
              Stop recording
              <span role="timer" className="font-medium tabular-nums">
                {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
              </span>
            </button>
          )}
        </>
      )}
      {stage === "preview" && take && (
        <>
          <video
            aria-label="Your recording"
            src={take.url}
            className={frame}
            controls
            playsInline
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
            {pending ? `Sharing video… ${progress}%` : "Only you can see this video until you share it."}
          </p>
          <button type="button" className={`${primary} w-full`} disabled={pending || !playable} onClick={() => onShare(take.file)}>
            Share video
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={secondary}
              disabled={pending}
              onClick={take.recorded ? openCamera : () => picker.current?.click()}
            >
              {take.recorded ? "Retake" : "Change file"}
            </button>
            {skip ?? (
              <button
                type="button"
                className={secondary}
                disabled={pending}
                onClick={take.recorded ? () => picker.current?.click() : openCamera}
              >
                {take.recorded ? "Upload video" : "Record video"}
              </button>
            )}
          </div>
        </>
      )}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {((stage !== "preview" && skip) || onStop) && (
        <div className="flex items-center justify-center gap-2">
          {onStop && <button type="button" className={button} disabled={pending} onClick={onStop}>Stop here</button>}
          {stage !== "preview" && skip}
        </div>
      )}
    </div>
  );
}
