import type { SampleCategory } from '@/types/sample';

export function buildFlSampleFilename({
  prompt,
  bpm,
  musicalKey,
  category,
}: {
  prompt: string;
  bpm: number;
  musicalKey: string;
  category: SampleCategory;
}): string {
  const sanitized = prompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  const tag = category === 'one-shot' ? 'oneshot' : category;
  return `${sanitized || 'sample'}_${tag}_${bpm}bpm_${musicalKey}.wav`;
}
