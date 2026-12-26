import { expect, test } from '@playwright/test';

const blueprint = {
  id: 'workspace-rifle',
  name: 'CQ7 Rifle',
  manufacturer: 'Behring',
  category: 'fps-weapon',
  craftTimeSecs: 180,
  baseStats: { damage: 18 },
  detailsLoaded: true,
  dismantle: { dismantleTimeSecs: 15, efficiency: 0.5, deterministic: true, returns: [] },
  slots: [
    {
      id: 'frame',
      label: { en: 'Frame', fr: 'Structure' },
      requirementType: 'resource',
      requirementName: 'Iron',
      requiredResource: 'iron',
      requiredItem: null,
      requiredItemClass: null,
      minQuality: 0,
      quantityScu: 0.1,
      quantityValue: 0.1,
      quantityUnit: 'scu',
      quantityMultiplier: null,
      modifiers: [],
    },
  ],
};
const dataset = {
  channel: 'live',
  datasetId: 'workspace-test',
  label: 'Workspace test',
  version: '4.10.0',
  published: true,
  blueprints: [{ ...blueprint, id: 'vendetta', name: 'Vendetta HMG' }, blueprint],
  resources: [],
  blueprintCount: 2,
  resourceCount: 0,
  hasDismantling: false,
  hasMissionRewards: false,
  hasResourceData: false,
  hasShipComponents: false,
  hasChangelog: false,
  missionRewards: null,
  materialSources: null,
  dismantling: null,
  resourceInsights: null,
  shipComponents: null,
  changelog: null,
};

test.beforeEach(async ({ page, colorScheme }) => {
  await page.addInitScript((theme) => {
    localStorage.setItem('sc-craft-theme', JSON.stringify(theme));
    localStorage.setItem('sc-craft-lang', JSON.stringify('en'));
    localStorage.setItem('sc-craft-cookie-consent', '1');
  }, colorScheme);
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/game-data/public')
      return route.fulfill({ json: { datasets: [dataset], defaultChannel: 'live' } });
    if (path.startsWith('/api/game-data/public/')) return route.fulfill({ json: { dataset } });
    if (path === '/api/auth/session')
      return route.fulfill({ status: 401, json: { error: 'Not authenticated' } });
    if (path === '/api/auth/feature-flags') return route.fulfill({ json: {} });
    return route.abort();
  });
});

for (const view of ['workbench', 'comparison']) {
  test(`${view} recovers from a failed recipe request without saving incomplete data`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const summary = { ...blueprint, detailsLoaded: false, slots: [] };
    const catalog = {
      ...dataset, blueprints: [summary], blueprintCount: 1,
      missionRewards: { factionGroups: [], blueprintAcquisitionGraph: [{
        blueprint: summary, contractCount: 1, factionCount: 1, localityCount: 0,
        dropScore: 1, maxReputation: 0, derivedScales: [], localities: [], standings: [], factions: [],
      }] },
    };
    let attempts = 0;
    await page.route('**/api/game-data/public/live', route => route.fulfill({ json: { dataset: catalog } }));
    await page.route('**/blueprints/workspace-rifle', route => {
      if (++attempts === 1) return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
      return route.fulfill({ json: { datasetId: catalog.datasetId, blueprint } });
    });

    await page.goto(view === 'workbench' ? '/item/cq7-rifle' : '/blueprints');
    const add = page.getByRole('button', { name: 'Add to Planner', exact: true });
    const tray = page.getByRole('region', { name: 'Comparison', exact: true });
    if (view === 'comparison') await page.getByRole('button', { name: 'Compare', exact: true }).click();
    const retry = page.getByRole('alert').getByRole('button', { name: 'Retry' });
    await expect(retry).toBeVisible();
    if (view === 'workbench') await expect(add).toBeDisabled();
    else await expect(tray).toHaveCount(0);
    await retry.click();
    if (view === 'workbench') {
      await expect(add).toBeEnabled();
      await expect(page.getByRole('spinbutton', { name: 'Quality value for Iron' })).toHaveValue('500');
    } else {
      await expect(tray).toContainText('CQ7 Rifle');
    }
    await expect(retry).toHaveCount(0);
    expect(attempts).toBe(2);
    expect(errors).toEqual([]);
  });
}

