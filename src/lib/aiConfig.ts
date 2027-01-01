/**
 * AI configuration system — bring-your-own-model registry for GA1A.
 *
 * Multiple AI providers/models can be registered here and bound to named
 * system tasks (assistant, realism summaries, repair explanations, error
 * triage). The deterministic local assistant remains the default and the
 * only path that mutates the scene; remote models are advisory and their
 * answers are always labelled with the provider + model that produced them.
 *
 * Key handling (non-negotiable):
 * - API keys live ONLY in this browser's localStorage (`ga1a.ai.v1`).
 * - They are sent only to the provider endpoint the user configured.
 * - `redactAiConfig()` strips every key before any export/backup/diagnostics.
 * - No key is ever a VITE_ variable, bundled, or sent to Supabase.
 */

export type AiProtocol = 'openai' | 'anthropic';

export interface AiProvider {
  id: string;
  name: string;
  protocol: AiProtocol;
  /** API base, e.g. https://api.openai.com/v1 or http://localhost:11434/v1 */
  baseUrl: string;
  /** Stored only in localStorage; may be empty for keyless local endpoints. */
  apiKey: string;
  models: string[];
  enabled: boolean;
}

export type AiTaskId = 'assistant' | 'realism' | 'repair' | 'triage';

export const AI_TASKS: { id: AiTaskId; label: string; hint: string }[] = [
  { id: 'assistant', label: 'Assistant answers', hint: 'Advisory chat in the Studio assistant drawer. Scene-changing commands still come from the local deterministic parser and need your confirmation.' },
  { id: 'realism', label: 'Realism summaries', hint: 'Plain-language summary of the Review drawer evidence report.' },
  { id: 'repair', label: 'Repair explanations', hint: 'Explains admin-console repair findings and what each fix changed.' },
  { id: 'triage', label: 'Error triage', hint: 'Summarises the captured error log in the admin console diagnostics.' },
];

export interface AiTaskBinding {
  providerId: string;
  model: string;
  enabled: boolean;
}

export interface AiConfig {
  providers: AiProvider[];
  tasks: Partial<Record<AiTaskId, AiTaskBinding>>;
}

export const AI_CONFIG_STORAGE_KEY = 'ga1a.ai.v1';

