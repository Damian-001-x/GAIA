// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import { useGa1a } from '../lib/store';

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: false,
  getSupabaseClient: () => null,
  SUPABASE_SETUP_HINT: 'test stub (offline)',
}));

// WebGL is unavailable in jsdom — stub the 3D viewport, keep everything else real.
vi.mock('./Viewport3D', () => ({
  default: (props: Record<string, unknown>) => createElement(
    'div',
    { 'data-testid': 'viewport-stub' },
    createElement('span', null, '3D viewport (stubbed in DOM tests)'),
    props.measureMode === true
      ? createElement(
          'button',
          {
            onClick: () => (props.onMeasureComplete as ((a: number[], b: number[]) => void) | undefined)?.([0, 0, 0], [2, 0, 0]),
          },
          'Complete measure',
        )
      : null,
  ),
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
  if (!btn) throw new Error(`button not found: ${text}`);
  return btn;
}

async function click(el: HTMLElement): Promise<void> {
  await act(async () => { el.click(); });
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
}

beforeAll(async () => {
  window.scrollTo = () => undefined;
  window.location.hash = '#/app';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(createElement(App)); });
  await until(() => container.textContent?.includes('Your projects') ?? false, 'dashboard');
});

afterAll(async () => {
  await act(async () => { root.unmount(); });
});

describe('DOM journey: dashboard → studio → model → plan → measure → review', () => {
  const projectId = () => useGa1a.getState().activeId;
  const activeProject = () => useGa1a.getState().projects.find((p) => p.id === projectId());

  it('creates a project from the dashboard form', async () => {
    const input = container.querySelector<HTMLInputElement>('input[placeholder="e.g. Depot layout concept"]');
    expect(input).toBeTruthy();
    await act(async () => { setInputValue(input!, 'Journey depot'); });
    await click(findButton('Create & open studio'));
    await until(() => (container.textContent?.includes('Add objects') ?? false), 'studio palette');
    expect(activeProject()?.name).toBe('Journey depot');
    expect(container.querySelector('[data-testid="viewport-stub"]')).toBeTruthy();
  });

  it('adds a box from the palette and shows it in the tree + properties', async () => {
    const before = activeProject()!.objects.length;
    await click(findButton('Box'));
    await until(() => (activeProject()?.objects.length ?? 0) === before + 1, 'box added');
    const name = activeProject()!.objects[before].name;
    await click(findButton(name));
    await until(() => container.textContent?.includes('Properties'), 'properties panel');
  });

  it('switches to the 2D plan and renders the drawing SVG', async () => {
    await click(findButton('2D plan'));
    await until(() => container.querySelector('.centre svg') !== null, 'plan svg');
  });

  it('completes a measurement through the measure tool', async () => {
    await click(findButton('3D'));
    await click([...container.querySelectorAll('button')].find((b) => b.textContent?.includes('Measure'))!);
    await click(findButton('Complete measure'));
    await until(() => (activeProject()?.measurements ?? []).length >= 1, 'measurement recorded');
  });

  it('opens the realism Review drawer', async () => {
    await click(findButton('Review'));
    await until(() => container.textContent?.includes('Realism review'), 'review drawer');
  });

  it('opens the Comments & sharing drawer', async () => {
    await click(findButton('Review')); // close review
    await click([...container.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith('Comments') || b.textContent?.includes('Comments'))!);
    await until(() => container.textContent?.includes('Comments & sharing'), 'comments drawer');
  });

  it('toggles full-screen design window on the whole studio root (all tools inside)', async () => {
    // jsdom has no Fullscreen API — stub the element/document surface.
    const studioRoot = container.querySelector('.studio') as HTMLElement;
    expect(studioRoot).toBeTruthy();
    let fakeFull: Element | null = null;
    const req = vi.fn(function (this: HTMLElement) {
      fakeFull = this;
      document.dispatchEvent(new window.Event('fullscreenchange'));
      return Promise.resolve();
    });
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { configurable: true, value: req });
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fakeFull });
    const exit = vi.fn(() => {
      fakeFull = null;
      document.dispatchEvent(new window.Event('fullscreenchange'));
      return Promise.resolve();
    });
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit });

    // Both entry points exist: topbar button + viewport-corner overlay button.
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('button[aria-label="Toggle full screen design window"]')];
    expect(buttons.length).toBe(2);

    await click(buttons[0]);
    expect(req).toHaveBeenCalledTimes(1);
    expect(fakeFull).toBe(studioRoot); // the whole studio, not just the canvas
    await until(() => buttons[0].getAttribute('aria-pressed') === 'true', 'fullscreen pressed state');

    // Exit via the F shortcut (handler ignores typing in fields).
    await act(async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'f', bubbles: true })); });
    expect(exit).toHaveBeenCalledTimes(1);
    await until(() => buttons[0].getAttribute('aria-pressed') === 'false', 'fullscreen exited state');
  });
});
