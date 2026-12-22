'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileAudio,
  Pause,
  Play,
  Repeat,
  Save,
  Upload,
} from 'lucide-react';
import type { DirectoryHandleLike, GeneratedSample } from '@/types/sample';
import { extractWaveformPeaks } from '@/utils/audioToWav';

interface WaveformPlayerProps {
  sample: GeneratedSample | null;
  isGenerating: boolean;
  loopPreview: boolean;
  onToggleLoop: () => void;
  flFolderHandle: DirectoryHandleLike | null;
  onSaveSample: (blob: Blob, filename: string) => Promise<void>;
  onLoadLocalFile: (file: File) => Promise<void>;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00.00s';
  return `${sec.toFixed(2).padStart(5, '0')}s`;
}

function ActiveWaveformScope({
  sample,
  loopPreview,
  onToggleLoop,
  flFolderHandle,
  onSaveSample,
  onLoadLocalFile,
}: {
  sample: GeneratedSample;
  loopPreview: boolean;
  onToggleLoop: () => void;
  flFolderHandle: DirectoryHandleLike | null;
  onSaveSample: (blob: Blob, filename: string) => Promise<void>;
  onLoadLocalFile: (file: File) => Promise<void>;
}) {
  const [peaks, setPeaks] = useState<number[]>([]);
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [durationSec, setDurationSec] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timecodeRef = useRef<HTMLSpanElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const progressRef = useRef<number>(0);

  useEffect(() => {
    let cancelled = false;
    const url = URL.createObjectURL(sample.wavBlob);

    Promise.resolve().then(() => {
      if (!cancelled) {
        setBlobUrl(url);
      }
    });

    extractWaveformPeaks(sample.wavBlob, 144)
      .then(({ peaks: extracted, duration }) => {
        if (!cancelled) {
          setPeaks(extracted);
          setDurationSec(duration);
          if (timecodeRef.current) {
            timecodeRef.current.textContent = `00.00s / ${formatSeconds(duration)}`;
          }
        }
      })
      .catch((err) => {
        console.error('Waveform peak extraction failed:', err);
      });

    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [sample]);

  const drawWaveform = React.useCallback(
    (progressRatio: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const targetWidth = Math.max(1, Math.floor(rect.width * dpr));
      const targetHeight = Math.max(1, Math.floor(rect.height * dpr));

      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }

      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      ctx.fillStyle = '#1f232b';
      ctx.fillRect(0, Math.floor(height / 2), width, Math.max(1, Math.floor(dpr)));

      if (peaks.length === 0) return;

      const slotWidth = width / peaks.length;
      const barWidth = Math.max(2 * dpr, slotWidth * 0.68);
      const playedIndex = progressRatio * peaks.length;

      peaks.forEach((peak, i) => {
        const barHeight = Math.max(4 * dpr, peak * (height - 16 * dpr));
        const x = i * slotWidth + (slotWidth - barWidth) / 2;
        const y = (height - barHeight) / 2;

        ctx.fillStyle = i <= playedIndex ? '#f97316' : '#3b404d';
        ctx.fillRect(x, y, barWidth, barHeight);
      });

      if (progressRatio > 0 && progressRatio < 1) {
        const cursorX = Math.round(progressRatio * width);
        ctx.fillStyle = '#fdba74';
        ctx.fillRect(cursorX, 4 * dpr, Math.max(2, Math.floor(1.5 * dpr)), height - 8 * dpr);
      }
    },
    [peaks]
  );

  useEffect(() => {
    drawWaveform(progressRef.current);
  }, [drawWaveform]);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const audio = audioRef.current;
      if (audio && audio.duration > 0) {
        const ratio = Math.min(1, Math.max(0, audio.currentTime / audio.duration));
        progressRef.current = ratio;
        drawWaveform(ratio);
        if (timecodeRef.current) {
          timecodeRef.current.textContent = `${formatSeconds(audio.currentTime)} / ${formatSeconds(
            audio.duration
          )}`;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, drawWaveform]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch (err) {
        console.error('Playback failed:', err);
      }
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const audio = audioRef.current;
    const canvas = canvasRef.current;
    if (!audio || !canvas || !audio.duration) return;

    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    progressRef.current = ratio;
    drawWaveform(ratio);
    if (timecodeRef.current) {
      timecodeRef.current.textContent = `${formatSeconds(audio.currentTime)} / ${formatSeconds(
        audio.duration
      )}`;
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await onLoadLocalFile(file);
    e.target.value = '';
  };

  return (
    <section
      id="workbench"
      aria-labelledby="workbench-heading"
      className="rounded-xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2
            id="workbench-heading"
            className="font-display text-base font-semibold tracking-tight text-foreground"
          >
            Waveform Workbench
          </h2>
          <p className="mt-1 text-xs font-mono text-muted-foreground tabular-nums truncate">
            {sample.filename} · {sample.bpm} BPM · {sample.musicalKey} · {sample.duration}s
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span
            ref={timecodeRef}
            className="font-mono text-xs text-muted-foreground tabular-nums"
          >
            00.00s / {formatSeconds(durationSec)}
          </span>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={handleFileChange}
            className="sr-only"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-muted px-3 py-2 text-xs font-medium text-foreground whitespace-nowrap transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Upload className="h-3.5 w-3.5 text-muted-foreground" />
            Load Audio
          </button>
        </div>
      </div>

      <div className="relative rounded-lg border border-border bg-well p-3 min-h-[152px] flex items-center justify-center">
        <canvas
          ref={canvasRef}
          onClick={handleSeek}
          aria-label="Interactive audio waveform scrubber"
          className="w-full h-[128px] cursor-pointer block"
        />

        {blobUrl && (
          <audio
            ref={audioRef}
            src={blobUrl}
            loop={loopPreview}
            onEnded={() => {
              if (!loopPreview) {
                setIsPlaying(false);
                progressRef.current = 0;
                drawWaveform(0);
                if (timecodeRef.current) {
                  timecodeRef.current.textContent = `00.00s / ${formatSeconds(durationSec)}`;
                }
              }
            }}
          />
        )}
      </div>

      <div className="mt-4 pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-muted px-4 py-2 text-xs font-semibold text-foreground whitespace-nowrap transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            aria-pressed={loopPreview}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              loopPreview
                ? 'border-primary/60 bg-primary/15 text-primary'
                : 'border-border bg-background text-muted-foreground hover:text-foreground'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            Loop
          </button>
        </div>

        <button
          type="button"
          onClick={() => void onSaveSample(sample.wavBlob, sample.filename)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground whitespace-nowrap transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {flFolderHandle ? <Save className="h-4 w-4" /> : <Download className="h-4 w-4" />}
          {flFolderHandle ? 'Save to FL Folder' : 'Download WAV'}
        </button>
      </div>
    </section>
  );
}

export function WaveformPlayer(props: WaveformPlayerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (props.sample) {
    return (
      <ActiveWaveformScope
        key={props.sample.id}
        sample={props.sample}
        loopPreview={props.loopPreview}
        onToggleLoop={props.onToggleLoop}
        flFolderHandle={props.flFolderHandle}
        onSaveSample={props.onSaveSample}
        onLoadLocalFile={props.onLoadLocalFile}
      />
    );
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await props.onLoadLocalFile(file);
    e.target.value = '';
  };

  return (
    <section
      id="workbench"
      aria-labelledby="workbench-heading"
      className="rounded-xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2
            id="workbench-heading"
            className="font-display text-base font-semibold tracking-tight text-foreground"
          >
            Waveform Workbench
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Synthesize a sample or load a local WAV file to inspect and export.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            00.00s / 00.00s
          </span>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={handleFileChange}
            className="sr-only"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-muted px-3 py-2 text-xs font-medium text-foreground whitespace-nowrap transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Upload className="h-3.5 w-3.5 text-muted-foreground" />
            Load Audio
          </button>
        </div>
      </div>

      <div className="relative rounded-lg border border-border bg-well p-3 min-h-[152px] flex items-center justify-center">
        {props.isGenerating ? (
          <div className="text-center py-6 px-4">
            <p className="text-sm font-medium text-foreground">Synthesizing 16-bit PCM WAV...</p>
            <p className="text-xs text-muted-foreground mt-1">
              Decoding studio audio buffer in browser.
            </p>
          </div>
        ) : (
          <div className="text-center py-6 px-4">
            <FileAudio className="h-7 w-7 mx-auto mb-2 text-muted-foreground opacity-60" />
            <p className="text-sm font-medium text-foreground">No active sample loaded</p>
            <p className="text-xs text-muted-foreground mt-1">
              Use the generator on the left or click Load Audio to inspect a WAV.
            </p>
          </div>
        )}
      </div>

      <div className="mt-4 pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-muted px-4 py-2 text-xs font-semibold text-foreground opacity-40 cursor-not-allowed whitespace-nowrap"
          >
            <Play className="h-4 w-4 fill-current" />
            Play
          </button>

          <button
            type="button"
            disabled
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-medium text-muted-foreground opacity-40 cursor-not-allowed whitespace-nowrap"
          >
            <Repeat className="h-3.5 w-3.5" />
            Loop
          </button>
        </div>

        <button
          type="button"
          disabled
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground opacity-40 cursor-not-allowed whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          Download WAV
        </button>
      </div>
    </section>
  );
}
