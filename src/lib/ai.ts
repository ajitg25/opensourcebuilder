import { createNeon, type NeonChatModelId } from '@neon/ai-sdk-provider';
import { generateText } from 'ai';
import type { Env } from '@/env';

export interface BranchModelInfo {
  id: string;
  object?: string;
  owned_by?: string;
}

export function isAiGatewayConfigured(env?: Env): boolean {
  return Boolean(env?.NEON_AI_GATEWAY_BASE_URL && env?.NEON_AI_GATEWAY_TOKEN);
}

export async function listBranchModels(env?: Env): Promise<{
  ok: boolean;
  models: BranchModelInfo[];
  status: number;
  error?: string;
}> {
  if (!env?.NEON_AI_GATEWAY_BASE_URL || !env?.NEON_AI_GATEWAY_TOKEN) {
    return {
      ok: false,
      models: [],
      status: 503,
      error: 'NEON_AI_GATEWAY_BASE_URL or NEON_AI_GATEWAY_TOKEN is not configured.',
    };
  }

  const base = env.NEON_AI_GATEWAY_BASE_URL.replace(/\/+$/, '');
  const res = await fetch(`${base}/v1/models`, {
    headers: {
      Authorization: `Bearer ${env.NEON_AI_GATEWAY_TOKEN}`,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return {
      ok: false,
      models: [],
      status: res.status,
      error: errText || `AI Gateway /v1/models returned HTTP ${res.status}`,
    };
  }

  const json = (await res.json().catch(() => ({}))) as { data?: BranchModelInfo[]; models?: BranchModelInfo[] };
  const models = Array.isArray(json.data) ? json.data : Array.isArray(json.models) ? json.models : [];
  return { ok: true, models, status: res.status };
}

export async function callNeonGatewayModel(
  env: Env,
  options: { prompt: string; modelId?: NeonChatModelId }
): Promise<{ ok: boolean; model: string; text?: string; error?: string }> {
  if (!env.NEON_AI_GATEWAY_BASE_URL || !env.NEON_AI_GATEWAY_TOKEN) {
    return {
      ok: false,
      model: options.modelId ?? 'gpt-5-mini',
      error: 'Neon AI Gateway env vars are not set.',
    };
  }

  const modelId: NeonChatModelId = options.modelId ?? 'gpt-5-mini';
  const neonProvider = createNeon({
    baseURL: env.NEON_AI_GATEWAY_BASE_URL,
    apiKey: env.NEON_AI_GATEWAY_TOKEN,
  });

  try {
    const { text } = await generateText({
      model: neonProvider(modelId),
      prompt: options.prompt,
    });
    return { ok: true, model: modelId, text };
  } catch (err) {
    return {
      ok: false,
      model: modelId,
      error: err instanceof Error ? err.message : 'AI Gateway model call failed.',
    };
  }
}
