'use client';

import React, { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FolderOpen,
  Loader2,
  Music,
  Repeat,
  Save,
  Sparkles,
  Terminal,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type {
  DirectoryHandleLike,
  GeneratedSample,
  SampleCategory,
} from '@/types/sample';
import {
  convertResponseToWavBlob,
  verifyFolderPermission,
} from '@/utils/audioToWav';
import {
  buildElevenLabsPrompt,
  MODE_PRESETS,
  MUSICAL_KEYS,
  VIBE_PRESETS,
} from '@/utils/enhancePrompt';
import { buildFlSampleFilename } from '@/utils/formatSampleName';
import { PWAInstallButton } from '@/components/PWAInstallButton';
import { SampleCard } from '@/components/SampleCard';
import { WaveformPlayer } from '@/components/WaveformPlayer';

const MODE_OPTIONS: Array<{
  id: SampleCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'one-shot', label: 'One-Shot', icon: Volume2 },
  { id: 'loop', label: 'Drums', icon: Repeat },
  { id: 'melody', label: 'Melody', icon: Music },
  { id: 'fx', label: 'FX', icon: Sparkles },
];

export function SampleStudio() {
  const [mode, setMode] = useState<SampleCategory>('one-shot');
  const [prompt, setPrompt] = useState(
    'Punchy analog 808 kick drum with heavy sub tail'
  );
  const [duration, setDuration] = useState<number>(2.0);
  const [isLoopingSeamless, setIsLoopingSeamless] = useState<boolean>(false);
  const [promptInfluence, setPromptInfluence] = useState<number>(0.35);

  const [vibePreset, setVibePreset] = useState<string>('');
  const [bpm, setBpm] = useState<number>(140);
  const [musicalKey, setMusicalKey] = useState<string>('Fmin');
  const [autoEnhance, setAutoEnhance] = useState<boolean>(true);
  const [batchCount, setBatchCount] = useState<1 | 3>(1);

  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [activeSample, setActiveSample] = useState<GeneratedSample | null>(null);
  const [generatedSamples, setGeneratedSamples] = useState<GeneratedSample[]>([]);
  const [history, setHistory] = useState<GeneratedSample[]>([]);
  const [loopPreview, setLoopPreview] = useState<boolean>(false);

  const [flFolderHandle, setFlFolderHandle] =
    useState<DirectoryHandleLike | null>(null);
  const [flFolderName, setFlFolderName] = useState<string | null>(null);

  const promptId = useId();
  const vibeId = useId();
  const bpmId = useId();
  const keyId = useId();
  const durationId = useId();
  const influenceId = useId();

  useEffect(() => {
    let cancelled = false;
    fetch('/api/generate', { method: 'GET' })
      .then((res) => res.json())
      .then((data: { configured?: boolean }) => {
        if (!cancelled) {
          setServerConfigured(Boolean(data.configured));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setServerConfigured(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const showStatus = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const handleModeChange = (newMode: SampleCategory) => {
    setMode(newMode);
    if (newMode === 'one-shot') {
      setDuration(1.5);
      setIsLoopingSeamless(false);
      setLoopPreview(false);
    } else if (newMode === 'loop') {
      setDuration(4.0);
      setIsLoopingSeamless(true);
      setLoopPreview(true);
    } else if (newMode === 'melody') {
      setDuration(8.0);
      setIsLoopingSeamless(true);
      setLoopPreview(true);
    } else {
      setDuration(3.0);
      setIsLoopingSeamless(false);
      setLoopPreview(false);
    }
  };

  const handleLinkFolder = async (): Promise<DirectoryHandleLike | null> => {
    setError(null);
    const win = window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryHandleLike>;
    };

    if (typeof win.showDirectoryPicker !== 'function') {
      setError(
        'Direct folder linking requires a Chromium desktop browser outside a restricted frame. Use Download WAV or drag cards directly into your DAW.'
      );
      return null;
    }

    try {
      const dirHandle = await win.showDirectoryPicker({ mode: 'readwrite' });
      setFlFolderHandle(dirHandle);
      setFlFolderName(dirHandle.name);
      showStatus(`Linked FL Studio folder: ${dirHandle.name}`);
      return dirHandle;
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e.name !== 'AbortError') {
        setError(`Could not link folder: ${e.message || 'Access denied.'}`);
      }
      return null;
    }
  };

  const saveWavFile = async (blob: Blob, filename: string) => {
    if (flFolderHandle) {
      try {
        const allowed = await verifyFolderPermission(flFolderHandle);
        if (allowed) {
          const fileHandle = await flFolderHandle.getFileHandle(filename, {
            create: true,
          });
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();
          showStatus(`Saved ${filename} to ${flFolderName || 'FL folder'}`);
          return;
        }
      } catch (err) {
        console.error('Direct folder write failed, falling back to browser download:', err);
      }
    }

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    showStatus(`Downloaded ${filename}`);
  };

  const handleLoadLocalFile = async (file: File) => {
    setError(null);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const { blob: wavBlob, duration: decodedDuration } =
        await convertResponseToWavBlob(arrayBuffer);
      const cleanStem = file.name.replace(/\.[^.]+$/, '');
      const filename = buildFlSampleFilename({
        prompt: cleanStem,
        bpm,
        musicalKey,
        category: mode,
      });

      const localSample: GeneratedSample = {
        id: `${Date.now()}-local`,
        prompt: cleanStem,
        enhancedPrompt: cleanStem,
        mode,
        bpm,
        musicalKey,
        duration: decodedDuration.toFixed(2),
        filename,
        wavBlob,
        loop: isLoopingSeamless,
        variationLabel: 'Local Import',
        createdAt: Date.now(),
      };

      setActiveSample(localSample);
      setGeneratedSamples((prev) => [localSample, ...prev]);
      setHistory((prev) => [localSample, ...prev].slice(0, 15));
      showStatus(`Loaded ${file.name} (${decodedDuration.toFixed(2)}s PCM WAV)`);
    } catch {
      setError('Could not decode audio file. Please choose a valid WAV, MP3, or OGG file.');
    }
  };

  const handleGenerate = async () => {
    setError(null);
    if (!prompt.trim()) {
      setError('Enter a sound prompt before generating.');
      return;
    }

    setIsGenerating(true);
    const finalPrompt = autoEnhance
      ? buildElevenLabsPrompt({
          rawPrompt: prompt,
          category: mode,
          bpm,
          musicalKey,
          vibePreset,
        })
      : prompt.trim();

    try {
      const requests = Array.from({ length: batchCount }, async (_, index) => {
        const res = await fetch('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: finalPrompt,
            mode,
            duration,
            promptInfluence,
            loop: isLoopingSeamless,
          }),
        });

        if (!res.ok) {
          let detail = `Generation failed (${res.status})`;
          try {
            const errJson = (await res.json()) as { error?: string };
            if (errJson.error) detail = errJson.error;
          } catch {
            // Keep HTTP status fallback
          }
          throw new Error(detail);
        }

        const arrayBuffer = await res.arrayBuffer();
        const { blob: wavBlob, duration: decodedDuration } =
          await convertResponseToWavBlob(arrayBuffer);
        const baseName = buildFlSampleFilename({
          prompt,
          bpm,
          musicalKey,
          category: mode,
        });
        const filename =
          batchCount > 1 ? baseName.replace('.wav', `_v${index + 1}.wav`) : baseName;

        const sample: GeneratedSample = {
          id: `${Date.now()}-${index}`,
          prompt: prompt.trim(),
          enhancedPrompt: finalPrompt,
          mode,
          bpm,
          musicalKey,
          duration: decodedDuration.toFixed(2),
          filename,
          wavBlob,
          loop: isLoopingSeamless,
          variationLabel: batchCount > 1 ? `Take ${index + 1}` : undefined,
          createdAt: Date.now(),
        };
        return sample;
      });

      const results = await Promise.allSettled(requests);
      const succeeded = results
        .filter((r): r is PromiseFulfilledResult<GeneratedSample> => r.status === 'fulfilled')
        .map((r) => r.value);

      if (succeeded.length === 0) {
        const firstFailure = results.find(
          (r): r is PromiseRejectedResult => r.status === 'rejected'
        );
        setError(
          firstFailure?.reason instanceof Error
            ? firstFailure.reason.message
            : 'Audio generation failed. Verify server credentials and try again.'
        );
      } else {
        const first = succeeded[0];
        setActiveSample(first);
        setGeneratedSamples((prev) => [...succeeded, ...prev]);
        setHistory((prev) => [...succeeded, ...prev].slice(0, 15));
        setServerConfigured(true);
        showStatus(
          batchCount > 1
            ? `Generated ${succeeded.length} variations ready to trim and drag`
            : `Generated ${first.duration}s 16-bit PCM WAV sample`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected generation error.');
    } finally {
      setIsGenerating(false);
    }
  };

  const loadFromHistory = (item: GeneratedSample) => {
    setActiveSample(item);
    setPrompt(item.prompt);
    setMode(item.mode);
    setBpm(item.bpm);
    setMusicalKey(item.musicalKey);
    setIsLoopingSeamless(item.loop);
    setLoopPreview(item.loop);
  };

  const usingMusicModel = mode === 'melody' && duration > 8;
  const presets = MODE_PRESETS[mode] || MODE_PRESETS['one-shot'];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-background text-foreground pb-16">
        {/* Top Bar Contract: Zone 1 Brand | Zone 2 Nav Links | Zone 3 Primary Action */}
        <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
            <Link
              href="/"
              className="font-display text-lg font-bold tracking-tight text-foreground whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
            >
              WavDrop
            </Link>

            <nav
              aria-label="Workspace sections"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-muted-foreground"
            >
              <a
                href="#generator"
                className="hover:text-foreground transition-colors whitespace-nowrap shrink-0"
              >
                Generator
              </a>
              <a
                href="#workbench"
                className="hover:text-foreground transition-colors whitespace-nowrap shrink-0"
              >
                Workbench
              </a>
              <a
                href="#rack"
                className="hover:text-foreground transition-colors whitespace-nowrap shrink-0"
              >
                Session Rack
              </a>
              <button
                type="button"
                onClick={() => setShowSetupGuide((prev) => !prev)}
                className="hover:text-foreground transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
              >
                DAW Setup
              </button>
            </nav>

            <div className="flex items-center gap-2.5 shrink-0">
              <PWAInstallButton />
              <button
                type="button"
                onClick={handleLinkFolder}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate max-w-[140px]">
                  {flFolderName ? flFolderName : 'Link FL Folder'}
                </span>
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
          {/* Studio Heading & Actionable Setup Trigger on Mobile */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-foreground text-balance">
                AI Sample Generator for FL Studio
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground max-w-[65ch]">
                Synthesize key-tagged 16-bit PCM WAV one-shots, drum grooves, and melodies, trim zero-click edges, and drag clips straight into your DAW playlist.
              </p>
            </div>

            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span>
                {serverConfigured === true
                  ? 'Synthesis server ready'
                  : serverConfigured === false
                  ? 'Set ELEVENLABS_API_KEY in secrets for synthesis'
                  : 'Checking synthesis endpoint'}
              </span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setShowSetupGuide((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-foreground hover:text-primary font-medium transition-colors md:hidden min-h-[44px]"
              >
                <Terminal className="h-3.5 w-3.5" />
                DAW Setup
              </button>
              <span className="hidden md:inline font-mono">16-bit PCM WAV</span>
            </div>
          </div>

          {/* Alerts */}
          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                role="alert"
                className="flex items-start justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-foreground"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-destructive" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground shrink-0"
                >
                  Dismiss
                </button>
              </motion.div>
            )}

            {statusMessage && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                role="status"
                className="flex items-center gap-2.5 rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm text-foreground"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span>{statusMessage}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* DAW & PWA Setup Checklist */}
          <AnimatePresence>
            {showSetupGuide && (
              <motion.section
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                aria-labelledby="setup-guide-heading"
                className="rounded-xl border border-border bg-card p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-4 border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-4 w-4 text-primary" />
                    <h2
                      id="setup-guide-heading"
                      className="font-display text-sm font-semibold text-foreground"
                    >
                      FL Studio & Standalone Window Setup
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSetupGuide(false)}
                    aria-label="Close setup checklist"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <ol className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-muted-foreground">
                  <li className="space-y-1">
                    <p className="font-semibold text-foreground">1. Configure ElevenLabs Secret</p>
                    <p>
                      Set <code className="font-mono text-foreground">ELEVENLABS_API_KEY</code> in your server environment secrets so synthesis calls stay secure off the client.
                    </p>
                  </li>
                  <li className="space-y-1">
                    <p className="font-semibold text-foreground">2. Link Your FL Browser Folder</p>
                    <p>
                      Click <strong className="text-foreground">Link FL Folder</strong> and select your FL Studio Samples directory to write WAV files directly into your sidebar browser.
                    </p>
                  </li>
                  <li className="space-y-1">
                    <p className="font-semibold text-foreground">3. Trim & Drag Into Playlist</p>
                    <p>
                      Adjust Start and End handles on any generated card, then drag the card header straight onto the FL Studio Playlist or Channel Rack.
                    </p>
                  </li>
                  <li className="space-y-1">
                    <p className="font-semibold text-foreground">4. Install Standalone PWA</p>
                    <p>
                      Click <strong className="text-foreground">Install App</strong> or use your browser address bar install icon to dock WavDrop beside FL Studio.
                    </p>
                  </li>
                </ol>
              </motion.section>
            )}
          </AnimatePresence>

          {/* Main 12-Column Studio Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Synthesis Controls */}
            <section
              id="generator"
              aria-labelledby="generator-heading"
              className="lg:col-span-5 rounded-xl border border-border bg-card p-5 space-y-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="generator-heading"
                  className="font-display text-base font-semibold tracking-tight text-foreground"
                >
                  Sample Generator
                </h2>
                <span className="font-mono text-xs text-muted-foreground">
                  {usingMusicModel ? 'Music v2.5' : 'Sound v3'}
                </span>
              </div>

              {/* Category Tabs */}
              <div>
                <span className="block text-xs font-medium text-muted-foreground mb-2">
                  Category
                </span>
                <div
                  role="tablist"
                  aria-label="Sample category"
                  className="grid grid-cols-4 gap-1 rounded-lg border border-border bg-well p-1"
                >
                  {MODE_OPTIONS.map(({ id, label, icon: Icon }) => {
                    const active = mode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => handleModeChange(id)}
                        className={`min-h-[44px] flex items-center justify-center gap-1.5 rounded-md px-2 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          active
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sound Prompt */}
              <div>
                <label
                  htmlFor={promptId}
                  className="block text-xs font-medium text-muted-foreground mb-2"
                >
                  Sound Description
                </label>
                <textarea
                  id={promptId}
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe the kick, snare, drum groove, or melody..."
                  className="w-full rounded-lg border border-border bg-well px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary resize-none leading-relaxed"
                />

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {presets.map((presetText) => (
                    <button
                      key={presetText}
                      type="button"
                      onClick={() => setPrompt(presetText)}
                      className="min-h-[32px] rounded-md border border-border bg-muted/60 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors text-left"
                    >
                      {presetText.length > 32
                        ? `${presetText.slice(0, 32)}...`
                        : presetText}
                    </button>
                  ))}
                </div>
              </div>

              {/* Vibe, BPM & Musical Key */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor={vibeId}
                    className="block text-xs font-medium text-muted-foreground mb-1.5"
                  >
                    Vibe Preset
                  </label>
                  <select
                    id={vibeId}
                    value={vibePreset}
                    onChange={(e) => setVibePreset(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-border bg-well px-2.5 py-2 text-xs text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="">None (Raw)</option>
                    {Object.entries(VIBE_PRESETS).map(([key, item]) => (
                      <option key={key} value={key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={bpmId}
                    className="block text-xs font-medium text-muted-foreground mb-1.5"
                  >
                    BPM
                  </label>
                  <input
                    id={bpmId}
                    type="number"
                    min={60}
                    max={200}
                    value={bpm}
                    onChange={(e) =>
                      setBpm(Math.max(40, Math.min(240, Number(e.target.value) || 120)))
                    }
                    className="w-full min-h-[44px] rounded-lg border border-border bg-well px-3 py-2 font-mono text-xs tabular-nums text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label
                    htmlFor={keyId}
                    className="block text-xs font-medium text-muted-foreground mb-1.5"
                  >
                    Key
                  </label>
                  <select
                    id={keyId}
                    value={musicalKey}
                    onChange={(e) => setMusicalKey(e.target.value)}
                    className="w-full min-h-[44px] rounded-lg border border-border bg-well px-2.5 py-2 font-mono text-xs text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    {MUSICAL_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Duration Fader */}
              <div className="pt-1">
                <div className="flex items-center justify-between mb-2">
                  <label
                    htmlFor={durationId}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Duration
                  </label>
                  <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                    {duration.toFixed(1)}s
                  </span>
                </div>
                <input
                  id={durationId}
                  type="range"
                  min={mode === 'melody' ? 3 : 0.5}
                  max={mode === 'melody' ? 30 : 22}
                  step={0.5}
                  value={duration}
                  onChange={(e) => setDuration(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
              </div>

              {/* Prompt Influence Fader (Sound v3 only) */}
              {!usingMusicModel && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label
                      htmlFor={influenceId}
                      className="text-xs font-medium text-muted-foreground"
                    >
                      Prompt Adherence
                    </label>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {promptInfluence.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id={influenceId}
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={promptInfluence}
                    onChange={(e) => setPromptInfluence(parseFloat(e.target.value))}
                    className="studio-slider w-full"
                  />
                </div>
              )}

              {/* Loop & Batch Controls */}
              <div className="border-t border-border pt-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2.5 text-xs text-foreground cursor-pointer select-none min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={isLoopingSeamless}
                      onChange={(e) => {
                        setIsLoopingSeamless(e.target.checked);
                        setLoopPreview(e.target.checked);
                      }}
                      className="h-4 w-4 accent-primary rounded cursor-pointer"
                    />
                    <span>
                      Crossfade loop tail
                      <span className="block text-[11px] text-muted-foreground">
                        Smooths end boundary for DAW grid looping
                      </span>
                    </span>
                  </label>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2.5 text-xs text-muted-foreground cursor-pointer select-none min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={autoEnhance}
                      onChange={(e) => setAutoEnhance(e.target.checked)}
                      className="h-4 w-4 accent-primary rounded cursor-pointer"
                    />
                    <span>Inject BPM, key, and studio directives</span>
                  </label>

                  <div
                    role="group"
                    aria-label="Variation batch count"
                    className="flex items-center gap-1 rounded-lg border border-border bg-well p-1 shrink-0"
                  >
                    {([1, 3] as const).map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setBatchCount(count)}
                        className={`min-h-[36px] px-2.5 rounded-md font-mono text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          batchCount === count
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {count}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Generate Action */}
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating}
                className="w-full min-h-[48px] rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Synthesizing {batchCount > 1 ? `${batchCount} Takes...` : 'WAV...'}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    {batchCount > 1
                      ? `Generate ${batchCount} Takes`
                      : mode === 'one-shot'
                      ? 'Generate One-Shot'
                      : mode === 'loop'
                      ? 'Generate Drum Loop'
                      : mode === 'melody'
                      ? 'Generate Melody'
                      : 'Generate FX'}
                  </>
                )}
              </button>
            </section>

            {/* Right Column: Workbench, Trimmers & Session Rack */}
            <div className="lg:col-span-7 space-y-6">
              <WaveformPlayer
                sample={activeSample}
                isGenerating={isGenerating}
                loopPreview={loopPreview}
                onToggleLoop={() => setLoopPreview((prev) => !prev)}
                flFolderHandle={flFolderHandle}
                onSaveSample={saveWavFile}
                onLoadLocalFile={handleLoadLocalFile}
              />

              {/* Generated Sample Trimmer Cards */}
              {generatedSamples.length > 0 && (
                <section aria-label="Sample trimmers" className="space-y-3">
                  {generatedSamples.map((sample) => (
                    <SampleCard
                      key={sample.id}
                      wavBlob={sample.wavBlob}
                      filename={sample.filename}
                      variationLabel={sample.variationLabel}
                      flFolderHandle={flFolderHandle}
                      onLinkFolder={handleLinkFolder}
                      onSaved={(name) =>
                        showStatus(`Saved ${name} to ${flFolderName || 'FL folder'}`)
                      }
                    />
                  ))}
                </section>
              )}

              {/* Session Rack */}
              <section
                id="rack"
                aria-labelledby="rack-heading"
                className="rounded-xl border border-border bg-card p-5"
              >
                <div className="flex items-center justify-between gap-4 mb-3">
                  <h2
                    id="rack-heading"
                    className="font-display text-sm font-semibold text-foreground"
                  >
                    Session Rack ({history.length})
                  </h2>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setHistory([]);
                        setGeneratedSamples([]);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear
                    </button>
                  )}
                </div>

                {history.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    Generated or imported WAV samples appear here for instant A/B auditioning.
                  </p>
                ) : (
                  <div className="divide-y divide-border max-h-72 overflow-y-auto">
                    {history.map((item) => {
                      const isSelected = activeSample?.id === item.id;
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-3 py-3 px-2 rounded-lg transition-colors ${
                            isSelected ? 'bg-muted/70' : 'hover:bg-muted/40'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => loadFromHistory(item)}
                            className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                          >
                            <div className="text-sm font-medium text-foreground truncate">
                              {item.prompt}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground tabular-nums">
                              <span>{item.mode}</span>
                              <span aria-hidden="true">·</span>
                              <span>{item.duration}s</span>
                              <span aria-hidden="true">·</span>
                              <span>{item.bpm} BPM</span>
                              <span aria-hidden="true">·</span>
                              <span>{item.musicalKey}</span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => void saveWavFile(item.wavBlob, item.filename)}
                            aria-label={`Save ${item.filename}`}
                            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-well text-muted-foreground hover:text-primary hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            {flFolderHandle ? (
                              <Save className="h-4 w-4" />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        </main>
      </div>
    </MotionConfig>
  );
}
