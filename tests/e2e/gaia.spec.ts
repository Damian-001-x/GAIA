import { expect, test, type Page } from '@playwright/test';

/** §19.2 first vertical slice, end to end in a real browser. */

const treeRows = (page: Page) => page.locator('.tree-row');

async function createProject(page: Page, name: string): Promise<void> {
  await page.goto('/#/app');
  await expect(page.getByText('Your projects')).toBeVisible();
  await page.getByPlaceholder('e.g. Depot layout concept').fill(name);
  await page.getByRole('button', { name: /Create & open studio/ }).click();
  await expect(page.getByText('Add objects')).toBeVisible();
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect(treeRows(page).first()).toBeVisible();
}

/**
 * Add a primitive and return the expected tree-row count. Counts are
 * relative because the blank template already contains a Ground slab.
 */
async function addPrimitive(page: Page, kind: 'Box' | 'Cylinder'): Promise<number> {
  const rows = treeRows(page);
  const expected = (await rows.count()) + 1;
  await page.locator(`.palette-btn[title="Add ${kind}"]`).click();
  await expect(rows).toHaveCount(expected);
  return expected;
}

async function storedCounts(page: Page): Promise<{ objects: number; sketches: number }> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('ga1a.projects.v1');
    const projects = raw ? (JSON.parse(raw) as Array<{ objects?: unknown[]; sketches?: unknown[] }>) : [];
    return {
      objects: projects.reduce((n, p) => n + (p.objects?.length ?? 0), 0),
      sketches: projects.reduce((n, p) => n + (p.sketches?.length ?? 0), 0),
    };
  });
}

test('landing page loads without breaking the hash routes', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/GA1A/i);
  await expect(page.getByText('One connected project.')).toBeVisible();
  // Deep links used across the app must keep working.
  await page.goto('/#/app');
  await expect(page.getByText('Your projects')).toBeVisible();
});

test('dashboard → create → studio → add/select → properties → 2D plan', async ({ page }) => {
  await createProject(page, 'E2E depot');
  await addPrimitive(page, 'Box');
  await page.locator('.tree-main', { hasText: /^Box \d+/ }).click();
  await expect(page.getByText('Properties')).toBeVisible();
  await page.getByRole('button', { name: '2D plan' }).click();
  const plan = page.locator('.plan-svg').first();
  await expect(plan).toBeVisible();
  await expect(plan).toContainText('X=0');
});

test('objects persist across a full page reload (local save path)', async ({ page }) => {
  await createProject(page, 'E2E persistence');
  await addPrimitive(page, 'Box');
  const expected = await addPrimitive(page, 'Cylinder');
  // Autosave is debounced — wait until the local write actually lands.
  await expect.poll(async () => (await storedCounts(page)).objects, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(expected);
  await page.reload();
  await expect(page.getByText('Add objects')).toBeVisible();
  await expect(treeRows(page)).toHaveCount(expected);
});

test('sketch canvas creates a persistent sketch entity', async ({ page }) => {
  await createProject(page, 'E2E sketch');
  await page.getByRole('button', { name: /^Sketch$/ }).click();
  const canvas = page.locator('.sketch-svg');
  await expect(canvas).toBeVisible();
  await page.locator('.sketch-tools').getByRole('button', { name: /Line/ }).click();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Sketch canvas has no bounding box.');
  await canvas.click({ position: { x: box.width * 0.3, y: box.height * 0.4 } });
  await canvas.click({ position: { x: box.width * 0.62, y: box.height * 0.4 } });
  await expect(page.locator('.plan-wrap .pill').first()).toContainText('1 entity');
  await expect.poll(async () => (await storedCounts(page)).sketches, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1);
});

test('exports download real files (PDF + GLB)', async ({ page }) => {
  await createProject(page, 'E2E export');
  await addPrimitive(page, 'Box');
  await page.getByRole('button', { name: /Export/ }).click();
  const [pdfDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /PDF plan/ }).click(),
  ]);
  expect(pdfDownload.suggestedFilename()).toMatch(/\.pdf$/);
  await page.getByRole('button', { name: /Export/ }).click();
  const [glbDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /GLB 3D model/ }).click(),
  ]);
  expect(glbDownload.suggestedFilename()).toMatch(/\.glb$/);
});

test('realism Review drawer opens from the topbar', async ({ page }) => {
  await createProject(page, 'E2E review');
  await addPrimitive(page, 'Box');
  await page.getByRole('button', { name: /^Review$/ }).click();
  await expect(page.getByText('Realism review')).toBeVisible();
});

test('full-screen design window puts the whole studio (all tools) on screen', async ({ page }) => {
  await createProject(page, 'E2E fullscreen');
  await addPrimitive(page, 'Box');
  await page.locator('.viewport-fs-btn').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.classList.contains('studio') ?? false), { timeout: 10_000 })
    .toBe(true);
  // Tools remain inside the fullscreen view: topbar + palette + properties.
  await expect(page.getByRole('button', { name: /Dashboard/ })).toBeVisible();
  await expect(page.locator('.left-panel')).toBeVisible();
  // Exit via the toggle again (headless Chromium doesn't map Esc to the
  // browser's fullscreen-exit gesture; real browsers exit on Esc natively).
  await page.locator('.viewport-fs-btn').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null), { timeout: 10_000 }).toBe(true);
});

test('admin console loads at #/admin with auth self-check and AI configuration', async ({ page }) => {
  await page.goto('/#/admin');
  await expect(page.getByText('auth self-check')).toBeVisible();
  await expect(page.getByText('Local projects', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'AI configuration', exact: true }).click();
  await expect(page.getByText(/bring your own key/i)).toBeVisible();
  await expect(page.getByText('Task bindings')).toBeVisible();
});
