import { expect, test } from '@playwright/test';

/**
 * The desktop Survey window's plan, on the production build: a point is dragged, a bed is placed,
 * turned and removed. Survey sites are kept in the browser, and each test gets a fresh browser
 * profile, so every test starts with no sites. These are the gestures the phone app does by hand.
 */

test.describe('Survey plan', () => {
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
