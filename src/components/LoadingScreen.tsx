"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { LoaderCircle } from "lucide-react";
import type { CaptionJobUpdate } from "@/utils/caption-job-client";

interface LoadingScreenProps {
  onContinueBrowsing?: () => void;
  job?: CaptionJobUpdate | null;
}
export interface LoadingScreenRef {
  completeProgress: () => void;
}

const LoadingScreen = forwardRef<LoadingScreenRef, LoadingScreenProps>(
  ({ onContinueBrowsing, job }, ref) => {
    const [progress, setProgress] = useState(0);
    const continueButton = useRef<HTMLButtonElement>(null);
    useImperativeHandle(ref, () => ({
      completeProgress: () => setProgress(100),
    }));
    useEffect(() => {
      const previousOverflow = document.body.style.overflow;
      const previousFocus = document.activeElement as HTMLElement | null;
      document.body.style.overflow = "hidden";
      continueButton.current?.focus();
      return () => {
        document.body.style.overflow = previousOverflow;
        if (previousFocus?.isConnected) previousFocus.focus();
      };
    }, []);
    const percentage = job?.progress.totalSteps
      ? Math.round(
          (job.progress.completedSteps / job.progress.totalSteps) * 100,
        )
      : progress;
    const waiting = !job || job.status === "queued";
    const title = !job
      ? "Preparing your photo"
      : job.status === "completed"
        ? "Loading your captions"
        : "Creating captions";
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="caption-loading-title"
        onKeyDown={(event) => {
          if (event.key === "Tab" && continueButton.current) {
            event.preventDefault();
            continueButton.current.focus();
          }
          if (event.key === "Escape") onContinueBrowsing?.();
        }}
      >
        <div className="w-full max-w-sm rounded-2xl border bg-card p-8 text-center shadow-sm">
          <LoaderCircle
            className="mx-auto mb-6 h-10 w-10 animate-spin text-primary"
            aria-hidden="true"
          />
          <h2 id="caption-loading-title" className="text-xl font-semibold">
            {title}
          </h2>
          <p
            className="mt-3 text-sm text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            {!job
              ? "Getting your photo ready…"
              : waiting
                ? "Your request is queued…"
                : `${job.progress.completedSteps} of ${job.progress.totalSteps} steps complete`}
          </p>
          <div
            className="mt-6 h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Caption generation progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={waiting ? undefined : percentage}
          >
            <div
              className={`h-full rounded-full bg-primary transition-all duration-300
              ${waiting ? "animate-pulse" : ""}`}
              style={{ width: waiting ? "25%" : `${percentage}%` }}
            />
          </div>
          {onContinueBrowsing && (
            <>
              <button
                ref={continueButton}
                onClick={onContinueBrowsing}
                className="mt-6 rounded-lg bg-primary px-5 py-3 text-sm font-medium
                  text-primary-foreground transition-colors hover:bg-primary/90
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
                  focus-visible:ring-offset-2"
              >
                Continue browsing
              </button>
              <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
                We will notify you when your captions are ready.
              </p>
            </>
          )}
        </div>
      </div>
    );
  },
);
LoadingScreen.displayName = "LoadingScreen";
export default LoadingScreen;
