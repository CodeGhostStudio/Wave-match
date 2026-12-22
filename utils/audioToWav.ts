import type { DirectoryHandleLike } from '@/types/sample';

function getAudioContextConstructor(): typeof AudioContext {
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctx = win.AudioContext || win.webkitAudioContext;
  if (!Ctx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }
  return Ctx;
}

function encodeAudioBufferToWavBlob(
  audioBuffer: AudioBuffer,
  startFrame = 0,
  endFrame = audioBuffer.length,
  applyEdgeFade = false
): Blob {
  const numChannels = audioBuffer.numberOfChannels;
  const sampleRate = audioBuffer.sampleRate;
  const safeStart = Math.max(0, startFrame);
  const safeEnd = Math.min(audioBuffer.length, Math.max(safeStart + 1, endFrame));
  const frameCount = safeEnd - safeStart;

  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = frameCount * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const fadeFrames = applyEdgeFade
    ? Math.min(Math.round(sampleRate * 0.003), Math.floor(frameCount / 2))
    : 0;

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    const sourceIdx = safeStart + i;
    let gain = 1;
    if (fadeFrames > 0) {
      if (i < fadeFrames) gain = i / fadeFrames;
      else if (frameCount - 1 - i < fadeFrames) gain = (frameCount - 1 - i) / fadeFrames;
    }

    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][sourceIdx] * gain));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export async function convertResponseToWavBlob(
  arrayBuffer: ArrayBuffer
): Promise<{ blob: Blob; duration: number }> {
  const AudioCtx = getAudioContextConstructor();
  const audioCtx = new AudioCtx();
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const blob = encodeAudioBufferToWavBlob(audioBuffer);
    return { blob, duration: audioBuffer.duration };
  } finally {
    await audioCtx.close();
  }
}

export async function sliceWavBlob(
  wavBlob: Blob,
  startRatio: number,
  endRatio: number
): Promise<Blob> {
  const arrayBuffer = await wavBlob.arrayBuffer();
  const AudioCtx = getAudioContextConstructor();
  const audioCtx = new AudioCtx();
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const totalFrames = audioBuffer.length;
    const startFrame = Math.max(0, Math.floor(startRatio * totalFrames));
    const endFrame = Math.min(
      totalFrames,
      Math.max(startFrame + 1, Math.floor(endRatio * totalFrames))
    );
    return encodeAudioBufferToWavBlob(audioBuffer, startFrame, endFrame, true);
  } finally {
    await audioCtx.close();
  }
}

export async function extractWaveformPeaks(
  wavBlob: Blob,
  bucketCount = 120
): Promise<{ peaks: number[]; duration: number }> {
  const buf = await wavBlob.arrayBuffer();
  const AudioCtx = getAudioContextConstructor();
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(buf);
    const data = decoded.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / bucketCount));
    const peaks: number[] = [];

    for (let i = 0; i < bucketCount; i++) {
      let max = 0;
      const base = i * step;
      for (let j = 0; j < step && base + j < data.length; j++) {
        const val = Math.abs(data[base + j]);
        if (val > max) max = val;
      }
      peaks.push(max);
    }

    return { peaks, duration: decoded.duration };
  } finally {
    await ctx.close();
  }
}

export async function verifyFolderPermission(
  handle: DirectoryHandleLike | null
): Promise<boolean> {
  if (!handle) return false;
  if (typeof handle.queryPermission === 'function') {
    if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') {
      return true;
    }
  }
  if (typeof handle.requestPermission === 'function') {
    if ((await handle.requestPermission({ mode: 'readwrite' })) === 'granted') {
      return true;
    }
  }
  return false;
}
