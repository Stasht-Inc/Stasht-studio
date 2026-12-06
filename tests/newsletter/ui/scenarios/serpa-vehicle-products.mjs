// Serpa Chrysler → Website Catalogue (24 Nov 2026): after the switch-over the dealer has BOTH its old cars (the dealer sync
// keeps running, the cars stay) and its vehicles as Website Catalogue products. The newsletter picker shows Vehicles |
// Products | Campaigns; the vehicle products are listed and picked like any product, their rows read like a car (the web
// API's own row: "2024 · 43,604 km · Automatic", stasht-database VehicleProductsTest), the cards show the price and the
// details with "View product", the picks are saved and survive a reload. The old cars' Vehicles tab still works. 1280 + 390.
import { IMG, createMockApi, seedCampaigns, seedVehicles } from '../mock-api.mjs';

const ADDRESS = '4 Dufferin St, Toronto, ON';
const TITLE = 'Choose campaigns, products or vehicles';
const SERPA = 'https://www.serpachrysler.ca';

/** Vehicle products as GET /newsletters/campaign-options?kind=product answers them (brand empty: the make is a detail). */
function vehicleProducts() {
  return [
    { id: 28621, title: '2024 Porsche Macan', category: 'Preowned', brand: null, sku: null, description: 'Welcoming our accident free, fully maintained 2024 Porsche Macan.', cover_url: IMG, date: '2026-11-24', url: `${SERPA}/used/vehicle/2024-porsche-macan-id15399316.htm`, price_text: '$58,995 CAD', meta: '2024 · 43,604 km · Automatic' },
    { id: 28622, title: '2026 Jeep Wrangler Sahara', category: 'New', brand: null, sku: null, description: 'New 2026 Jeep Wrangler Sahara. White exterior with Black interior.', cover_url: IMG, date: '2026-11-24', url: `${SERPA}/new/vehicle/2026-jeep-wrangler-sahara-id14787558.htm`, price_text: '$62,938 CAD', meta: '2026 · 90 km · Automatic' },
    { id: 28623, title: '2023 Jeep Compass Trailhawk', category: 'Preowned', brand: null, sku: null, description: 'Pre-owned 2023 Jeep Compass Trailhawk.', cover_url: IMG, date: '2026-11-23', url: `${SERPA}/used/vehicle/2023-jeep-compass-trailhawk-id14369260.htm`, price_text: '$31,995 CAD', meta: '2023 · 28,100 km · Automatic' },
  ];
}

async function cardTitles(scope) {
  const items = scope.getByRole('list', { name: 'Campaigns in this section' }).getByRole('listitem');
  const out = [];
  for (let i = 0; i < await items.count(); i++) out.push(((await items.nth(i).locator('p').first().textContent()) || '').trim());
  return out;
}

