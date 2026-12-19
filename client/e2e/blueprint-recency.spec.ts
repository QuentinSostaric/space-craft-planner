import { expect, test } from '@playwright/test';
import { emptyDataset, installDeterministicState } from './fixtures';

test('the initial library keeps obtainable blueprints and orders exact introduction builds newest first', async ({ page }) => {
  const errors = await installDeterministicState(page);
  const blueprint = (id: string, name: string, introducedInBuild?: string) => ({
    id, name, introducedInBuild, introductionIsBaseline: false,
    manufacturer: 'Behring', category: 'fps-weapon', craftTimeSecs: 60,
    baseStats: {}, slots: [], detailsLoaded: true,
  });
  const obtainable=['old','z','b','unknown'].map(id=>({blueprint:{id},contractCount:1,factionCount:1,localityCount:0,dropScore:1,maxReputation:0,derivedScales:[],localities:[],standings:[],factions:[]}));
  const dataset = { ...emptyDataset, datasetId: 'recency-test', blueprintCount: 5,
    version: '5.0.205.33738', branch: 'sc-alpha-5.0.0', buildNumber: '13468618',
    missionRewards: { factionGroups:[], blueprintAcquisitionGraph:obtainable },
    blueprints: [blueprint('old','Alpha old','9'),blueprint('z','Zulu newest','100'),
      blueprint('unknown','Legacy unknown'),blueprint('b','Beta newest','100'),blueprint('not-obtainable','Hidden newer','999')] };
  await page.route('**/api/game-data/public**', async route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === '/api/game-data/public'
      ? { datasets: [dataset], defaultChannel: 'live' } : { dataset } });
  });
  await page.goto('/blueprints');
  await expect(page.getByRole('button', { name: 'Game data: LIVE 5.0.0', exact: true })).toBeVisible();
  // Newest first is read build by build: one list per build, under a single heading.
  const list=page.getByRole('list',{name:'Blueprint list',exact:true});
  await expect(list).toHaveCount(3);
  await expect(list.getByRole('link')).toHaveCount(4);
  if ((page.viewportSize()?.width ?? 0) >= 900) {
    await expect(page.getByRole('combobox',{name:'Sort blueprints'}).or(page.getByText('Newest first',{exact:true})).filter({visible:true}).first()).toBeVisible();
  }
  const hrefs=await list.getByRole('link').evaluateAll(links=>links.map(link=>link.getAttribute('href')));
  await expect(list.getByRole('link',{name:/Hidden newer/})).toHaveCount(0);
  expect(hrefs).toEqual(['/item/beta-newest','/item/zulu-newest','/item/alpha-old','/item/legacy-unknown']);
  await expect(page.locator('main').getByRole('heading',{level:2})).toHaveText(['Catalogue since build 100','Catalogue since build 9','Build unknown']);
  await expect(page.getByRole('region',{name:'Catalogue since build 100',exact:true}).getByRole('link')).toHaveCount(2);
  await expect(list.getByText(/since build/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the LIVE workbench distinguishes a substitute from an extra required ingredient', async ({ page }) => {
  const errors = await installDeterministicState(page);
  const slot = {
    id: 'lattice', label: { en: 'Lattice', fr: 'Treillis' },
    requirementType: 'resource', requirementName: 'Elespo', requiredResource: 'Elespo',
    quantityScu: 4, quantityValue: 4, quantityUnit: 'scu', modifiers: [],
  };
  const alternative = {
    ...slot, requirementType: 'item', requiredResource: 'Valakkar Fang (Apex)',
    requirementName: 'Valakkar Fang (Apex)', quantityScu: 0, quantityUnit: 'count',
  };
  const dataset = {
    ...emptyDataset, datasetId: 'live-choice', blueprintCount: 1,
    blueprints: [{
      id: 'wikelo', name: 'Metamaterial Test #188', manufacturer: 'Wikelo', category: 'mission-item',
      craftTimeSecs: 60, baseStats: {}, slots: [{ ...slot, alternatives: [alternative] }], detailsLoaded: true,
    }],
  };
  await page.route('**/api/game-data/public**', async route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === '/api/game-data/public'
      ? { datasets: [dataset], defaultChannel: 'live' } : { dataset } });
  });
  await page.goto('/item/metamaterial-test-188');
  await expect(page.getByText(/The planner uses Elespo .*4 SCU.*substitute Valakkar Fang .*x4/).first()).toBeVisible();
  await expect(page.getByRole('spinbutton', { name: /Quality value for Valakkar Fang/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});
