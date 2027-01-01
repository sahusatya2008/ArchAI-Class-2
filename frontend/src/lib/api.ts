// Typed client for the local ArchAI Studio backend. No external services.

import type {
  Land,
  PlanConfig,
  PlanResponse,
  PromptResponse,
  ScenarioResponse,
  Simulation,
  StudioData,
} from '../types';

export const API_BASE: string =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL ?? 'http://localhost:8000/api/v1';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 20000): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      let detail = `Request failed (${res.status})`;
      try {
        const body = (await res.json()) as { detail?: string };
        if (body?.detail) detail = String(body.detail);
      } catch {
        // ignore body parse failure
      }
      throw new ApiError(detail, res.status);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('The local engine took too long to respond.', 408);
    }
    throw new ApiError('Cannot reach the local ArchAI engine.', 0);
  } finally {
    window.clearTimeout(timer);
  }
}

export interface CatalogResponse {
  templates: unknown[];
  rooms: Record<string, unknown>;
  features: Record<string, unknown>;
  soils: Record<string, unknown>;
  styles: Record<string, unknown>;
  engine: { name: string; version: string; offline: boolean };
}

export const api = {
  catalog: () => request<CatalogResponse>('/studio/catalog', { method: 'GET' }, 8000),

  plan: (land: Partial<Land>, config: PlanConfig) =>
    request<PlanResponse>('/studio/plan', {
      method: 'POST',
      body: JSON.stringify({ land, config }),
    }),

  simulate: (state: StudioData) =>
    request<{ simulation: Simulation }>('/studio/simulate', {
      method: 'POST',
      body: JSON.stringify({ state }),
    }),

  scenario: (state: StudioData, action: string) =>
    request<ScenarioResponse>('/studio/scenario', {
      method: 'POST',
      body: JSON.stringify({ state, action }),
    }),

  prompt: (prompt: string, state?: StudioData | null) =>
    request<PromptResponse>('/studio/prompt', {
      method: 'POST',
      body: JSON.stringify({ prompt, state: state ?? null }),
    }, 25000),
};
