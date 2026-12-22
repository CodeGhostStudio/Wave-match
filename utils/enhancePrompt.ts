import type { SampleCategory } from '@/types/sample';

export const VIBE_PRESETS: Record<string, { label: string; prompt: string }> = {
  detroit: {
    label: 'Detroit',
    prompt: 'gritty soulful Detroit piano and analog synth bassline, raw vintage saturation, dry studio mix',
  },
  sad_trap: {
    label: 'Sad Trap',
    prompt: 'dark emotional minor-key piano with ambient detuned pad, moody reverb, clean stereo width',
  },
  lofi: {
    label: 'Lo-Fi',
    prompt: 'warm dusty Rhodes electric piano, subtle vinyl crackle, tape wobble, mellow analog warmth',
  },
  rage: {
    label: 'Rage',
    prompt: 'aggressive distorted hypersaw synth lead, wide stereo unison, punchy modern digital timbre',
  },
  west_coast: {
    label: 'West Coast',
    prompt: 'bouncy G-funk moog synth lead and funky electric bass, crisp analog warmth, dry mix',
  },
};

export const MUSICAL_KEYS = [
  'Cmin', 'C#min', 'Dmin', 'D#min', 'Emin', 'Fmin',
  'F#min', 'Gmin', 'G#min', 'Amin', 'A#min', 'Bmin',
  'Cmaj', 'Dmaj', 'Emaj', 'Fmaj', 'Gmaj', 'Amaj',
];

export const MODE_PRESETS: Record<SampleCategory, string[]> = {
  'one-shot': [
    'Punchy analog 808 kick drum with heavy sub tail',
    'Crisp trap snare with slight metallic ring',
    'Cinematic sub drop boom with dark reverb',
    'Foley glass shatter high frequency transient',
  ],
  loop: [
    '124 BPM deep house rolling percussion drum loop',
    '140 BPM dark UK garage shuffled hi-hat loop',
    '90 BPM lo-fi hip hop dusty drum break',
    'Ambient granular synth pad texture evolution',
  ],
  melody: [
    '130 BPM melancholic dark piano chord progression in F minor',
    '120 BPM euphoric synthwave arpeggio bassline',
    '145 BPM flute melody trap lead with acoustic breath',
    '85 BPM jazzy Rhodes electric piano soul chords',
  ],
  fx: [
    'Analog tape stop riser sweep with clean tail',
    'Crisp white noise downlifter impact transition',
    'Metallic reverse cymbal swell into sub hit',
    'Vinyl spinback stutter transition effect',
  ],
};

export function buildElevenLabsPrompt({
  rawPrompt,
  category,
  bpm,
  musicalKey,
  vibePreset,
}: {
  rawPrompt: string;
  category: SampleCategory;
  bpm: number;
  musicalKey: string;
  vibePreset: string;
}): string {
  const baseText = rawPrompt.trim();
  const presetDetails =
    vibePreset && VIBE_PRESETS[vibePreset] ? `, ${VIBE_PRESETS[vibePreset].prompt}` : '';

  switch (category) {
    case 'melody':
      return `${baseText}${presetDetails}, instrumental melody loop only, ${bpm} BPM, key of ${musicalKey}, no drums, no percussion, clean studio recording, continuous loop`;
    case 'one-shot':
      return `Single isolated ${baseText}${presetDetails} one-shot sample, key of ${musicalKey}, punchy transient, clean decay, dry studio recording, no background noise`;
    case 'loop':
      return `${baseText}${presetDetails}, isolated drum groove loop, ${bpm} BPM, punchy transients, tight mix, no melody, continuous loop`;
    case 'fx':
      return `${baseText}${presetDetails}, producer transition sound effect, crisp high-resolution audio, clean stereo image`;
    default:
      return `${baseText}${presetDetails}`;
  }
}
