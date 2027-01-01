import { describe, expect, it } from 'vitest';
import {
  AI_PROVIDER_PRESETS, buildChatRequest, callChat, emptyAiConfig, isLocalBaseUrl,
  loadAiConfig, maskKey, parseChatResponse, providerFromPreset, redactAiConfig,
  resolveTask, saveAiConfig, validateAiConfig,
  type AiConfig, type AiProvider,
} from './aiConfig';

const openaiProvider = (over: Partial<AiProvider> = {}): AiProvider => ({
  id: 'p1', name: 'OpenAI', protocol: 'openai', baseUrl: 'https://api.openai.com/v1',
  apiKey: 'sk-test-secret', models: ['gpt-4o-mini'], enabled: true, ...over,
});
const anthropicProvider = (over: Partial<AiProvider> = {}): AiProvider => ({
  id: 'p2', name: 'Anthropic', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com/v1',
  apiKey: 'sk-ant-secret', models: ['claude-3-5-sonnet-latest'], enabled: true, ...over,
});
const cfgWith = (providers: AiProvider[], tasks: AiConfig['tasks'] = {}): AiConfig => ({ providers, tasks });

describe('ai config validation', () => {
  it('presets are well-formed; remote presets still need a key, local Ollama does not', () => {
    for (const preset of AI_PROVIDER_PRESETS) {
      const provider = providerFromPreset(preset);
      expect(provider.baseUrl).toMatch(/^https?:\/\//);
      expect(provider.models.length).toBeGreaterThan(0);
      const { errors } = validateAiConfig(cfgWith([provider]));
      if (isLocalBaseUrl(provider.baseUrl)) expect(errors).toEqual([]);
      else expect(errors.some((e) => e.includes('no API key'))).toBe(true);
    }
  });

  it('flags bad URLs, duplicate ids, plain-HTTP endpoints and dangling bindings', () => {
    const bad = cfgWith(
      [openaiProvider({ baseUrl: 'not a url' }), openaiProvider({ id: 'p1' })],
      { assistant: { providerId: 'missing', model: 'x', enabled: true } },
    );
    const { errors } = validateAiConfig(bad);
    expect(errors.some((e) => e.includes('invalid base URL'))).toBe(true);
    expect(errors.some((e) => e.includes('Duplicate provider'))).toBe(true);
    expect(errors.some((e) => e.includes('no longer exists'))).toBe(true);

    const { warnings } = validateAiConfig(cfgWith([openaiProvider({ baseUrl: 'http://ai.example.com/v1' })]));
    expect(warnings.some((w) => w.includes('plain HTTP'))).toBe(true);
  });

  it('redacts every API key while keeping structure usable', () => {
    const cfg = cfgWith([openaiProvider(), anthropicProvider()], { assistant: { providerId: 'p1', model: 'gpt-4o-mini', enabled: true } });
    const redacted = redactAiConfig(cfg);
    expect(redacted.providers.every((p) => p.apiKey === '')).toBe(true);
    expect(redacted.providers).toHaveLength(2);
    expect(redacted.tasks.assistant?.model).toBe('gpt-4o-mini');
    expect(JSON.stringify(redacted)).not.toContain('sk-test-secret');
  });

  it('resolveTask honours enabled flags, keys and localhost exceptions', () => {
    const bound = { assistant: { providerId: 'p1', model: 'gpt-4o-mini', enabled: true } };
    expect(resolveTask(cfgWith([openaiProvider()], bound), 'assistant')?.model).toBe('gpt-4o-mini');
    expect(resolveTask(cfgWith([openaiProvider()], { assistant: { providerId: 'p1', model: 'gpt-4o-mini', enabled: false } }), 'assistant')).toBeNull();
    expect(resolveTask(cfgWith([openaiProvider({ enabled: false })], bound), 'assistant')).toBeNull();
    expect(resolveTask(cfgWith([openaiProvider({ apiKey: '' })], bound), 'assistant')).toBeNull();
    const ollama = openaiProvider({ id: 'p9', baseUrl: 'http://localhost:11434/v1', apiKey: '' });
    expect(resolveTask(cfgWith([ollama], { assistant: { providerId: 'p9', model: 'llama3.1', enabled: true } }), 'assistant')?.provider.id).toBe('p9');
    expect(resolveTask(emptyAiConfig(), 'triage')).toBeNull();
  });

  it('saves and reloads through storage; garbage storage yields an empty config', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
    const cfg = cfgWith([openaiProvider()]);
    expect(saveAiConfig(cfg, storage)).toBe(true);
    expect(loadAiConfig(storage).providers[0].apiKey).toBe('sk-test-secret');
    store.set('ga1a.ai.v1', '{broken');
    expect(loadAiConfig(storage)).toEqual({ providers: [], tasks: {} });
  });

  it('masks keys for display', () => {
    expect(maskKey('sk-test-secret')).toBe('sk-••••••ret');
    expect(maskKey('')).toBe('(no key)');
    expect(maskKey('short')).toBe('••••••••');
  });
});

