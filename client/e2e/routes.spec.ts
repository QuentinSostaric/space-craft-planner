import { expect, test } from '@playwright/test';
import { installDeterministicState } from './fixtures';

const routes = {
  '/': 'Workbench',
  '/blueprints': 'Blueprints',
  '/missions': 'Missions',
  '/resources': 'Resources',
  '/planner': 'Planner',
  '/marketplace': 'Marketplace',
  '/organizations': 'Account', // The fixture is signed out.
  '/changelog': 'Changelog',
  '/account': 'Account',
  '/privacy': 'Privacy Policy',
};

for (const [route, title] of Object.entries(routes)) {
  test(`route ${route} renders without runtime errors`, async ({ page }) => {
    const errors = await installDeterministicState(page);
    await page.goto(route);
    await expect(page).toHaveTitle(`${title} · Item Fabricator`);
    await expect(page.getByRole('main').getByRole('heading').first()).toBeVisible();
    await expect(page.locator('main footer')).toBeVisible();
    expect(errors, `Console/page errors on ${route}:\n${errors.join('\n')}`).toEqual([]);
  });
}
