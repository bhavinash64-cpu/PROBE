'use client';

import { useEffect, useState } from 'react';

export interface AiProviderSpec {
  id: string;
  name: string;
  baseUrl: string;
  keysPageUrl: string;
  defaultModel: string;
  supportsVision: boolean;
  authStyle: 'bearer' | 'anthropic' | 'none';
  note: string;
  customBaseUrl?: boolean;
}

/**
 * Top 20 OpenAI-compatible AI API providers + Custom Endpoint for BYOK.
 * Keys stay strictly in browser localStorage and are never saved on Probe's database.
 * Google Gemini is intentionally excluded from default host routing.
 */
export const TOP_AI_PROVIDERS: AiProviderSpec[] = [
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    keysPageUrl: 'https://openrouter.ai/keys',
    defaultModel: 'nvidia/nemotron-3.5-super-vl:free',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Access 300+ models including free vision & coding tiers with one key.',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    keysPageUrl: 'https://build.nvidia.com/',
    defaultModel: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Ultra-fast Nemotron 3.5 Lightning & 120B Super-VL endpoints on NVIDIA GPUs.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    keysPageUrl: 'https://platform.openai.com/api-keys',
    defaultModel: 'gpt-4o-mini',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Flagship GPT & o-series models with native vision & JSON mode.',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    baseUrl: 'https://api.anthropic.com/v1',
    keysPageUrl: 'https://console.anthropic.com/settings/keys',
    defaultModel: 'claude-3-5-sonnet-latest',
    supportsVision: true,
    authStyle: 'anthropic',
    note: 'Top-tier code review & reasoning models (Claude API).',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    keysPageUrl: 'https://platform.deepseek.com/api_keys',
    defaultModel: 'deepseek-chat',
    supportsVision: false,
    authStyle: 'bearer',
    note: 'Ultra-low-cost coding & reasoning API.',
  },
  {
    id: 'groq',
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    keysPageUrl: 'https://console.groq.com/keys',
    defaultModel: 'llama-3.3-70b-versatile',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Sub-second LPU inference with generous developer free tier.',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    baseUrl: 'https://api.mistral.ai/v1',
    keysPageUrl: 'https://console.mistral.ai/api-keys/',
    defaultModel: 'pixtral-12b-2409',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Codestral & Pixtral vision models with European hosting.',
  },
  {
    id: 'together',
    name: 'Together AI',
    baseUrl: 'https://api.together.xyz/v1',
    keysPageUrl: 'https://api.together.ai/settings/api-keys',
    defaultModel: 'meta-llama/Llama-Vision-Free',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Open-weight vision & code models at fast throughput.',
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    keysPageUrl: 'https://fireworks.ai/account/api-keys',
    defaultModel: 'accounts/fireworks/models/llama-v3p2-90b-vision-instruct',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Production-grade serverless open-weight inference.',
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    baseUrl: 'https://api.x.ai/v1',
    keysPageUrl: 'https://console.x.ai/',
    defaultModel: 'grok-2-vision-1212',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Grok text & vision models via OpenAI-compatible API.',
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    baseUrl: 'https://api.cerebras.ai/v1',
    keysPageUrl: 'https://cloud.cerebras.ai/',
    defaultModel: 'llama-3.3-70b',
    supportsVision: false,
    authStyle: 'bearer',
    note: 'Extreme wafer-scale inference speeds for code audits.',
  },
  {
    id: 'sambanova',
    name: 'SambaNova Cloud',
    baseUrl: 'https://api.sambanova.ai/v1',
    keysPageUrl: 'https://cloud.sambanova.ai/apis',
    defaultModel: 'Meta-Llama-3.3-70B-Instruct',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Fast RDU-powered open models with free starter quota.',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    baseUrl: 'https://api.perplexity.ai',
    keysPageUrl: 'https://www.perplexity.ai/settings/api',
    defaultModel: 'sonar',
    supportsVision: false,
    authStyle: 'bearer',
    note: 'Web-grounded Sonar API models.',
  },
  {
    id: 'cohere',
    name: 'Cohere',
    baseUrl: 'https://api.cohere.com/compatibility/v1',
    keysPageUrl: 'https://dashboard.cohere.com/api-keys',
    defaultModel: 'command-a-03-2025',
    supportsVision: false,
    authStyle: 'bearer',
    note: 'Enterprise Command series via OpenAI compatibility endpoint.',
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    keysPageUrl: 'https://cloud.siliconflow.cn/account/ak',
    defaultModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Cost-effective Qwen VL & DeepSeek hosting.',
  },
  {
    id: 'deepinfra',
    name: 'DeepInfra',
    baseUrl: 'https://api.deepinfra.com/v1/openai',
    keysPageUrl: 'https://deepinfra.com/dash/api_keys',
    defaultModel: 'meta-llama/Llama-3.2-90B-Vision-Instruct',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Pay-per-token open-weight vision & coding API.',
  },
  {
    id: 'hyperbolic',
    name: 'Hyperbolic',
    baseUrl: 'https://api.hyperbolic.xyz/v1',
    keysPageUrl: 'https://app.hyperbolic.xyz/settings',
    defaultModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Affordable decentralized GPU inference for Qwen & Llama.',
  },
  {
    id: 'nebius',
    name: 'Nebius AI Studio',
    baseUrl: 'https://api.studio.nebius.ai/v1',
    keysPageUrl: 'https://studio.nebius.ai/settings/api-keys',
    defaultModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'High-speed European AI Studio hosting.',
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    baseUrl: 'https://router.huggingface.co/v1',
    keysPageUrl: 'https://huggingface.co/settings/tokens',
    defaultModel: 'meta-llama/Llama-3.2-11B-Vision-Instruct',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Unified HF Inference Router across thousands of open models.',
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    baseUrl: 'http://localhost:11434/v1',
    keysPageUrl: 'https://ollama.com/download',
    defaultModel: 'llama3.2-vision',
    supportsVision: true,
    authStyle: 'none',
    note: '100% private local models on your own GPU/CPU — zero API cost.',
    customBaseUrl: true,
  },
  {
    id: 'custom',
    name: 'Custom Provider',
    baseUrl: '',
    keysPageUrl: '',
    defaultModel: '',
    supportsVision: true,
    authStyle: 'bearer',
    note: 'Any OpenAI-compatible /v1 endpoint (vLLM, LiteLLM, Azure proxy, self-hosted).',
    customBaseUrl: true,
  },
];

