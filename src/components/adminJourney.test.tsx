// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { useGa1a } from '../lib/store';
import { createProject, makeObject } from '../lib/domain';
import { buildFullBackup } from '../lib/admin';

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: false,
  getSupabaseClient: () => null,
  SUPABASE_SETUP_HINT: 'test stub (offline)',
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;

async function until(pred: () => boolean, what: string, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (pred()) return;
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
  }
  throw new Error(`Timed out waiting for: ${what}\n--- DOM ---\n${container.textContent?.slice(0, 1200)}`);
}

function findButton(text: string): HTMLButtonElement {
  const btn = [...container.querySelectorAll('button')].find((b) => b.textContent?.trim().includes(text));
  if (!btn) throw new Error(`button not found: ${text}\n--- DOM ---\n${container.textContent?.slice(0, 800)}`);
  return btn;
}

async function click(el: HTMLElement): Promise<void> {
  await act(async () => { el.click(); });
}

beforeAll(async () => {
  window.scrollTo = () => undefined;
  localStorage.clear();
  window.location.hash = '#/admin';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(createElement(App)); });
  await until(() => container.textContent?.includes('auth self-check') ?? false, 'admin overview');
});

afterAll(async () => {
  await act(async () => { root.unmount(); });
});

describe('DOM journey: admin console', () => {
  it('overview shows health cards and the sign-up self-check (local mode)', () => {
    expect(container.textContent).toContain('Local projects');
    expect(container.textContent).toContain('Cloud accounts NOT configured in this build');
    expect(container.textContent).toContain('Google sign-in hidden');
  });

  it('projects tab validates, inspects and repairs a corrupted project', async () => {
    const p = createProject('Broken bridge', 'core', 'blank', 'metric');
    const a = makeObject('box', { name: 'Deck', position: [0, 1, 0], size: [4, 0.4, 1] });
    const b = makeObject('box', { name: 'Pier', position: [2, 0.5, 0], size: [0.5, 1, 0.5] });
    b.id = a.id; // corrupt: duplicate id
    p.objects = [a, b];
    await act(async () => { useGa1a.setState({ projects: [p] }); });

    await click(findButton('Projects'));
    await until(() => container.textContent?.includes('Broken bridge') ?? false, 'project row');

    await click(findButton('Inspect'));
    await until(() => container.textContent?.includes('Duplicate object id') ?? false, 'scan finding');

    await click(findButton('Repair'));
    await until(() => container.textContent?.includes('Repair report') ?? false, 'repair report');
    expect(container.textContent).toContain('Renamed duplicate object id');

    const repaired = useGa1a.getState().projects.find((x) => x.id === p.id);
    expect(repaired).toBeTruthy();
    expect(new Set(repaired!.objects.map((o) => o.id)).size).toBe(2);
  });

  it('diagnostics tab reports an empty error log honestly', async () => {
    await click(findButton('Diagnostics'));
    await until(() => container.textContent?.includes('No errors captured') ?? false, 'empty diagnostics');
  });

  it('AI tab adds a preset provider, persists locally, and binds a task', async () => {
    await click(findButton('AI configuration'));
    await until(() => container.textContent?.includes('bring your own key') ?? false, 'AI panel');

    await click(findButton('Ollama (this machine)'));
    await until(() => (useGa1a.getState().aiConfig.providers.length === 1), 'provider added');
    const stored = localStorage.getItem('ga1a.ai.v1') ?? '';
    expect(stored).toContain('localhost:11434');

    const firstCheckbox = container.querySelectorAll('.ai-binding-row input[type="checkbox"]')[0] as HTMLInputElement;
    expect(firstCheckbox).toBeTruthy();
    await click(firstCheckbox);
    await until(() => useGa1a.getState().aiConfig.tasks.assistant?.enabled === true, 'assistant binding enabled');
    expect(useGa1a.getState().aiConfig.tasks.assistant?.model).toBe('llama3.1');
  });

  it('maintenance restores a full backup through the file picker', async () => {
    const backupProject = createProject('Restored tower', 'architecture', 'blank', 'metric');
    const text = buildFullBackup([backupProject], []);
    const file = new File([text], 'ga1a-backup-test.json', { type: 'application/json' });

    await click(findButton('Maintenance'));
    await until(() => container.textContent?.includes('Backup & restore') ?? false, 'maintenance tab');

    const input = container.querySelector('input[type="file"][accept*=".json"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    await act(async () => {
      input.dispatchEvent(new window.Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 60));
    });

    await until(() => container.textContent?.includes('Restored 1 project') ?? false, 'restore confirmation');
    expect(useGa1a.getState().projects.some((p) => p.name === 'Restored tower')).toBe(true);
  });
});
