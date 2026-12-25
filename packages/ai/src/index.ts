import { z } from 'zod';
import { SeveritySchema } from '@probe/schemas';
import { acquireProviderKey, getAiPoolStatus, type AiKeyPoolStatus } from './key-pool.js';

export { acquireProviderKey, getAiPoolStatus, type AiKeyPoolStatus };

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
export type AiProviderChoice = 'auto' | 'openrouter' | 'nvidia' | 'groq';

export interface AiAnalysisResult {
  critique: VisualCritiqueResponse | null;
  provider?: 'nvidia' | 'openrouter';
  modelUsed?: string;
  inputTokens: number;
  outputTokens: number;
  overcrowded?: boolean;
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
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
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
  disableThinking?: boolean;
  extraHeaders?: Record<string, string>;
}): Promise<AiAnalysisResult> {
  const bodyPayload: Record<string, unknown> = {
    model: params.model,
    temperature: 0.1,
    max_tokens: 1400,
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
  if (params.disableThinking) {
    // Disables Nemotron/Qwen chain-of-thought preamble so strict JSON returns in ~3s instead of exhausting tokens
    bodyPayload.chat_template_kwargs = { enable_thinking: false };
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
    if (res.status === 400 && (params.useResponseFormat || params.disableThinking)) {
      return callOpenAiCompatibleVision({
        ...params,
        useResponseFormat: false,
        disableThinking: false,
      });
    }
    return {
      critique: null,
      provider: params.provider,
      modelUsed: params.model,
      inputTokens: 0,
      outputTokens: 0,
      ...(res.status === 429 || res.status === 503 ? { overcrowded: true } : {}),
      skippedReason: `${params.provider} HTTP ${res.status}: ${body.slice(0, 120)}`,
    };
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const msg = data.choices?.[0]?.message;
  const content = (msg?.content ?? '').trim() || (msg?.reasoning_content ?? '');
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
  const preferred = params.provider ?? 'auto';
  const pool = getAiPoolStatus();
  const hasNvidia = Boolean(params.nvidiaApiKey?.trim()) || pool.nvidiaTotalKeys > 0;
  const hasOpenRouter = Boolean(params.openRouterApiKey?.trim()) || pool.openRouterTotalKeys > 0;

  if (!hasNvidia && !hasOpenRouter) {
    return {
      critique: null,
      inputTokens: 0,
      outputTokens: 0,
      skippedReason: 'Neither NVIDIA_API_KEYS/NVIDIA_API_KEY nor OPENROUTER_API_KEY is configured.',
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
  let sawOvercrowded = false;

  const runNvidia = async () => {
    if (!hasNvidia) return null;
    const candidates = params.model
      ? [params.model]
      : process.env.NVIDIA_VISION_MODEL
        ? [process.env.NVIDIA_VISION_MODEL]
        : ['nvidia/nemotron-3.5-super-vl-120b-a12b', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning'];

    for (const model of candidates) {
      const tried = new Set<string>();
      const maxAttempts = params.nvidiaApiKey ? 1 : Math.min(Math.max(pool.nvidiaTotalKeys, 1), 5);

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const acq = acquireProviderKey('nvidia', params.nvidiaApiKey, tried);
        if (!acq.ok) {
          if (acq.reason === 'OVERCROWDED') sawOvercrowded = true;
          errors.push(acq.message);
          break;
        }
        tried.add(acq.slot.key);
        try {
          const result = await callOpenAiCompatibleVision({
            provider: 'nvidia',
            endpoint: 'https://integrate.api.nvidia.com/v1/chat/completions',
            apiKey: acq.slot.key,
            model,
            prompt,
            screenshotBase64: params.screenshotBase64,
            useResponseFormat: false,
            disableThinking: /nemotron-3|qwen4/i.test(model),
          });
          if (result.critique) {
            acq.slot.reportSuccess();
            return result;
          }
          if (result.overcrowded) {
            sawOvercrowded = true;
            acq.slot.reportRateLimit();
            continue;
          }
          acq.slot.reportTransientError();
          if (result.skippedReason) errors.push(result.skippedReason);
          break;
        } finally {
          acq.slot.release();
        }
      }
    }
    return null;
  };

  const runOpenRouter = async () => {
    if (!hasOpenRouter) return null;
    const candidates = params.model
      ? [params.model]
      : process.env.OPENROUTER_VISION_MODEL
        ? [process.env.OPENROUTER_VISION_MODEL]
        : [
            'nvidia/nemotron-3.5-super-vl:free',
            'google/gemma-4-26b-a4b-it:free',
            'google/gemma-4-31b-it:free',
            'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
          ];
    const acq = acquireProviderKey('openrouter', params.openRouterApiKey);
    if (!acq.ok) {
      if (acq.reason === 'OVERCROWDED') sawOvercrowded = true;
      errors.push(acq.message);
      return null;
    }
    try {
      for (const model of candidates) {
        const result = await callOpenAiCompatibleVision({
          provider: 'openrouter',
          endpoint: 'https://openrouter.ai/api/v1/chat/completions',
          apiKey: acq.slot.key,
          model,
          prompt,
          screenshotBase64: params.screenshotBase64,
          useResponseFormat: true,
          disableThinking: /nemotron-3/i.test(model),
          extraHeaders: {
            'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
            'X-Title': 'Probe QA',
          },
        });
        if (result.critique) {
          acq.slot.reportSuccess();
          return result;
        }
        if (result.overcrowded) {
          sawOvercrowded = true;
          acq.slot.reportRateLimit();
        }
        if (result.skippedReason) errors.push(result.skippedReason);
      }
    } finally {
      acq.slot.release();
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
    if (hasNvidia) {
      const r = await runNvidia();
      if (r) return r;
    }
    if (hasOpenRouter) {
      const r = await runOpenRouter();
      if (r) return r;
    }
  }

  return {
    critique: null,
    provider: preferred === 'openrouter' ? 'openrouter' : hasNvidia ? 'nvidia' : 'openrouter',
    inputTokens: 0,
    outputTokens: 0,
    ...(sawOvercrowded ? { overcrowded: true } : {}),
    skippedReason: errors.join('; ') || 'AI visual critique skipped.',
  };
}

/** @deprecated Use analyzeScreenshotWithVision (NVIDIA NIM + OpenRouter). */
export const analyzeScreenshotWithGemini = analyzeScreenshotWithVision;
