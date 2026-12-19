import { expect, test } from '@playwright/test';
import { installDeterministicState } from './fixtures';

// Each operation names its main action in its own words.
const operations: Record<string, string> = {
  'qv-breaker': 'Complete step',
  'siege-of-orison': 'Complete chapter',
  'tactical-strike-groups': 'Objective reached',
  'asd-onyx': 'File it',
  'storm-breaker': 'Mark as done',
  hathor: 'Mark as done',
  jumptown: 'Ready',
};

test.beforeEach(async ({ page }) => {
  // In-game pictures and display fonts come from third-party hosts: keep runs deterministic.
  await page.route(/^https:\/\/(media\.starcitizen\.tools|fonts\.googleapis\.com|fonts\.gstatic\.com)\//, (route) => route.abort('blockedbyclient'));
});

for (const [id, action] of Object.entries(operations)) {
  test(`operation page ${id} renders, tracks progress and fits the viewport`, async ({ page }) => {
    const errors = await installDeterministicState(page);
    await page.goto(`/missions?operation=${id}`);
    const article = page.locator(`article.op-page[data-operation="${id}"]`);
    await expect(article).toBeVisible();
    await expect(article.getByRole('heading', { level: 1 })).toBeVisible();
    if (id === 'hathor') {
      await expect(article.getByText('Rayari · 350', { exact: true })).toBeVisible();
      await expect(article.getByText('Rayari · 750', { exact: true })).toBeVisible();
      await expect(article.getByText(/“Yellow Level” contracts require Applicant rank/)).toBeVisible();
    }

    const progress = article.getByRole('progressbar', { name: 'Operation progress' });
    await expect(progress).toHaveAttribute('aria-valuenow', '0');
    await article.getByRole('button', { name: action, exact: true }).click();
    await expect(progress).toHaveAttribute('aria-valuenow', '1');
    await expect(article.getByRole('button', { name: 'Undo' })).toBeVisible();

    const overflow = await article.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow, `${id} overflows horizontally by ${overflow}px`).toBeLessThanOrEqual(1);
    expect(errors, `Console/page errors on ${id}:\n${errors.join('\n')}`).toEqual([]);
  });
}

test('operation pager moves to the next operation', async ({ page }) => {
  await installDeterministicState(page);
  await page.goto('/missions?operation=qv-breaker');
  await page.getByRole('navigation', { name: 'Other operations' }).getByRole('link', { name: /Next operation/ }).click();
  await expect(page).toHaveURL(/operation=siege-of-orison/);
  await expect(page.locator('article.op-page[data-operation="siege-of-orison"]')).toBeVisible();
});