test('Fabricator opens a blueprint workspace and preserves craft navigation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && message.text().includes('same key')) errors.push(message.text()); });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
  await page.goto('/item/cq7-rifle');
  await expect(page).toHaveURL(/\/item\/cq7-rifle$/);
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Item sections' })).toHaveCount(0);
  await expect(page.locator('a[href^="#craft-"]')).toHaveCount(0);
  await expect(page).toHaveScreenshot('item-workspace.png');
  await page.getByRole('button', { name: 'MAX', exact: true }).click();
  await expect(
    page.getByRole('spinbutton', { name: 'Quality value for Iron', exact: true }),
  ).toHaveValue('1000');
  await expect(page.locator('#craft-configure')).toBeInViewport();
  const slotPositions = await page
    .getByRole('listitem', { name: 'Iron — Frame' })
    .evaluate((row) => {
      const children = [...row.children];
      return children.map((child) => getComputedStyle(child).gridRowStart);
    });
  if ((page.viewportSize()?.width ?? 0) < 900) expect(slotPositions).toContain('2');
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Blueprints', exact: true }).click();
  await expect(page).toHaveURL(/\/blueprints$/);
  await expect(page.getByRole('heading', { name: 'Blueprints', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the workspace stays compact and the shell fits the viewport', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  await expect(page.getByRole('button', { name: /^(Comfort|Dense)$/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  const bounds = await page.locator('header').first().boundingBox();
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  if ((page.viewportSize()?.width ?? 0) < 900) {
    await expect(page.getByRole('button', { name: 'More', exact: true })).toBeInViewport();
  }
  await page.locator('body').press('Control+k');
  await expect(page.getByRole('combobox', { name: 'Global search', exact: true })).toBeFocused();
});

test('search preserves input on blur and navigates only on explicit selection', async ({
  page,
}) => {
  await page.goto('/');
  const search = page.getByRole('combobox', { name: 'Global search', exact: true });
  await search.fill('cq7 rifle');
  await expect(page.getByRole('listbox', { name: 'Search results' }).getByRole('option')).toHaveCount(1);
  await search.press('Tab');
  await expect(page).toHaveURL(/\/$/);
  await expect(search).toHaveValue('cq7 rifle');
  await search.focus();
  await search.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await search.fill('nonexistent');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/$/);
  await search.fill('rifle cq7');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/item\/cq7-rifle$/);
  await expect(search).toHaveValue('');
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
});

test('reduced motion keeps short fades and removes entrance movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
  const duration = await page
    .locator('.workspace-page')
    .first()
    .evaluate((el) => getComputedStyle(el).animationDuration);
  expect(parseFloat(duration)).toBeLessThanOrEqual(0.12);
  // A fresh entrance only fades: none of its keyframes moves the element.
  const moves = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.className = 'workspace-page';
    document.body.appendChild(probe);
    const frames = probe.getAnimations().flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes());
    probe.remove();
    return { count: frames.length, moving: frames.filter((frame) => frame.transform && frame.transform !== 'none').length };
  });
  expect(moves.count).toBeGreaterThan(0);
  expect(moves.moving).toBe(0);
});