export function createProviderId(): string {
  return `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface AiProviderPreset {
  name: string;
  protocol: AiProtocol;
  baseUrl: string;
  models: string[];
  keyHint: string;
}

/** One-click starting points. Keys are always pasted in by the user afterwards. */
export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  { name: 'OpenAI', protocol: 'openai', baseUrl: 'https://api.openai.com/v1', models: ['gpt-4o-mini', 'gpt-4o'], keyHint: 'Paste an sk-… key from platform.openai.com' },
  { name: 'Anthropic Claude', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', models: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'], keyHint: 'Paste an sk-ant-… key from console.anthropic.com' },
  { name: 'OpenRouter', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1', models: ['openai/gpt-4o-mini'], keyHint: 'Paste a key from openrouter.ai (any OpenAI-compatible model)' },
  { name: 'Ollama (this machine)', protocol: 'openai', baseUrl: 'http://localhost:11434/v1', models: ['llama3.1'], keyHint: 'Local Ollama needs no key — run `ollama serve` first' },
];

export function providerFromPreset(preset: AiProviderPreset): AiProvider {
  return {
    id: createProviderId(),
    name: preset.name,
    protocol: preset.protocol,
    baseUrl: preset.baseUrl,
    apiKey: '',
    models: [...preset.models],
    enabled: true,
  };
}

export function emptyAiConfig(): AiConfig {
  return { providers: [], tasks: {} };
}

export function loadAiConfig(storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): AiConfig {
  try {
    const raw = storage?.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return emptyAiConfig();
    const parsed = JSON.parse(raw) as AiConfig;
    if (!parsed || !Array.isArray(parsed.providers)) return emptyAiConfig();
    return { providers: parsed.providers, tasks: parsed.tasks ?? {} };
  } catch {
    return emptyAiConfig();
  }
}

export function saveAiConfig(cfg: AiConfig, storage: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): boolean {
  try {
    storage?.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    return true;
  } catch {
    return false;
  }
}

/** Deep copy with every API key removed — safe for export/backup/diagnostics. */
export function redactAiConfig(cfg: AiConfig): AiConfig {
  return {
    providers: cfg.providers.map((p) => ({ ...p, apiKey: '', models: [...p.models] })),
    tasks: { ...cfg.tasks },
  };
}

export function isLocalBaseUrl(baseUrl: string): boolean {
  try {
    const u = new URL(baseUrl);
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1';
  } catch {
    return false;
  }
}

export function validateAiConfig(cfg: AiConfig): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const ids = new Set<string>();
  for (const p of cfg.providers) {
    if (ids.has(p.id)) errors.push(`Duplicate provider id “${p.id}”.`);
    ids.add(p.id);
    if (!p.name.trim()) errors.push('A provider has no name.');
    if (p.protocol !== 'openai' && p.protocol !== 'anthropic') errors.push(`Provider “${p.name}” has an unknown protocol.`);
    let url: URL | null = null;
    try { url = new URL(p.baseUrl); } catch { /* handled below */ }
    if (!url) errors.push(`Provider “${p.name}” has an invalid base URL.`);
    else if (url.protocol === 'http:' && !isLocalBaseUrl(p.baseUrl)) {
      warnings.push(`Provider “${p.name}” uses plain HTTP — its API key would travel unencrypted. Use HTTPS.`);
    }
    if (!p.apiKey.trim() && url && !isLocalBaseUrl(p.baseUrl)) {
      errors.push(`Provider “${p.name}” has no API key (local endpoints excepted). Paste your key in the admin console.`);
    }
    if (p.enabled && p.models.length === 0) warnings.push(`Provider “${p.name}” lists no models yet.`);
  }
  for (const task of AI_TASKS) {
    const b = cfg.tasks[task.id];
    if (b?.enabled && !cfg.providers.some((p) => p.id === b.providerId)) {
      errors.push(`Task “${task.label}” is bound to a provider that no longer exists.`);
    }
  }
  return { errors, warnings };
}

/** The enabled provider+model for a task, or null when unbound/unusable. */
export function resolveTask(cfg: AiConfig, task: AiTaskId): { provider: AiProvider; model: string } | null {
  const binding = cfg.tasks[task];
  if (!binding?.enabled) return null;
  const provider = cfg.providers.find((p) => p.id === binding.providerId);
  if (!provider?.enabled) return null;
  const model = binding.model.trim();
  if (!model) return null;
  if (!provider.apiKey.trim() && !isLocalBaseUrl(provider.baseUrl)) return null;
  return { provider, model };
}

export interface AiChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

export interface ChatRequestSpec { url: string; init: RequestInit }

/** Pure request builder for both protocols (unit-tested without network). */
export function buildChatRequest(provider: AiProvider, model: string, messages: AiChatMessage[]): ChatRequestSpec {
  const base = provider.baseUrl.replace(/\/+$/, '');
  if (provider.protocol === 'anthropic') {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const turns = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content }));
    return {
      url: `${base}/messages`,
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': provider.apiKey,
          'anthropic-version': '2023-06-01',
          // Required for direct browser calls to the Anthropic API.
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({ model, max_tokens: 1024, ...(system ? { system } : {}), messages: turns }),
      },
    };
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (provider.apiKey.trim()) headers.Authorization = `Bearer ${provider.apiKey}`;
  return {
    url: `${base}/chat/completions`,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, messages, temperature: 0.4 }),
    },
  };
}

/** Pure response parser for both protocols (unit-tested without network). */
export function parseChatResponse(protocol: AiProtocol, json: unknown): string {
  if (!json || typeof json !== 'object') throw new Error('Empty response from the AI provider.');
  const j = json as Record<string, unknown>;
  if (protocol === 'anthropic') {
    const content = j.content;
    if (Array.isArray(content)) {
      const text = content
        .filter((b) => b && typeof b === 'object' && (b as { type?: unknown }).type === 'text')
        .map((b) => String((b as { text?: unknown }).text ?? ''))
        .join('')
        .trim();
      if (text) return text;
    }
    throw new Error('The AI provider returned no text content.');
  }
  const choices = j.choices as { message?: { content?: unknown } }[] | undefined;
  const text = typeof choices?.[0]?.message?.content === 'string' ? choices[0].message.content.trim() : '';
  if (text) return text;
  throw new Error('The AI provider returned no text content.');
}

function providerErrorMessage(status: number, bodyText: string): string {
  let detail = '';
  try {
    const j = JSON.parse(bodyText) as { error?: { message?: string }; message?: string };
    detail = j.error?.message ?? j.message ?? '';
  } catch { /* non-JSON body */ }
  const clean = detail.slice(0, 200);
  if (status === 401 || status === 403) return `The provider rejected the API key (HTTP ${status})${clean ? `: ${clean}` : '.'}`;
  if (status === 404) return `Model or endpoint not found (HTTP 404)${clean ? `: ${clean}` : '. Check the base URL and model id.'}`;
  if (status === 429) return `Rate limited by the provider (HTTP 429)${clean ? `: ${clean}` : '. Wait a moment and retry.'}`;
  return `Provider request failed (HTTP ${status})${clean ? `: ${clean}` : '.'}`;
}

export interface AiChatResult { text: string; providerName: string; model: string }

/**
 * Call the model bound to a task. Throws friendly errors; callers fall back
 * to deterministic local behaviour. `fetchImpl` is injectable for tests.
 */
export async function callChat(
  cfg: AiConfig,
  task: AiTaskId,
  messages: AiChatMessage[],
  opts?: { timeoutMs?: number; fetchImpl?: typeof fetch; signal?: AbortSignal },
): Promise<AiChatResult> {
  const resolved = resolveTask(cfg, task);
  if (!resolved) throw new Error('No AI model is configured for this task (Admin console → AI configuration).');
  const { provider, model } = resolved;
  const spec = buildChatRequest(provider, model, messages);
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts?.timeoutMs ?? 30_000);
  const onAbort = () => controller.abort();
  opts?.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetchImpl(spec.url, { ...spec.init, signal: controller.signal });
    const bodyText = await res.text();
    if (!res.ok) throw new Error(providerErrorMessage(res.status, bodyText));
    let json: unknown;
    try { json = JSON.parse(bodyText); } catch { throw new Error('The AI provider did not return JSON.'); }
    return { text: parseChatResponse(provider.protocol, json), providerName: provider.name, model };
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('The AI request timed out — the provider may be busy or unreachable from this browser.');
    if (e instanceof TypeError) throw new Error('Could not reach the AI provider from this browser (network/CORS). Check the base URL, and that the provider allows browser calls.');
    throw e;
  } finally {
    clearTimeout(timer);
    opts?.signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Cheap reachability check for the admin console: list models when the
 * provider supports it, otherwise fall back to a one-word chat ping.
 */
export async function testProvider(
  provider: AiProvider,
  opts?: { fetchImpl?: typeof fetch },
): Promise<{ ok: boolean; detail: string }> {
  const fetchImpl = opts?.fetchImpl ?? fetch;
  const base = provider.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = {};
  if (provider.protocol === 'anthropic') {
    if (provider.apiKey) headers['x-api-key'] = provider.apiKey;
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
  } else if (provider.apiKey.trim()) {
    headers.Authorization = `Bearer ${provider.apiKey}`;
  }
  try {
    const res = await fetchImpl(`${base}/models`, { method: 'GET', headers });
    if (res.ok) {
      const j = (await res.json().catch(() => null)) as { data?: unknown[] } | null;
      const count = Array.isArray(j?.data) ? j.data.length : null;
      return { ok: true, detail: count !== null ? `Reachable — ${count} model(s) listed.` : 'Reachable.' };
    }
    // Some providers (notably Anthropic-compatible gateways) lack /models;
    // fall through to a tiny chat ping when a model is known.
    const model = provider.models[0];
    if (!model) return { ok: false, detail: `Models endpoint returned HTTP ${res.status}. Add a model id, then test again.` };
    const spec = buildChatRequest(provider, model, [{ role: 'user', content: 'Reply with the single word: OK' }]);
    const ping = await fetchImpl(spec.url, spec.init);
    if (ping.ok) return { ok: true, detail: `Reachable (chat ping with ${model} succeeded).` };
    return { ok: false, detail: providerErrorMessage(ping.status, await ping.text().catch(() => '')) };
  } catch (e) {
    if (e instanceof TypeError) return { ok: false, detail: 'Network/CORS failure reaching this endpoint from the browser. Check the base URL and provider browser-access settings.' };
    return { ok: false, detail: `Test failed: ${(e as Error).message}` };
  }
}

/** Mask a key for display: first/last 3 chars only. */
export function maskKey(key: string): string {
  const k = key.trim();
  if (!k) return '(no key)';
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 3)}••••••${k.slice(-3)}`;
}
