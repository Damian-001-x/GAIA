import { expect, test, type Page } from '@playwright/test';

/** §19.2 first vertical slice, end to end in a real browser. */

async function createProject(page: Page, name: string): Promise<void> {
  await page.goto('/#/app');
  await expect(page.getByText('Your projects')).toBeVisible();
  await page.getByPlaceholder('e.g. Depot layout concept').fill(name);
  await page.getByRole('button', { name: /Create & open studio/ }).click();
  await expect(page.getByText('Add objects')).toBeVisible();
  await expect(page.locator('canvas').first()).toBeVisible();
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
  const paletteBox = page.locator('.palette-btn', { hasText: 'Box' }).first();
  await paletteBox.click();
  await expect(page.locator('.tree-row').first()).toBeVisible();
  await page.locator('.tree-main').first().click();
  await expect(page.getByText('Properties')).toBeVisible();
  await page.getByRole('button', { name: '2D plan' }).click();
  await expect(page.locator('.centre svg').first()).toBeVisible();
  await expect(page.locator('.centre svg').first()).toContainText(/Scale|m/);
});

test('objects persist across a full page reload (local save path)', async ({ page }) => {
  await createProject(page, 'E2E persistence');
  await page.locator('.palette-btn', { hasText: 'Box' }).first().click();
  await page.locator('.palette-btn', { hasText: 'Cylinder' }).first().click();
  await expect(page.locator('.tree-row')).toHaveCount(2);
  await page.reload();
  await expect(page.getByText('Add objects')).toBeVisible();
  await expect(page.locator('.tree-row')).toHaveCount(2);
  const stored = await page.evaluate(() => localStorage.getItem('ga1a.projects.v1'));
  expect(stored).toBeTruthy();
  expect(JSON.parse(stored as string).length).toBeGreaterThanOrEqual(1);
});

test('sketch canvas creates a persistent sketch entity', async ({ page }) => {
  await createProject(page, 'E2E sketch');
  await page.getByRole('button', { name: /^Sketch$/ }).click();
  const canvas = page.locator('.sketch-canvas svg, .sketch-wrap svg, .centre svg').first();
  await expect(canvas).toBeVisible();
  await page.locator('.sketch-tools button', { hasText: 'Line' }).first().click().catch(() => undefined);
  const box = await canvas.boundingBox();
  if (box) {
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4);
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.4);
  }
  const sketches = await page.evaluate(() => {
    const raw = localStorage.getItem('ga1a.projects.v1');
    const projects = raw ? (JSON.parse(raw) as Array<{ sketches?: unknown[] }>) : [];
    return projects.reduce((n, p) => n + (p.sketches?.length ?? 0), 0);
  });
  expect(sketches).toBeGreaterThanOrEqual(1);
});

test('exports download real files (PDF + GLB)', async ({ page }) => {
  await createProject(page, 'E2E export');
  await page.locator('.palette-btn', { hasText: 'Box' }).first().click();
  await expect(page.locator('.tree-row')).toHaveCount(1);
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
  await page.locator('.palette-btn', { hasText: 'Box' }).first().click();
  await page.getByRole('button', { name: /^Review$/ }).click();
  await expect(page.getByText('Realism review')).toBeVisible();
});
