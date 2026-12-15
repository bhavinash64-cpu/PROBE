import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { SeveritySchema } from '@probe/schemas';

export const VisualCritiqueItemSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  severity: SeveritySchema,
  confidence: z.number().min(0).max(1),
  evidenceSummary: z.string().min(1),
  suggestedFix: z.string().min(1),
});

export const VisualCritiqueResponseSchema = z.object({
  issues: z.array(VisualCritiqueItemSchema),
  summary: z.string().min(1),
});

export type VisualCritiqueResponse = z.infer<typeof VisualCritiqueResponseSchema>;

export interface AiAnalysisResult {
  critique: VisualCritiqueResponse | null;
  provider?: 'gemini' | 'openrouter';
  modelUsed?: string;
  inputTokens: number;
  outputTokens: number;
  skippedReason?: string;
}

function parseModelJson(rawText: string): VisualCritiqueResponse | null {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!cleaned) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }
  const validated = VisualCritiqueResponseSchema.safeParse(parsed);
  if (!validated.success) return null;
  validated.data.issues = validated.data.issues.filter((i) => i.confidence >= 0.75);
  return validated.data;
}

async function callOpenRouterVision(params: {
  prompt: string;
  screenshotBase64: string;
  apiKey: string;
  model?: string;
}): Promise<AiAnalysisResult> {
  const model = params.model ?? process.env.OPENROUTER_VISION_MODEL ?? 'google/gemini-2.5-flash-lite';
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: params.prompt },
            {
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${params.screenshotBase64}` },
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return {
      critique: null,
      provider: 'openrouter',
      modelUsed: model,
      inputTokens: 0,
      outputTokens: 0,
      skippedReason: `OpenRouter HTTP ${res.status}: ${body.slice(0, 120)}`,
    };
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = data.choices?.[0]?.message?.content ?? '';
  const critique = parseModelJson(content);
  return {
    critique,
    provider: 'openrouter',
    modelUsed: model,
    inputTokens: data.usage?.prompt_tokens ?? 0,
    outputTokens: data.usage?.completion_tokens ?? 0,
    ...(critique ? {} : { skippedReason: 'OpenRouter returned invalid or non-schema JSON.' }),
  };
}

/**
 * Grounded visual UI critique via official @google/genai SDK (gemini-3.5-flash-lite default)
 * with automatic OpenRouter fallback when configured. Never fabricates findings.
 */
export async function analyzeScreenshotWithGemini(params: {
  url: string;
  viewport: string;
  domFacts: { overflowX: number; brokenImages: number; smallTapTargets: number };
  screenshotBase64: string;
  apiKey?: string;
  openRouterApiKey?: string;
  model?: string;
}): Promise<AiAnalysisResult> {
  const geminiKey = params.apiKey ?? process.env.GEMINI_API_KEY;
  const openRouterKey = params.openRouterApiKey ?? process.env.OPENROUTER_API_KEY;

  if (!geminiKey && !openRouterKey) {
    return {
      critique: null,
      inputTokens: 0,
      outputTokens: 0,
      skippedReason: 'Neither GEMINI_API_KEY nor OPENROUTER_API_KEY is configured.',
    };
  }

  const prompt = [
    `You are Probe's grounded Visual & Mobile UI Critic.`,
    `Target: ${params.url} (${params.viewport})`,
    `Measured DOM facts (ground truth): ${JSON.stringify(params.domFacts)}`,
    ``,
    `Rules:`,
    `1. Do NOT report horizontal overflow or broken images contradicted by the DOM facts.`,
    `2. Only report concrete, visible UI/UX defects (alignment, truncation, overlap, unreadable contrast, hierarchy).`,
    `3. Drop subjective design preferences. If the UI looks clean and legible, return "issues": [].`,
    `4. Assign confidence 0.0–1.0. Return ONLY valid JSON matching: { "summary": string, "issues": [{ "title": string, "description": string, "severity": "critical"|"warning"|"polish", "confidence": number, "evidenceSummary": string, "suggestedFix": string }] }.`,
  ].join('\n');

  let geminiErrorReason: string | undefined;

  if (geminiKey) {
    const model = params.model ?? 'gemini-3.5-flash-lite';
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: params.screenshotBase64,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
        },
      });

      const critique = parseModelJson(response.text ?? '');
      const inputTokens = response.usageMetadata?.promptTokenCount ?? 0;
      const outputTokens = response.usageMetadata?.candidatesTokenCount ?? 0;
      if (critique) {
        return {
          critique,
          provider: 'gemini',
          modelUsed: model,
          inputTokens,
          outputTokens,
        };
      }
      geminiErrorReason = 'Gemini returned invalid JSON or failed schema validation.';
    } catch (err) {
      geminiErrorReason = err instanceof Error ? err.message.slice(0, 140) : String(err);
    }
  }

  if (openRouterKey) {
    const fallback = await callOpenRouterVision({
      prompt,
      screenshotBase64: params.screenshotBase64,
      apiKey: openRouterKey,
    });
    if (fallback.critique || !geminiErrorReason) {
      return fallback;
    }
    return {
      ...fallback,
      skippedReason: `Gemini (${geminiErrorReason}); OpenRouter (${fallback.skippedReason ?? 'failed'})`,
    };
  }

  return {
    critique: null,
    provider: 'gemini',
    inputTokens: 0,
    outputTokens: 0,
    skippedReason: geminiErrorReason ?? 'AI critique skipped.',
  };
}
