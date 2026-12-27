import { z } from 'zod';
import { AiModelError, type AiModel, type ModelRequest } from '../../application/ai/ports.js';
import { postJson } from './post-json.js';

const URL = 'https://api.groq.com/openai/v1/chat/completions';

const responseSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })).min(1),
});

export class GroqModel implements AiModel {
  constructor(
    readonly id: string,
    private readonly apiKey: string,
    /** Extra settings of this model, such as how long it may think. */
    private readonly settings: Record<string, unknown> = {},
  ) {}

  async complete(request: ModelRequest, signal: AbortSignal): Promise<string> {
    const { system, input, schema, maxTokens, temperature } = request;
    const body = {
      model: this.id,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: input },
      ],
      max_completion_tokens: maxTokens,
      ...(temperature !== undefined && { temperature }),
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'answer', strict: true, schema },
      },
      ...this.settings,
    };
    const headers = { Authorization: `Bearer ${this.apiKey}` };
    const parsed = responseSchema.safeParse(await postJson(URL, headers, body, signal));
    const text = parsed.data?.choices[0]?.message.content;
    if (!text) throw new AiModelError('empty answer');
    return text;
  }
}
