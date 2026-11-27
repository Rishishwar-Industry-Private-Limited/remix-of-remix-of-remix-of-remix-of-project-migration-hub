// Server-only: asks the AI Gateway for caption ideas. The stream is read here and only the checked JSON goes back.
import { CAPTION_INSTRUCTIONS, captionInput, captionJsonSchema, captionResultSchema, cleanHashtags, cleanVariants, type CaptionRequest } from './caption-ai';

const MODEL = 'openai/gpt-6-astra';

export async function writeCaptionIdeas(req: CaptionRequest) {
  const { streamResponse, GatewayError } = await import('@lovable.dev/ai-gateway');
  let text = ''; let refused = false; let completed = false;
  try {
    const stream = await streamResponse({
      model: MODEL, instructions: CAPTION_INSTRUCTIONS, reasoning: { effort: 'low' }, input: JSON.stringify(captionInput(req)),
      text: { format: { type: 'json_schema', name: 'social_caption', strict: true, schema: captionJsonSchema as unknown as Record<string, unknown> } },
    });
    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') text += event.delta;
      if (event.type === 'response.refusal.delta' || event.type === 'response.refusal.done') refused = true;
      if (event.type === 'response.completed') completed = true;
    }
  } catch (err) {
    if (err instanceof GatewayError) {
      console.error('Caption AI failed', err.code, err.httpStatus);
      if (err.httpStatus === 402) throw new Error('AI credits have run out. Add credits to use the caption helper.');
      if (err.httpStatus === 429) throw new Error('Too many AI requests right now. Please wait a minute and try again.');
      if (err.httpStatus === 403) throw new Error('The AI model is not allowed for this workspace right now.');
      throw new Error('The AI helper is unavailable right now. Please try again later.');
    }
    console.error('Caption AI failed', err);
    throw new Error('The AI helper could not write captions this time.');
  }
  if (refused) throw new Error('The AI declined this topic. Change the topic and try again.');
  if (!completed || !text) throw new Error('The AI answer was incomplete. Please try again.');
  let parsed;
  try { parsed = captionResultSchema.safeParse(JSON.parse(text)); } catch { throw new Error('The AI answer could not be read. Please try again.'); }
  if (!parsed.success) throw new Error('The AI answer could not be read. Please try again.');
  return { hooks: parsed.data.hooks.slice(0, 3), caption: parsed.data.caption.trim(), variants: cleanVariants(parsed.data, req.platforms), hashtags: cleanHashtags(parsed.data.hashtags), cta: parsed.data.cta.trim() };
}