describe('chat request/response shaping', () => {
  it('builds OpenAI-compatible requests with bearer auth', () => {
    const spec = buildChatRequest(openaiProvider(), 'gpt-4o-mini', [{ role: 'user', content: 'hi' }]);
    expect(spec.url).toBe('https://api.openai.com/v1/chat/completions');
    const headers = spec.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer sk-test-secret');
    const body = JSON.parse(spec.init.body as string) as { model: string; messages: unknown[] };
    expect(body.model).toBe('gpt-4o-mini');
    expect(body.messages).toHaveLength(1);
  });

  it('builds Anthropic requests with system split out and browser-access header', () => {
    const spec = buildChatRequest(anthropicProvider(), 'claude-3-5-sonnet-latest', [
      { role: 'system', content: 'Be helpful.' },
      { role: 'user', content: 'hi' },
    ]);
    expect(spec.url).toBe('https://api.anthropic.com/v1/messages');
    const headers = spec.init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('sk-ant-secret');
    expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    const body = JSON.parse(spec.init.body as string) as { system?: string; messages: { role: string }[]; max_tokens: number };
    expect(body.system).toBe('Be helpful.');
    expect(body.messages).toEqual([{ role: 'user', content: 'hi' }]);
    expect(body.max_tokens).toBeGreaterThan(0);
  });

  it('parses both response shapes and rejects empty ones', () => {
    expect(parseChatResponse('openai', { choices: [{ message: { content: ' hello ' } }] })).toBe('hello');
    expect(parseChatResponse('anthropic', { content: [{ type: 'text', text: 'hi' }, { type: 'tool_use' }] })).toBe('hi');
    expect(() => parseChatResponse('openai', { choices: [] })).toThrow('no text content');
    expect(() => parseChatResponse('anthropic', {})).toThrow('no text content');
  });
});

describe('callChat with stubbed fetch', () => {
  const boundCfg = cfgWith([openaiProvider()], { assistant: { providerId: 'p1', model: 'gpt-4o-mini', enabled: true } });
  const fakeFetch = (impl: (url: string, init?: RequestInit) => Promise<unknown>) =>
    (async (url: unknown, init?: RequestInit) => impl(String(url), init)) as unknown as typeof fetch;

  it('returns labelled text on success', async () => {
    const fetchImpl = fakeFetch(async () => ({
      ok: true, status: 200,
      text: async () => JSON.stringify({ choices: [{ message: { content: 'Try a beam.' } }] }),
    }));
    const res = await callChat(boundCfg, 'assistant', [{ role: 'user', content: 'help' }], { fetchImpl });
    expect(res.text).toBe('Try a beam.');
    expect(res.providerName).toBe('OpenAI');
    expect(res.model).toBe('gpt-4o-mini');
  });

  it('maps HTTP and network failures to friendly errors', async () => {
    const unauth = fakeFetch(async () => ({ ok: false, status: 401, text: async () => JSON.stringify({ error: { message: 'bad key' } }) }));
    await expect(callChat(boundCfg, 'assistant', [{ role: 'user', content: 'x' }], { fetchImpl: unauth }))
      .rejects.toThrow('rejected the API key');

    const offline = fakeFetch(async () => { throw new TypeError('Failed to fetch'); });
    await expect(callChat(boundCfg, 'assistant', [{ role: 'user', content: 'x' }], { fetchImpl: offline }))
      .rejects.toThrow('Could not reach the AI provider');
  });

  it('throws a configuration error when nothing is bound', async () => {
    await expect(callChat(emptyAiConfig(), 'assistant', [{ role: 'user', content: 'x' }])).rejects.toThrow('No AI model is configured');
  });
});
