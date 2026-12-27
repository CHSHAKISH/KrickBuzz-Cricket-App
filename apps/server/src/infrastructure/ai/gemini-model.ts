import { z } from 'zod';
import { AiModelError, type AiModel, type ModelRequest } from '../../application/ai/ports.js';
import { postJson } from './post-json.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const responseSchema = z.object({
  candidates: z
    .array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string() })) }) }))
    .min(1),
});

export class GeminiModel implements AiModel {
  constructor(
    readonly id: string,
    private readonly apiKey: string,
  ) {}

  async complete(request: ModelRequest, signal: AbortSignal): Promise<string> {
    const { system, input, schema, maxTokens, temperature } = request;
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: input }] }],
      generationConfig: {
        maxOutputTokens: maxTokens,
        ...(temperature !== undefined && { temperature }),
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
      },
    };
    // In a header, because addresses end up in logs.
    const headers = { 'x-goog-api-key': this.apiKey };
    const url = `${BASE}/${this.id}:generateContent`;
    const parsed = responseSchema.safeParse(await postJson(url, headers, body, signal));
    const text = parsed.data?.candidates[0]?.content.parts.map((part) => part.text).join('');
    // Also happens when Google's own filter blocks the text.
    if (!text) throw new AiModelError('empty answer');
    return text;
  }
}