export async function run({ open, shot, expectVisible, expect, hasOverflow }) {
  for (const [width, height] of [[1280, 1700], [390, 1400]]) {
    const tag = `${width}`;
    const api = createMockApi({ campaigns: seedCampaigns(2), vehicles: seedVehicles(), products: vehicleProducts(), businessAddress: ADDRESS });
    const { page, context } = await open({ width, height, api });
    await page.locator('#nl-name').fill(`Serpa picks ${tag}`);
    const preview = page.locator('aside');
    const addTop = preview.getByRole('button', { name: 'Add a section at the top' });
    if (await addTop.count()) await addTop.click();
    else await page.getByRole('button', { name: 'Add a section at the top' }).first().click();
    await page.getByRole('menuitem', { name: /^Campaign\b/ }).click();
    const picker = page.getByRole('dialog', { name: TITLE });
    await expectVisible(picker, `${tag}: picker opens`);
    const tabs = picker.getByRole('radiogroup', { name: 'Show' });
    const names = await tabs.getByRole('radio').allTextContents();
    expect(JSON.stringify(names) === JSON.stringify(['Vehicles', 'Products', 'Campaigns']), `${tag}: Vehicles | Products | Campaigns for a dealer with both (got ${JSON.stringify(names)})`);

    // The old cars still work.
    await expectVisible(picker.getByRole('list', { name: /vehicles/i }).getByRole('checkbox').first(), `${tag}: the Vehicles tab lists the old cars`);

    // The vehicle products.
    await tabs.getByRole('radio', { name: 'Products' }).click();
    await expectVisible(picker.locator('#nl-campaign-product-28621'), `${tag}: the Products tab lists the vehicle products`);
    expect(api.state.calls.some((c) => c.path === '/newsletters/campaign-options' && /kind=product/.test(c.query)), `${tag}: asked for kind=product`);
    await expectVisible(picker.getByText('$58,995 CAD').first(), `${tag}: the Porsche's price on its row`);
    await expectVisible(picker.getByText('2024 · 43,604 km · Automatic').first(), `${tag}: … and its car-like details`);
    expect(!(await picker.locator('#nl-campaign-product-28621').isDisabled()), `${tag}: a vehicle product can be picked`);
    // Category filter (New / Preowned).
    if (await picker.locator('#nl-campaign-category').count()) {
      await picker.locator('#nl-campaign-category').selectOption('New');
      await page.waitForTimeout(700);
      const listed = await picker.getByRole('list', { name: 'Your products' }).textContent();
      expect(/Wrangler/.test(listed) && !/Macan|Compass/.test(listed), `${tag}: the New category shows only the new vehicle`);
      await picker.locator('#nl-campaign-category').selectOption('');
      await page.waitForTimeout(700);
    }
    await shot(page, `${tag}-serpa-01-picker-vehicle-products`);
    await picker.locator('#nl-campaign-product-28621').check();
    await picker.locator('#nl-campaign-product-28622').check();
    await expectVisible(picker.getByText('2 of 6 chosen'), `${tag}: 2 of 6 chosen`);
    await picker.getByRole('button', { name: 'Done' }).click();

    const section = preview.getByRole('group', { name: 'Campaigns section' }).first();
    await expectVisible(section.getByRole('list', { name: 'Campaigns in this section' }).getByRole('listitem').first(), `${tag}: cards after Done`);
    const order = ['2024 Porsche Macan', '2026 Jeep Wrangler Sahara'];
    expect(JSON.stringify(await cardTitles(section)) === JSON.stringify(order), `${tag}: the two vehicles in picking order (got ${JSON.stringify(await cardTitles(section))})`);
    expect(await section.getByText('View product', { exact: true }).count() === 2, `${tag}: "View product" on both cards`);
    await expectVisible(section.getByText('$58,995 CAD'), `${tag}: price on the card`);
    await expectVisible(section.getByText('2024 · 43,604 km · Automatic'), `${tag}: car-like details on the card`);
    await page.waitForTimeout(1500);
    const sent = api.state.campaignBodies.at(-1);
    expect(JSON.stringify(sent?.selections) === JSON.stringify([{ kind: 'product', id: 28621 }, { kind: 'product', id: 28622 }]), `${tag}: Studio sends the two products (got ${JSON.stringify(sent?.selections)})`);
    expect(!(await hasOverflow(page)), `${tag}: no sideways scroll`);
    await shot(page, `${tag}-serpa-02-cards`);
    const saved = api.state.newsletters[0];
    await context.close();

    if (width === 1280) {
      const again = await open({ width, height: 1600, api, query: `&newsletterId=${saved.id}` });
      const s2 = again.page.locator('aside').getByRole('group', { name: 'Campaigns section' }).first();
      await expectVisible(s2.getByText('2024 Porsche Macan'), `${tag}: cards after reload`);
      expect(JSON.stringify(await cardTitles(s2)) === JSON.stringify(order), `${tag}: reload keeps the vehicles (got ${JSON.stringify(await cardTitles(s2))})`);
      await again.context.close();
    }
  }
}
