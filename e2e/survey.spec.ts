import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/**
 * The desktop Survey window's plan, on the production build: a point is dragged, a bed is placed,
 * turned and removed. Survey sites are kept in the browser, and each test gets a fresh browser
 * profile, so every test starts with no sites. These are the gestures the phone app does by hand.
 */

/** A .sitescan written by the Nokia 7.2 with the Android app (the same file the unit tests read). */
const PHONE_SITESCAN = fileURLToPath(new URL('../apps/web/test/fixtures/android-plant-survey.sitescan', import.meta.url));

test.describe('Survey plan', () => {
  test('a bed is dragged on the plan, and Undo puts it back', async ({ page }) => {
    await page.goto('/#/survey');
    await expect(page.getByRole('heading', { level: 1, name: 'Survey' })).toBeVisible();

    await page.getByLabel('New site name').fill('Drag site');
    await page.getByRole('button', { name: 'Create site' }).click();
    await page.getByLabel('Label', { exact: true }).fill('Origin');
    await page.getByRole('button', { name: 'Add point', exact: true }).click();
    await expect(page.locator('.survey-point-row', { hasText: 'Origin' })).toBeVisible();

    await page.getByRole('button', { name: /^Raised bed/ }).click();
    const plan = page.locator('.survey-plan-svg');
    await plan.scrollIntoViewIfNeeded();
    const planBox = await plan.boundingBox();
    if (!planBox) throw new Error('The plan has no size');
    await page.mouse.click(planBox.x + planBox.width * 0.3, planBox.y + planBox.height * 0.5);
    await expect(page.locator('.survey-notice')).toContainText('Placed Raised bed.');

    // Placing leaves the plan armed for another bed. Select first, so a press moves the bed instead of placing one.
    await page.getByRole('button', { name: 'Select', exact: true }).click();

    // Press on the bed and move 60 px east.
    const bed = page.locator('g.survey-object rect');
    await expect(bed).toHaveCount(1);
    // Selecting the tool can scroll the bed out of view. boundingBox does not scroll, so bring it in first.
    await bed.scrollIntoViewIfNeeded();
    const start = await bed.boundingBox();
    if (!start) throw new Error('The bed is not on the plan');
    const x = start.x + start.width / 2;
    const y = start.y + start.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, { steps: 8 });
    await page.mouse.up();

    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAttribute('title', 'Undo: Move Raised bed');
    await expect.poll(async () => (await bed.boundingBox())?.x ?? 0).toBeGreaterThan(start.x + 40);

    // Undo returns the bed to where it was placed.
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(async () => Math.abs(((await bed.boundingBox())?.x ?? Number.NaN) - start.x)).toBeLessThan(1);
  });

  test('a .sitescan from the phone is imported as a new site, and a file that is not one is refused', async ({ page }) => {
    await page.goto('/#/survey');
    await expect(page.getByRole('heading', { level: 1, name: 'Survey' })).toBeVisible();
    const picker = page.locator('input[aria-label="Survey file to import"]');

    await picker.setInputFiles({ name: 'notes.sitescan', mimeType: 'application/zip', buffer: Buffer.from('not a survey') });
    await expect(page.locator('.survey-notice')).toContainText('Could not import notes.sitescan: This file is not a .sitescan archive.');

    await picker.setInputFiles(PHONE_SITESCAN);
    await expect(page.locator('.survey-notice')).toContainText('Imported Undo test from android-plant-survey.sitescan');
    await expect(page.locator('.survey-site-card', { hasText: 'Undo test' })).toBeVisible();
  });

  test('a point is dragged, a bed is placed, turned and removed', async ({ page }) => {
    await page.goto('/#/survey');
    await expect(page.getByRole('heading', { level: 1, name: 'Survey' })).toBeVisible();

    await page.getByLabel('New site name').fill('Journey site');
    await page.getByRole('button', { name: 'Create site' }).click();

    // The origin comes first. The bed goes down before any other point exists, so there is room for it.
    await page.getByLabel('Label', { exact: true }).fill('Origin');
    await page.getByRole('button', { name: 'Add point', exact: true }).click();
    await expect(page.locator('.survey-point-row', { hasText: 'Origin' })).toBeVisible();

    // Place a raised bed: pick it, then click an empty part of the plan.
    await page.getByRole('button', { name: /^Raised bed/ }).click();
    // The plan can sit below the fold. Raw mouse coordinates need it in view first.
    const plan = page.locator('.survey-plan-svg');
    await plan.scrollIntoViewIfNeeded();
    const planBox = await plan.boundingBox();
    if (!planBox) throw new Error('The plan has no size');
    await page.mouse.click(planBox.x + planBox.width * 0.2, planBox.y + planBox.height * 0.5);
    await expect(page.locator('.survey-notice')).toContainText('Placed Raised bed.');
    await expect(page.locator('g.survey-object')).toHaveCount(1);

    // Turn it right by one step. The bed's rotation changes, and Undo names the turn.
    await page.getByRole('button', { name: /^Turn right/ }).click();
    await expect(page.locator('g.survey-object rect')).not.toHaveAttribute('transform', /^rotate\(0 /);
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAttribute('title', 'Undo: Turn Raised bed right');

    // Remove it. Nothing stands inside the bed, so the button is just "Remove".
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(page.locator('.survey-notice')).toContainText('Removed Raised bed.');
    await expect(page.locator('g.survey-object')).toHaveCount(0);

    // Add a second point 5 m north of the origin, then drag it 40 px east on the plan.
    await page.getByLabel('Label', { exact: true }).fill('North post');
    await page.getByLabel('Distance (m)').fill('5');
    await page.getByLabel('Bearing (°)').fill('0');
    await page.getByRole('button', { name: 'Add point', exact: true }).click();
    const row = page.locator('.survey-point-row', { hasText: 'North post' });
    await expect(row).toBeVisible();
    const before = await row.innerText();

    // Points are drawn in order, so the second circle is the north post. The origin is not dragged.
    const post = page.locator('circle.survey-point').nth(1);
    await post.scrollIntoViewIfNeeded();
    const dot = await post.boundingBox();
    if (!dot) throw new Error('The north post is not on the plan');
    const x = dot.x + dot.width / 2;
    const y = dot.y + dot.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y, { steps: 8 });
    await page.mouse.up();

    // The moved position shows in the list, and Undo names the move.
    await expect.poll(() => row.innerText()).not.toBe(before);
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveAttribute('title', 'Undo: Move point');
  });
});