export const DEMO_AI_CAP = 8;
const BYOK_STORAGE_KEY = 'probe_byok_config_v1';

export interface ByokConfig {
  enabled: boolean;
  providerId: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchedModels: string[];
}

export const DEFAULT_BYOK_CONFIG: ByokConfig = {
  enabled: false,
  providerId: 'openrouter',
  baseUrl: 'https://openrouter.ai/api/v1',
  apiKey: '',
  model: 'nvidia/nemotron-3.5-super-vl:free',
  fetchedModels: [],
};

export function getProviderSpec(id: string): AiProviderSpec {
  return TOP_AI_PROVIDERS.find((p) => p.id === id) ?? TOP_AI_PROVIDERS[0]!;
}

export function useByokConfig(): [ByokConfig, (next: ByokConfig) => void, () => void] {
  const [config, setConfigState] = useState<ByokConfig>(DEFAULT_BYOK_CONFIG);

  useEffect(() => {
    const sync = () => {
      try {
        const raw = window.localStorage.getItem(BYOK_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<ByokConfig>;
          setConfigState({
            ...DEFAULT_BYOK_CONFIG,
            ...parsed,
            fetchedModels: Array.isArray(parsed.fetchedModels) ? parsed.fetchedModels : [],
          });
        }
      } catch {
        // ignore corrupted storage
      }
    };
    sync();
    window.addEventListener('probe-byok-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('probe-byok-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const setConfig = (next: ByokConfig) => {
    setConfigState(next);
    try {
      window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('probe-byok-changed'));
    } catch {
      // ignore quota errors
    }
  };

  const clearConfig = () => setConfig(DEFAULT_BYOK_CONFIG);

  return [config, setConfig, clearConfig];
}
