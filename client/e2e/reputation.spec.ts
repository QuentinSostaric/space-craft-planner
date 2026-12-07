import { expect, test } from '@playwright/test';
import { installDeterministicState } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(media\.starcitizen\.tools|fonts\.googleapis\.com|fonts\.gstatic\.com)\//, (route) => route.abort('blockedbyclient'));
});

test('reputation home lists organisations, saves an entered rank and opens the organisation page', async ({ page }) => {
  const errors = await installDeterministicState(page);
  await page.goto('/missions');
  await expect(page.getByRole('heading', { level: 1, name: 'Reputation' })).toBeVisible();
  const card = page.getByRole('link', { name: /InterSec Defense Solutions/ });
  await expect(card).toContainText('Not entered');

  await page.getByRole('button', { name: 'Enter my ranks' }).click();
  const dialog = page.getByRole('dialog', { name: 'Enter my ranks' });
  await dialog.locator('fieldset', { hasText: 'InterSec Defense Solutions' }).getByRole('combobox').first().selectOption({ label: 'Contractor · 2,200 pts' });
  await dialog.getByRole('button', { name: /close/i }).click();
  await expect(card).toContainText('Contractor');
  await expect(card).toContainText('Entered');

  await card.click();
  await expect(page.getByRole('heading', { level: 1, name: 'InterSec Defense Solutions' })).toBeVisible();
  await expect(page.getByText('Your current rank. The missions below are offered to you.')).toBeVisible();
  await page.getByRole('button', { name: 'Next rank' }).click();
  await expect(page).toHaveURL(/rank=3/);
  await expect(page.getByText(/Sr\. Contractor: .* to go/)).toBeVisible();

  const overflow = await page.locator('.rep-page').evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('reputation search answers where a mission is offered', async ({ page }) => {
  await installDeterministicState(page);
  await page.goto('/missions');
  await page.getByRole('searchbox').fill('Patrol Dangerous Sector');
  const results = page.getByRole('region', { name: 'Search results' });
  await expect(results.getByRole('link', { name: /Patrol Dangerous Sector/ })).toContainText('InterSec Defense Solutions');
  await results.getByRole('link', { name: /Patrol Dangerous Sector/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'InterSec Defense Solutions' })).toBeVisible();
});
