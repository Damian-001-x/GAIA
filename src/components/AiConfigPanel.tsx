import { useMemo, useState } from 'react';
import { Bot, Eye, EyeOff, KeyRound, Loader2, PlugZap, Plus, Trash2 } from 'lucide-react';
import { useGa1a } from '../lib/store';
import {
  AI_PROVIDER_PRESETS, AI_TASKS, createProviderId, maskKey, providerFromPreset,
  redactAiConfig, testProvider, validateAiConfig,
  type AiConfig, type AiProvider, type AiTaskId,
} from '../lib/aiConfig';
import { downloadFile } from '../lib/exporters';

/**
 * AI configuration centre (admin console tab): register BYOK providers and
 * bind models to GA1A tasks. Keys are stored only in this browser's
 * localStorage and sent only to the configured provider endpoint.
 */
export default function AiConfigPanel() {
  const cfg = useGa1a((s) => s.aiConfig);
  const setAiConfig = useGa1a((s) => s.setAiConfig);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; detail: string } | 'testing'>>({});
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({});

  const validation = useMemo(() => validateAiConfig(cfg), [cfg]);

  const patchProvider = (id: string, patch: Partial<AiProvider>) => {
    setAiConfig({ ...cfg, providers: cfg.providers.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  };
  const removeProvider = (id: string) => {
    const tasks = { ...cfg.tasks };
    (Object.keys(tasks) as AiTaskId[]).forEach((task) => {
      if (tasks[task]?.providerId === id) delete tasks[task];
    });
    setAiConfig({ providers: cfg.providers.filter((p) => p.id !== id), tasks });
  };
  const addProvider = (provider: AiProvider) => setAiConfig({ ...cfg, providers: [...cfg.providers, provider] });
  const patchBinding = (task: AiTaskId, patch: Partial<NonNullable<AiConfig['tasks'][AiTaskId]>>) => {
    const current = cfg.tasks[task] ?? { providerId: cfg.providers[0]?.id ?? '', model: '', enabled: false };
    setAiConfig({ ...cfg, tasks: { ...cfg.tasks, [task]: { ...current, ...patch } } });
  };

  const runTest = async (provider: AiProvider) => {
    setTestResults((r) => ({ ...r, [provider.id]: 'testing' }));
    const result = await testProvider(provider);
    setTestResults((r) => ({ ...r, [provider.id]: result }));
  };

  return (
    <div className="admin-stack">
      <section className="admin-card">
        <h3><Bot size={17} /> AI models — bring your own key</h3>
        <p className="fineprint">
          Register any OpenAI-compatible or Anthropic-compatible provider and bind a model to each GA1A task.
          API keys are stored <strong>only in this browser</strong> (localStorage), are sent only to the endpoint you
          configure here, and are stripped from every export/backup. Remote models give advisory text only —
          scene changes still come from GA1A’s deterministic local commands and your confirmation.
          With nothing configured, GA1A stays fully local.
        </p>
        {validation.errors.length > 0 && (
          <ul className="admin-alerts is-error">
            {validation.errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
        {validation.warnings.length > 0 && (
          <ul className="admin-alerts is-warn">
            {validation.warnings.map((w) => <li key={w}>{w}</li>)}
          </ul>
        )}
        <div className="row-gap wrap-gap">
          <span className="fineprint">Add from preset:</span>
          {AI_PROVIDER_PRESETS.map((preset) => (
            <button key={preset.name} className="btn ghost small" onClick={() => addProvider(providerFromPreset(preset))} title={preset.keyHint}>
              <Plus size={14} /> {preset.name}
            </button>
          ))}
          <button
            className="btn ghost small"
            onClick={() => addProvider({ id: createProviderId(), name: 'Custom provider', protocol: 'openai', baseUrl: 'https://api.example.com/v1', apiKey: '', models: [], enabled: true })}
          >
            <Plus size={14} /> Blank provider
          </button>
        </div>
      </section>

      {cfg.providers.map((provider) => {
        const test = testResults[provider.id];
        const preset = AI_PROVIDER_PRESETS.find((x) => x.baseUrl === provider.baseUrl);
        return (
          <section key={provider.id} className="admin-card ai-provider-card">
            <div className="admin-card-head">
              <strong>{provider.name || '(unnamed provider)'}</strong>
              <span className={`pill ${provider.enabled ? 'is-ok' : ''}`}>{provider.enabled ? 'enabled' : 'disabled'}</span>
              <span className="fineprint">{maskKey(provider.apiKey)}</span>
            </div>
            <div className="ai-grid">
              <label className="field"><span>Name</span>
                <input value={provider.name} onChange={(e) => patchProvider(provider.id, { name: e.target.value })} placeholder="My provider" />
              </label>
              <label className="field"><span>Protocol</span>
                <select value={provider.protocol} onChange={(e) => patchProvider(provider.id, { protocol: e.target.value as AiProvider['protocol'] })}>
                  <option value="openai">OpenAI-compatible (/chat/completions)</option>
                  <option value="anthropic">Anthropic (/messages)</option>
                </select>
              </label>
              <label className="field ai-span-2"><span>Base URL</span>
                <input value={provider.baseUrl} onChange={(e) => patchProvider(provider.id, { baseUrl: e.target.value })} placeholder="https://api.example.com/v1" className="mono-input" />
              </label>
              <label className="field ai-span-2"><span><KeyRound size={13} /> API key (this browser only)</span>
                <span className="pw-wrap">
                  <input
                    type={showKeys[provider.id] ? 'text' : 'password'}
                    value={provider.apiKey}
                    onChange={(e) => patchProvider(provider.id, { apiKey: e.target.value })}
                    placeholder={preset?.keyHint ?? 'Paste your API key'}
                    autoComplete="off"
                  />
                  <button type="button" className="icon-btn pw-eye" onClick={() => setShowKeys((s) => ({ ...s, [provider.id]: !s[provider.id] }))} aria-label={showKeys[provider.id] ? 'Hide API key' : 'Show API key'}>
                    {showKeys[provider.id] ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </span>
              </label>
              <label className="field ai-span-2"><span>Model ids (comma-separated)</span>
                <input
                  value={provider.models.join(', ')}
                  onChange={(e) => patchProvider(provider.id, { models: e.target.value.split(',').map((m) => m.trim()).filter(Boolean) })}
                  placeholder={provider.models[0] ?? 'e.g. gpt-4o-mini, llama3.1:8b'}
                  className="mono-input"
                />
              </label>
            </div>
            <div className="row-gap wrap-gap">
              <label className="checkline">
                <input type="checkbox" checked={provider.enabled} onChange={(e) => patchProvider(provider.id, { enabled: e.target.checked })} /> Enabled
              </label>
              <button className="btn ghost small" onClick={() => { void runTest(provider); }} disabled={test === 'testing'}>
                {test === 'testing' ? <><Loader2 size={14} className="spin" /> Testing…</> : <><PlugZap size={14} /> Test connection</>}
              </button>
              <button className="btn danger small" onClick={() => removeProvider(provider.id)}><Trash2 size={14} /> Remove</button>
            </div>
            {test && test !== 'testing' && (
              <p className={`test-result ${test.ok ? 'is-ok' : 'is-error'}`} role="status">{test.detail}</p>
            )}
          </section>
        );
      })}

      <section className="admin-card">
        <h3>Task bindings</h3>
        <p className="fineprint">Choose which model aids each part of the system. Unbound tasks keep their deterministic local behaviour.</p>
        <div className="admin-stack">
          {AI_TASKS.map((task) => {
            const binding = cfg.tasks[task.id];
            const provider = cfg.providers.find((p) => p.id === binding?.providerId);
            return (
              <div key={task.id} className="ai-binding-row">
                <div className="ai-binding-main">
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={Boolean(binding?.enabled)}
                      onChange={(e) => patchBinding(task.id, { enabled: e.target.checked, providerId: binding?.providerId ?? cfg.providers[0]?.id ?? '', model: binding?.model ?? cfg.providers[0]?.models[0] ?? '' })}
                    />
                    <strong>{task.label}</strong>
                  </label>
                  <p className="fineprint">{task.hint}</p>
                </div>
                <select
                  value={binding?.providerId ?? ''}
                  onChange={(e) => patchBinding(task.id, { providerId: e.target.value, model: cfg.providers.find((p) => p.id === e.target.value)?.models[0] ?? '' })}
                  aria-label={`${task.label} provider`}
                >
                  <option value="" disabled>Select provider…</option>
                  {cfg.providers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.enabled ? '' : ' (disabled)'}</option>)}
                </select>
                <input
                  value={binding?.model ?? ''}
                  onChange={(e) => patchBinding(task.id, { model: e.target.value })}
                  placeholder="Model id"
                  aria-label={`${task.label} model`}
                  list={provider ? `models-${provider.id}` : undefined}
                  className="mono-input"
                />
                {provider && (
                  <datalist id={`models-${provider.id}`}>
                    {provider.models.map((m) => <option key={m} value={m} />)}
                  </datalist>
                )}
              </div>
            );
          })}
        </div>
        <div className="row-gap">
          <button
            className="btn ghost small"
            onClick={() => downloadFile('ga1a-ai-config-redacted.json', JSON.stringify(redactAiConfig(cfg), null, 2), 'application/json')}
            title="Downloads providers + bindings with all API keys removed"
          >
            Export config (keys stripped)
          </button>
        </div>
      </section>
    </div>
  );
}
