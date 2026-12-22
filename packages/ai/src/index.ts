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
export type AiProviderChoice = 'auto' | 'openrouter' | 'nvidia';

export interface AiAnalysisResult {
  critique: VisualCritiqueResponse | null;
  provider?: 'nvidia' | 'openrouter';
  modelUsed?: string;
  inputTokens: number;
  outputTokens: number;
  skippedReason?: string;
}

function extractFirstJsonObject(text: string): string {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return text.slice(start, end + 1);
  }
  return text;
}

function parseModelJson(rawText: string): VisualCritiqueResponse | null {
  const stripped = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const candidate = extractFirstJsonObject(stripped);
  if (!candidate) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return null;
  }
  const validated = VisualCritiqueResponseSchema.safeParse(parsed);
  if (!validated.success) return null;
  validated.data.issues = validated.data.issues.filter((i) => i.confidence >= 0.75);
  return validated.data;
}

async function callOpenAiCompatibleVision(params: {
  provider: 'nvidia' | 'openrouter';
  endpoint: string;
  apiKey: string;
  model: string;
  prompt: string;
  screenshotBase64: string;
  useResponseFormat: boolean;
  extraHeaders?: Record<string, string>;
}): Promise<AiAnalysisResult> {
  const bodyPayload: Record<string, unknown> = {
    model: params.model,
    temperature: 0.1,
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
  };
  if (params.useResponseFormat) {
    bodyPayload.response_format = { type: 'json_object' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  let res: Response;
  try {
    res = await fetch(params.endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
        ...(params.extraHeaders ?? {}),
      },
      body: JSON.stringify(bodyPayload),
    });
  } catch (err) {
    clearTimeout(timer);
    return {
      critique: null,
      provider: params.provider,
      modelUsed: params.model,
      inputTokens: 0,
      outputTokens: 0,
      skippedReason: `${params.provider} request failed: ${err instanceof Error ? err.message.slice(0, 120) : String(err)}`,
    };
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    // Some OpenRouter vision models reject response_format: json_object — retry once without it
    if (res.status === 400 && params.useResponseFormat) {
      return callOpenAiCompatibleVision({ ...params, useResponseFormat: false });
    }
    return {
      critique: null,
      provider: params.provider,
      modelUsed: params.model,
      inputTokens: 0,
      outputTokens: 0,
      skippedReason: `${params.provider} HTTP ${res.status}: ${body.slice(0, 120)}`,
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
    provider: params.provider,
    modelUsed: params.model,
    inputTokens: data.usage?.prompt_tokens ?? 0,
    outputTokens: data.usage?.completion_tokens ?? 0,
    ...(critique ? {} : { skippedReason: `${params.provider} (${params.model}) returned non-schema JSON.` }),
  };
}

/**
 * Grounded visual UI critique via NVIDIA NIM & OpenRouter (never calls Google Gemini API).
 * Anchored strictly on measured DOM facts and enforces confidence >= 0.75.
 */
export async function analyzeScreenshotWithVision(params: {
  url: string;
  viewport: string;
  domFacts: { overflowX: number; brokenImages: number; smallTapTargets: number };
  screenshotBase64: string;
  siteArchetype?: string;
  visualSummary?: string;
  nvidiaApiKey?: string;
  openRouterApiKey?: string;
  provider?: AiProviderChoice;
  model?: string;
}): Promise<AiAnalysisResult> {
  const nvidiaKey = params.nvidiaApiKey ?? process.env.NVIDIA_API_KEY;
  const openRouterKey = params.openRouterApiKey ?? process.env.OPENROUTER_API_KEY;
  const preferred = params.provider ?? 'auto';

  if (!nvidiaKey && !openRouterKey) {
    return {
      critique: null,
      inputTokens: 0,
      outputTokens: 0,
      skippedReason: 'Neither NVIDIA_API_KEY nor OPENROUTER_API_KEY is configured.',
    };
  }

  const prompt = [
    `You are Probe's grounded Visual & Mobile UI Critic.`,
    `Target: ${params.url} (${params.viewport})`,
    ...(params.siteArchetype ? [`Detected site archetype: ${params.siteArchetype}`] : []),
    `Measured DOM facts (ground truth): ${JSON.stringify(params.domFacts)}`,
    ...(params.visualSummary ? [`Measured logo/typography summary: ${params.visualSummary}`] : []),
    ``,
    `Rules:`,
    `1. Do NOT report horizontal overflow or broken images contradicted by the DOM facts.`,
    `2. Only report concrete, visible UI/UX defects (alignment, truncation, overlap, unreadable contrast, hierarchy).`,
    `3. Drop subjective design preferences. If the UI looks clean and legible, return "issues": [].`,
    `4. Assign confidence 0.0-1.0. Return ONLY valid JSON matching: { "summary": string, "issues": [{ "title": string, "description": string, "severity": "critical"|"warning"|"polish", "confidence": number, "evidenceSummary": string, "suggestedFix": string }] }.`,
  ].join('\n');

  const errors: string[] = [];

  const runNvidia = async () => {
    if (!nvidiaKey) return null;
    const model = params.model ?? process.env.NVIDIA_VISION_MODEL ?? 'meta/llama-3.2-90b-vision-instruct';
    const result = await callOpenAiCompatibleVision({
      provider: 'nvidia',
      endpoint: 'https://integrate.api.nvidia.com/v1/chat/completions',
      apiKey: nvidiaKey,
      model,
      prompt,
      screenshotBase64: params.screenshotBase64,
      useResponseFormat: false,
    });
    if (result.critique) return result;
    if (result.skippedReason) errors.push(result.skippedReason);
    return null;
  };

  const runOpenRouter = async () => {
    if (!openRouterKey) return null;
    const candidates = params.model
      ? [params.model]
      : process.env.OPENROUTER_VISION_MODEL
        ? [process.env.OPENROUTER_VISION_MODEL]
        : ['nvidia/nemotron-3.5-super-vl:free', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'];
    for (const model of candidates) {
      const result = await callOpenAiCompatibleVision({
        provider: 'openrouter',
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: openRouterKey,
        model,
        prompt,
        screenshotBase64: params.screenshotBase64,
        useResponseFormat: true,
        extraHeaders: {
          'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
          'X-Title': 'Probe QA',
        },
      });
      if (result.critique) return result;
      if (result.skippedReason) errors.push(result.skippedReason);
    }
    return null;
  };

  if (preferred === 'nvidia') {
    const r = await runNvidia();
    if (r) return r;
  } else if (preferred === 'openrouter') {
    const r = await runOpenRouter();
    if (r) return r;
  } else {
    if (nvidiaKey) {
      const r = await runNvidia();
      if (r) return r;
    }
    if (openRouterKey) {
      const r = await runOpenRouter();
      if (r) return r;
    }
  }

  return {
    critique: null,
    provider: preferred === 'openrouter' ? 'openrouter' : nvidiaKey ? 'nvidia' : 'openrouter',
    inputTokens: 0,
    outputTokens: 0,
    skippedReason: errors.join('; ') || 'AI visual critique skipped.',
  };
}

/** @deprecated Use analyzeScreenshotWithVision (NVIDIA NIM + OpenRouter). */
export const analyzeScreenshotWithGemini = analyzeScreenshotWithVision;