test('the dashboard without acquisition routes keeps all six panels in a 1080p viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
  for (const id of ['craft-configure', 'craft-result', 'craft-acquire', 'craft-materials', 'craft-dismantle', 'craft-data']) {
    const panel = page.locator(`#${id}`);
    await expect(panel).toBeVisible();
    const bounds = await panel.boundingBox();
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(1080);
    expect(await panel.evaluate(element => element.tagName)).not.toBe('DETAILS');
  }
  await page.goto('/item/vendetta-hmg');
  await expect(page.getByRole('heading', { name: 'Vendetta HMG', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Vendetta HMG', exact: true })).toBeVisible();
});


test('populated reputation routes connect mission choices, rank progress and accessible contract links', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const standings = [
    { displayName: 'Prospective Associate', minReputation: 0 },
    { displayName: 'Associate', minReputation: 2400 },
    { displayName: 'Trusted Associate', minReputation: 6000 },
  ];
  const scope = { guid: 'recco-standing', scopeName: 'Standing', displayName: 'Standing', standings };
  const requirement = (index: number) => ({ scopeGuid: scope.guid, scopeName: 'Standing', standingName: standings[index].displayName, minReputation: standings[index].minReputation });
  const contracts = standings.flatMap((_, rank) => Array.from({ length: 8 }, (_, index) => ({
    contractDebugName: `recco-rank-${rank}-mission-${index}`,
    contractorDisplayName: 'Recco Battaglia', title: { displayText: `Mining assignment ${rank + 1}.${index + 1}` },
    minimumRequiredStandings: [requirement(rank)], reputationScope: scope,
    availability: { localities: ['Nyx'] }, rewardedBlueprints: [],
  })));
  const target = {
    contractDebugName: 'recco-blackbox', title: { displayText: 'Blackbox Retrieval Very Dangerous' },
    minimumRequiredStandings: [requirement(2)], availability: { localities: ['Nyx'] }, maxChance: 1,
  };
  const missionRewards = {
    reputationScopesDetailed: [scope],
    factionGroups: [{ id: 'recco', contractorDisplayName: 'Recco Battaglia', contracts, reputationScopes: [scope] }],
    blueprintAcquisitionGraph: [{
      blueprint, contractCount: 1, factionCount: 1, localityCount: 1, standings: [requirement(2)],
      factions: [{ contractorDisplayName: 'Recco Battaglia', contracts: [target] }],
    }],
  };
  const populated = { ...dataset, hasMissionRewards: true, missionRewards };
  await page.route('**/api/game-data/public**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/game-data/public') return route.fulfill({ json: { datasets: [populated], defaultChannel: 'live' } });
    if (path.includes('/factions/')) return route.fulfill({ json: { datasetId: dataset.datasetId, factionId: 'recco', contracts } });
    if (path.endsWith('/mission-rewards')) return route.fulfill({ json: { datasetId: dataset.datasetId, missionRewards } });
    return route.fulfill({ json: { dataset: populated } });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
  const panel = page.locator('#craft-acquire');
  const graph = panel.locator('.acq-graph');
  const targetLink = graph.getByRole('link', { name: /Blackbox Retrieval Very Dangerous/ });
  const targetPath = '/missions/recco-battaglia-recco-blackbox';
  await expect(targetLink).toHaveAttribute('href', targetPath);
  const score = panel.getByRole('spinbutton', { name: /My reputation/ });
  await score.fill('1200');
  const progress = graph.getByRole('progressbar', { name: 'Reputation' });
  await expect(progress).toHaveAttribute('value', '1200');
  await expect(progress).toHaveAttribute('max', '6000');
  const options = graph.locator('.acq-option');
  await expect(options).toHaveCount(2);
  await expect(graph.locator('.acq-wires')).toBeVisible();
  await expect(graph.locator('.acq-wires path')).toHaveCount(5);
  const chosenPath = graph.locator('.acq-wires .acq-chosen path');
  await expect(chosenPath).toHaveCount(3);
  const firstBranch = await chosenPath.first().getAttribute('d');
  await expect(options.first()).toHaveAttribute('aria-pressed', 'true');
  await options.last().click();
  await expect(options.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(options.first()).toHaveAttribute('aria-pressed', 'false');
  await expect(chosenPath.first()).not.toHaveAttribute('d', firstBranch!);
  await expect(panel.getByRole('combobox', { name: 'Progression mission' }).locator('option:checked'))
    .toHaveText('Mining assignment 1.2');

  const directory = panel.locator('details.acq-directory');
  await directory.locator('summary').click();
  await expect(directory.locator('.acq-rank')).toHaveCount(3);
  await expect(directory.getByRole('link', { name: /Mining assignment/ })).toHaveCount(24);
  await expect(directory.getByRole('link', { name: /Blackbox Retrieval Very Dangerous/ })).toHaveAttribute('href', targetPath);
  await score.clear();
  const reached = directory.getByRole('button', { name: 'Prospective Associate — mark as reached', exact: true });
  await reached.click();
  await expect(score).toHaveValue('0');
  const undo = directory.getByRole('button', { name: 'Prospective Associate — undo reached rank' });
  await expect(undo).toHaveAttribute('aria-pressed', 'true');
  await undo.click();
  await expect(score).toHaveValue('');
  await expect(reached).toHaveAttribute('aria-pressed', 'false');
  const eighth = directory.getByRole('link', { name: /Mining assignment 1\.8/ });
  await expect(eighth).toHaveAttribute('href', '/missions/recco-battaglia-recco-rank-0-mission-7');
  await eighth.focus();
  await expect(eighth).toBeFocused();
  await expect(eighth).toBeInViewport();
  const pageScroll = page.locator('#main-content');
  // Wheel events over the open contract directory should scroll the page.
  await pageScroll.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await eighth.hover();
  const beforeWheel = await pageScroll.evaluate(element => element.scrollTop);
  await page.mouse.wheel(0, -140);
  await expect.poll(() => pageScroll.evaluate(element => element.scrollTop)).toBeLessThan(beforeWheel);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(targetLink).toBeVisible();
  await expect(eighth).toBeVisible();
  for (const region of [panel, graph, directory]) {
    await expect.poll(() => region.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const bounds = await region.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  }
  await targetLink.click();
  await expect(page).toHaveURL(targetPath);
});

test('InterSec acquisition requires both the introduction and reputation, without crediting a projected gain', async ({ page }) => {
  const scope = {
    guid: 'd31bd373-35ab-4ea4-b0a7-0ccc867ef082', scopeName: 'FactionReputation', displayName: 'Standing',
    standings: [{ displayName: 'Contractor', minReputation: 750 }, { displayName: 'Sr. Contractor', minReputation: 1650 }],
  };
  const contractorDisplayName = 'InterSec Defense Solutions';
  const target = {
    contractDebugName: 'InterSec_Nyx_TSG_FullStrikeOnStation', title: { displayText: 'Tactical Strike Group Needed' },
    minimumRequiredStandings: [{ scopeGuid: scope.guid, standingName: 'Sr. Contractor', minReputation: 1650 }],
    availability: { localities: ['Nyx'] }, maxChance: 1,
  };
  const missionRewards = {
    reputationScopesDetailed: [scope],
    factionGroups: [{ id: 'intersec', contractorDisplayName, contracts: [], reputationScopes: [scope] }],
    blueprintAcquisitionGraph: [{ blueprint, contractCount: 1, factionCount: 1, localityCount: 1,
      standings: target.minimumRequiredStandings, factions: [{ contractorDisplayName, contracts: [target] }] }],
  };
  const populated = { ...dataset, buildNumber: '13468618', hasMissionRewards: true, missionRewards };
  await page.route('**/api/game-data/public**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/game-data/public') return route.fulfill({ json: { datasets: [populated], defaultChannel: 'live' } });
    if (path.includes('/factions/')) return route.fulfill({ json: { datasetId: dataset.datasetId, factionId: 'intersec', contracts: [] } });
    if (path.endsWith('/mission-rewards')) return route.fulfill({ json: { datasetId: dataset.datasetId, missionRewards } });
    return route.fulfill({ json: { dataset: populated } });
  });
  await page.goto('/item/cq7-rifle');
  const panel = page.locator('#craft-acquire');
  // The detailed mission snapshot is loaded only as the graph approaches the viewport.
  await panel.scrollIntoViewIfNeeded();
  const score = panel.getByRole('spinbutton', { name: /My reputation/ });
  await score.fill('1450');
  const intro = panel.getByRole('button', { name: /Introduction/ }).first();
  await expect(intro).toHaveAttribute('aria-pressed', 'false');
  await expect(panel.locator('.acq-option').first()).toContainText('Retake Boarded Vessel');
  await expect(panel.locator('.acq-forecast')).toContainText('1,750');
  await expect(score).toHaveValue('1450');
  await score.fill('1650');
  await expect(panel.getByText('Target locked')).toBeVisible();
  await intro.click();
  await expect(panel.getByText('Target accessible')).toBeVisible();
  await page.reload();
  await panel.scrollIntoViewIfNeeded();
  await expect(panel.getByText('Target accessible')).toBeVisible();
  await score.fill('1649');
  await expect(panel.getByText('Target locked')).toBeVisible();
});

test('Fabricator panels let the page scroll instead of trapping the wheel', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
  const pageScroll = page.locator('#main-content');
  for (const id of ['craft-configure', 'craft-result', 'craft-acquire', 'craft-materials', 'craft-dismantle', 'craft-data']) {
    const body = page.locator(`#${id} > .fabricator-panel-body`);
    await body.scrollIntoViewIfNeeded();
    await body.hover();
    const before = await pageScroll.evaluate(element => element.scrollTop);
    const maximum = await pageScroll.evaluate(element => element.scrollHeight - element.clientHeight);
    const delta = before > maximum / 2 ? -120 : 120;
    await page.mouse.wheel(0, delta);
    await expect.poll(() => pageScroll.evaluate(element => element.scrollTop)).not.toBe(before);
    expect(await body.evaluate(element => getComputedStyle(element).overflowY)).toBe('visible');
  }
});

test('Fabricator starts at quality 500 and restores the last blueprint without overriding deep links', async ({ page }) => {
  await page.goto('/item/vendetta-hmg');
  const quality = page.getByRole('spinbutton', { name: 'Quality value for Iron', exact: true });
  await expect(quality).toHaveValue('500');
  await quality.fill('720');
  await expect(quality).toHaveValue('720');
  expect(await page.evaluate(() => localStorage.getItem('sc-craft-fabricator-blueprint:live'))).toBe('vendetta');
  await page.goto('/account');
  await page.getByRole('link', { name: 'Workbench', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Vendetta HMG', exact: true })).toBeVisible();
  await expect(quality).toHaveValue('500');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Vendetta HMG', exact: true })).toBeVisible();
  await page.goto('/item/cq7-rifle');
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
  await expect(quality).toHaveValue('500');
  await page.evaluate(() => localStorage.setItem('sc-craft-fabricator-blueprint:live', 'removed-blueprint'));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'CQ7 Rifle', exact: true })).toBeVisible();
});
