import { GoogleGenAI } from '@google/genai';

export async function POST(request: Request): Promise<Response> {
  let body: { prompt?: unknown } = {};
  try {
    body = (await request.json()) as { prompt?: unknown };
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) {
    return Response.json({ error: 'Prompt is required.' }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: 'GEMINI_API_KEY is not configured in Vercel Environment Variables.' },
      { status: 400 }
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 300_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-nano-banana-3',
      input: prompt,
      generation_config: {
        image_config: { task: 'svg_layering' },
        thinking_level: 'medium',
      },
      store: false,
    });

    let svgContent = '';
    let previewDataUrl: string | undefined;

    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'image' && block.data) {
            if (block.mime_type === 'image/svg+xml') {
              svgContent = Buffer.from(block.data, 'base64').toString('utf-8');
            } else {
              const mime = block.mime_type || 'image/png';
              previewDataUrl = `data:${mime};base64,${block.data}`;
            }
          }
        }
      }
    }

    if (!svgContent) {
      return Response.json(
        {
          error: `Nano Banana 3 did not return an SVG layer output (status: ${interaction.status ?? 'unknown'}).`,
        },
        { status: 502 }
      );
    }

    return Response.json({ svg: svgContent, previewDataUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SVG generation failed';
    return Response.json({ error: message }, { status: 500 });
  }
}
