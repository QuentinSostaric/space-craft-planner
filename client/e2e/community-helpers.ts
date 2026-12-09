import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';

export async function chooseCommunityOption(page: Page, control: Locator, name: string) {
  await control.click();
  await page.getByRole('option', { name, exact: true }).click();
}

export async function switchCommunityScope(page: Page, channel: 'LIVE' | 'PTU') {
  // Channel and version share one header chip; its panel lists LIVE and each PTU dataset.
  await page.getByRole('button', { name: /^Game data:/ }).click();
  const panel = page.getByRole('dialog', { name: 'Game data' });
  await panel.getByRole('button', { name: new RegExp(`^${channel}\\b`) }).first().click();
  await expect(panel).toBeHidden();
}

export async function captureCommunityPanel(page: Page, panel: Locator, testInfo: TestInfo, name: string) {
  await expect(panel).toBeVisible();
  const viewportPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: viewportPath, animations: 'disabled', scale: 'css' });
  await testInfo.attach(name, { path: viewportPath, contentType: 'image/png' });
  const path = testInfo.outputPath(`${name}-panel.png`);
  const style = await page.addStyleTag({ content: `
    html, body, #root { height: auto !important; overflow: visible !important; }
    div:has(> #main-content) { height: auto !important; overflow: visible !important; }
    #main-content { overflow: visible !important; }
    a[href="#main-content"] { visibility: hidden !important; }
  ` });
  try {
    await panel.evaluate(element => {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) parent.scrollTop = 0;
    });
    await panel.screenshot({ path, animations: 'disabled', scale: 'css' });
  } finally {
    await style.evaluate(element => element.parentNode?.removeChild(element));
  }
  await testInfo.attach(`${name} full panel`, { path, contentType: 'image/png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
}
