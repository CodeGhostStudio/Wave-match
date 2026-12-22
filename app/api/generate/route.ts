import { NextRequest, NextResponse } from 'next/server';
import type { SampleCategory } from '@/types/sample';

const VALID_MODES = new Set<SampleCategory>(['one-shot', 'loop', 'melody', 'fx']);

function getConfiguredApiKey(): string | null {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  if (!key || key === 'MY_ELEVENLABS_API_KEY') {
    return null;
  }
  return key;
}

export async function GET() {
  return NextResponse.json(
    { configured: Boolean(getConfiguredApiKey()) },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const apiKey = getConfiguredApiKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          'ELEVENLABS_API_KEY is not configured on the server. Add it in your environment secrets to synthesize new samples, or load a local WAV file into the workbench.',
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Request body must be an object.' }, { status: 400 });
  }

  const record = body as Record<string, unknown>;
  const rawPrompt = typeof record.prompt === 'string' ? record.prompt.trim() : '';
  const mode = typeof record.mode === 'string' ? (record.mode as SampleCategory) : 'one-shot';
  const rawDuration = typeof record.duration === 'number' ? record.duration : Number(record.duration);
  const rawInfluence =
    typeof record.promptInfluence === 'number'
      ? record.promptInfluence
      : Number(record.promptInfluence ?? 0.35);
  const loop = Boolean(record.loop);

  if (!rawPrompt) {
    return NextResponse.json({ error: 'Sound prompt is required.' }, { status: 400 });
  }
  if (rawPrompt.length > 600) {
    return NextResponse.json(
      { error: 'Sound prompt must be 600 characters or fewer.' },
      { status: 400 }
    );
  }
  if (!VALID_MODES.has(mode)) {
    return NextResponse.json({ error: 'Unsupported generation mode.' }, { status: 400 });
  }

  const safeDuration = Number.isFinite(rawDuration)
    ? Math.max(0.5, Math.min(30, rawDuration))
    : 2.0;
  const safeInfluence = Number.isFinite(rawInfluence)
    ? Math.max(0.1, Math.min(1.0, rawInfluence))
    : 0.35;

  const useMusicEndpoint = mode === 'melody' && safeDuration > 8;
  const endpoint = useMusicEndpoint
    ? 'https://api.elevenlabs.io/v1/music'
    : 'https://api.elevenlabs.io/v1/sound-generation';

  const payload = useMusicEndpoint
    ? {
        prompt: rawPrompt,
        model_id: 'music_v2_5',
        music_length_ms: Math.round(safeDuration * 1000),
        force_instrumental: true,
      }
    : {
        text: rawPrompt,
        model_id: 'eleven_text_to_sound_v3',
        duration_seconds: Math.min(22, safeDuration),
        prompt_influence: safeInfluence,
        loop,
      };

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': apiKey,
      },
      body: JSON.stringify(payload),
    });

    if (!upstream.ok) {
      let detail = `ElevenLabs API returned status ${upstream.status}.`;
      try {
        const errJson = (await upstream.json()) as {
          detail?: { message?: string } | string;
        };
        if (typeof errJson.detail === 'string') {
          detail = errJson.detail;
        } else if (errJson.detail?.message) {
          detail = errJson.detail.message;
        }
      } catch {
        // Keep status message fallback
      }
      return NextResponse.json({ error: detail }, { status: upstream.status });
    }

    const audioArrayBuffer = await upstream.arrayBuffer();
    const contentType = upstream.headers.get('content-type') || 'audio/mpeg';

    return new NextResponse(audioArrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('ElevenLabs upstream synthesis error:', err);
    return NextResponse.json(
      { error: 'Unable to reach ElevenLabs synthesis service.' },
      { status: 502 }
    );
  }
}
