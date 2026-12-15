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
  inputTokens: number;
  outputTokens: number;
  skippedReason?: string;
}

/**
 * Grounded visual UI critique via official @google/genai SDK.
 * Safely skips when GEMINI_API_KEY is absent; never fabricates findings.
 */
export async function analyzeScreenshotWithGemini(params: {
  url: string;
  viewport: string;
  domFacts: { overflowX: number; brokenImages: number; smallTapTargets: number };
  screenshotBase64: string;
  apiKey?: string;
  model?: string;
}): Promise<AiAnalysisResult> {
  const apiKey = params.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      critique: null,
      inputTokens: 0,
      outputTokens: 0,
      skippedReason: 'GEMINI_API_KEY not configured.',
    };
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = params.model ?? 'gemini-2.5-flash';

  const prompt = [
    `You are Probe's grounded Visual & Mobile UI Critic.`,
    `Target: ${params.url} (${params.viewport})`,
    `Measured DOM facts (ground truth): ${JSON.stringify(params.domFacts)}`,
    ``,
    `Rules:`,
    `1. Do NOT report horizontal overflow or broken images contradicted by the DOM facts.`,
    `2. Only report concrete, visible UI/UX defects (alignment, truncation, overlap, unreadable contrast, hierarchy).`,
    `3. Drop subjective design preferences.`,
    `4. Assign confidence 0.0–1.0. Return ONLY valid JSON matching: { "summary": string, "issues": [{ "title": string, "description": string, "severity": "critical"|"warning"|"polish", "confidence": number, "evidenceSummary": string, "suggestedFix": string }] }.`,
  ].join('\n');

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

  const text = response.text ?? '';
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text);
  } catch {
    return {
      critique: null,
      inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      skippedReason: 'Model returned invalid JSON.',
    };
  }

  const validated = VisualCritiqueResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    return {
      critique: null,
      inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      skippedReason: 'Model JSON failed Zod schema validation.',
    };
  }

  // Enforce >= 0.75 confidence gate
  validated.data.issues = validated.data.issues.filter((i) => i.confidence >= 0.75);

  return {
    critique: validated.data,
    inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
  };
}
