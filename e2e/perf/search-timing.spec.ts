import { type Page, expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * J5 gate: a plant-library search returns in under 50 ms. Timed in the page, from the moment the
 * query changes to the moment the list has been redrawn for it (one animation frame later).
 * Run with `npm run perf:3d`, which runs every perf measurement; the results are written to
 * test-results/.
 */
async function measureSearch(page: Page, queries: string[], outputFile: string, note: string) {
  const timings: { query: string; ms: number; results: number }[] = [];
  for (const query of queries) {
    const result = await page.evaluate(async (text) => {
      const field = document.querySelector<HTMLInputElement>('input[type="search"]');
      const list = document.querySelector('.split-list');
      if (!field || !list) throw new Error('search field or list missing');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      const started = performance.now();
      setter.call(field, text);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const ms = performance.now() - started;
      return { ms, results: list.querySelectorAll('.species-row').length };
    }, query);
    timings.push({ query, ms: Number(result.ms.toFixed(2)), results: result.results });
  }

  const sorted = timings.map((t) => t.ms).sort((a, b) => a - b);
  const summary = {
    measuredAt: new Date().toISOString(),
    machine: { platform: process.platform, arch: process.arch },
    queries: timings.length,
    medianMs: sorted[Math.floor(sorted.length / 2)],
    worstMs: sorted[sorted.length - 1],
    gateMs: 50,
    timings,
    note,
  };
  mkdirSync('test-results', { recursive: true });
  writeFileSync(join('test-results', outputFile), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}

async function openLibrary(page: Page) {
  await page.goto('/#/plants');
  await expect(page.getByRole('heading', { level: 1, name: 'Plant library' })).toBeVisible();
  await expect(page.getByPlaceholder('Name or family')).toBeVisible();
}

test('plant-library search takes under 50 ms', async ({ page }) => {
  await openLibrary(page);
  const summary = await measureSearch(
    page,
    ['lav', 'sa', 'mint', 'rose', 'l', 'fern', 'a', 'sage', 'zzz', ''],
    'perf-search.json',
    'Headless Chromium on this machine, client-side filter over the loaded species. Not reference hardware.',
  );
  expect(summary.worstMs).toBeLessThan(50);
});

test.describe('at the planned catalogue size', () => {
  // The service worker would answer the request before the route below sees it.
  test.use({ serviceWorkers: 'block' });

  test('plant-library search takes under 50 ms with 500 species', async ({ page }) => {
    // Placeholders for this measurement only. They carry no horticultural facts and never reach the graph.
    const layers = ['canopy', 'understory', 'groundcover', 'root'];
    const items = Array.from({ length: 500 }, (_, i) => ({
      urn: `urn:test:species:${i}`,
      scientificName: `Placeholder species ${String(i).padStart(3, '0')}`,
      commonName: `Test plant ${String(i).padStart(3, '0')}`,
      family: `Family ${i % 40}`,
      growthForm: 'herb',
      guildLayer: layers[i % layers.length],
      traits: {
        matureHeightM: null,
        matureSpreadM: null,
        plantingSpacingM: null,
        sunHoursMin: null,
        phMin: null,
        phMax: null,
        hardinessMin: null,
        hardinessMax: null,
      },
    }));
    // Answers in pages, as the real search does, so the app has to ask for all of them.
    await page.route('**/api/v1/capabilities/plants.search', async (route) => {
      const { limit = 25, offset = 0 } = route.request().postDataJSON() as { limit?: number; offset?: number };
      const response = await route.fetch();
      const body = await response.json();
      const data = { count: items.length, items: items.slice(offset, offset + limit) };
      await route.fulfill({ response, json: { ...body, data } });
    });
    await openLibrary(page);
    await expect(page.getByText('500 of 500 species')).toBeVisible();

    const summary = await measureSearch(
      page,
      ['test', 'plant 1', 'family 3', 'a', 'placeholder species 49', 'zzz', '', 't', 'plant', ''],
      'perf-search-500.json',
      'Headless Chromium on this machine, client-side filter over 500 placeholder species. Not reference hardware.',
    );
    expect(summary.worstMs).toBeLessThan(50);
  });
});
