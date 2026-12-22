'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Download, GripVertical, Play, Save, Square } from 'lucide-react';
import { motion } from 'motion/react';
import type { DirectoryHandleLike } from '@/types/sample';
import {
  extractWaveformPeaks,
  sliceWavBlob,
  verifyFolderPermission,
} from '@/utils/audioToWav';

interface SampleCardProps {
  wavBlob: Blob;
  filename: string;
  variationLabel?: string;
  flFolderHandle: DirectoryHandleLike | null;
  onLinkFolder: () => Promise<DirectoryHandleLike | null>;
  onSaved?: (filename: string) => void;
}

export function SampleCard({
  wavBlob,
  filename,
  variationLabel,
  flFolderHandle,
  onLinkFolder,
  onSaved,
}: SampleCardProps) {
  const [trimmedBlob, setTrimmedBlob] = useState<Blob | null>(null);
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [peaks, setPeaks] = useState<number[]>([]);
  const [fullDuration, setFullDuration] = useState<number>(0);
  const [startTrim, setStartTrim] = useState<number>(0);
  const [endTrim, setEndTrim] = useState<number>(100);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [savedStatus, setSavedStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const startId = useId();
  const endId = useId();

  const effectiveBlob = startTrim === 0 && endTrim === 100 ? wavBlob : trimmedBlob ?? wavBlob;

  useEffect(() => {
    let cancelled = false;
    extractWaveformPeaks(wavBlob, 120)
      .then(({ peaks: computed, duration }) => {
        if (!cancelled) {
          setPeaks(computed);
          setFullDuration(duration);
        }
      })
      .catch((err) => {
        console.error('Failed to extract sample card peaks:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [wavBlob]);

  useEffect(() => {
    if (startTrim === 0 && endTrim === 100) {
      return;
    }

    let cancelled = false;
    sliceWavBlob(wavBlob, startTrim / 100, endTrim / 100)
      .then((sliced) => {
        if (!cancelled) setTrimmedBlob(sliced);
      })
      .catch((err) => {
        console.error('Failed to slice WAV:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [wavBlob, startTrim, endTrim]);

  useEffect(() => {
    let cancelled = false;
    const url = URL.createObjectURL(effectiveBlob);
    Promise.resolve().then(() => {
      if (!cancelled) {
        setBlobUrl(url);
        setIsPlaying(false);
      }
    });
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [effectiveBlob]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || peaks.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);

    const barWidth = width / peaks.length;
    peaks.forEach((peak, idx) => {
      const pct = (idx / peaks.length) * 100;
      const inSelection = pct >= startTrim && pct <= endTrim;
      ctx.fillStyle = inSelection ? '#f97316' : '#2e323d';
      const barHeight = Math.max(4, peak * (height - 8));
      const y = (height - barHeight) / 2;
      ctx.fillRect(idx * barWidth + 1, y, Math.max(1, barWidth - 2), barHeight);
    });

    ctx.fillStyle = '#fdba74';
    const startX = Math.max(0, Math.min(width - 2, (startTrim / 100) * width));
    const endX = Math.max(0, Math.min(width - 2, (endTrim / 100) * width));
    ctx.fillRect(startX, 0, 2, height);
    ctx.fillRect(endX, 0, 2, height);
  }, [peaks, startTrim, endTrim]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.currentTime = 0;
      try {
        await audio.play();
        setIsPlaying(true);
      } catch (err) {
        console.error('Card playback error:', err);
      }
    }
  };

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    if (!blobUrl) return;
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('DownloadURL', `audio/wav:${filename}:${blobUrl}`);
  };

  const handleSaveToFL = async () => {
    setSavedStatus('saving');
    try {
      const handle = flFolderHandle ?? (await onLinkFolder());
      if (!handle) {
        setSavedStatus('idle');
        return;
      }
      const allowed = await verifyFolderPermission(handle);
      if (!allowed) {
        setSavedStatus('error');
        setTimeout(() => setSavedStatus('idle'), 2500);
        return;
      }
      const fileHandle = await handle.getFileHandle(filename, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(effectiveBlob);
      await writable.close();
      setSavedStatus('saved');
      onSaved?.(filename);
      setTimeout(() => setSavedStatus('idle'), 2500);
    } catch (err) {
      console.error('Failed to write WAV to FL folder:', err);
      setSavedStatus('error');
      setTimeout(() => setSavedStatus('idle'), 2500);
    }
  };

  const croppedDuration = fullDuration * ((endTrim - startTrim) / 100);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
    >
      <div
        draggable
        onDragStart={handleDragStart}
        className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-foreground cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <GripVertical className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
            <span className="font-mono text-xs font-medium text-foreground truncate">
              {filename}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground shrink-0 tabular-nums">
            {variationLabel && (
              <>
                <span className="font-medium text-primary">{variationLabel}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="font-mono">{croppedDuration.toFixed(2)}s</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">Drag to FL Playlist</span>
          </div>
        </div>

        {/* Waveform + Play Trigger */}
        <div className="flex items-center gap-3 rounded-lg border border-border bg-well p-2">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? `Stop ${filename}` : `Play ${filename}`}
            className="h-11 w-11 shrink-0 rounded-lg bg-muted hover:bg-muted/80 flex items-center justify-center text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {isPlaying ? <Square className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
          </button>
          <canvas ref={canvasRef} width={520} height={48} className="w-full h-12" />
          {blobUrl && (
            <audio
              ref={audioRef}
              src={blobUrl}
              loop
              onEnded={() => setIsPlaying(false)}
            />
          )}
        </div>

        {/* Start / End Crop Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-muted-foreground">
          <label htmlFor={startId} className="flex items-center gap-2.5 min-h-[44px]">
            <span className="w-20 shrink-0 font-mono tabular-nums">Start {startTrim}%</span>
            <input
              id={startId}
              type="range"
              min={0}
              max={Math.max(0, endTrim - 2)}
              value={startTrim}
              onChange={(e) => setStartTrim(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </label>
          <label htmlFor={endId} className="flex items-center gap-2.5 min-h-[44px]">
            <span className="w-20 shrink-0 font-mono tabular-nums">End {endTrim}%</span>
            <input
              id={endId}
              type="range"
              min={Math.min(100, startTrim + 2)}
              max={100}
              value={endTrim}
              onChange={(e) => setEndTrim(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </label>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSaveToFL}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground whitespace-nowrap transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Save className="h-3.5 w-3.5" />
            {savedStatus === 'saving'
              ? 'Saving...'
              : savedStatus === 'saved'
              ? 'Saved to FL Browser'
              : savedStatus === 'error'
              ? 'Permission Denied'
              : flFolderHandle
              ? 'Save to FL Folder'
              : 'Link FL Folder & Save'}
          </button>

          {blobUrl && (
            <a
              href={blobUrl}
              download={filename}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-muted px-4 py-2 text-xs font-medium text-foreground whitespace-nowrap transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Download className="h-3.5 w-3.5" />
              Download WAV
            </a>
          )}
        </div>
      </div>
    </motion.div>
  );
}
