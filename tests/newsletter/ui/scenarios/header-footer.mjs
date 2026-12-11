// Task 7: header logo / colour / title, and the e-card footer with the business address.
import { IMG } from '../mock-api.mjs';

const FILE = new URL('../../../../public/pwa-icon-192.png', import.meta.url).pathname;

export async function run({ open, shot, expectVisible, expect }) {
  const { page, api, context } = await open({ view: 'blocks', width: 900, height: 3800 });
  const gallery = (name) => page.getByTestId(`gallery-${name}`);
  const data = async (name) => JSON.parse(await gallery(name).getByTestId('gallery-data').textContent());
  const h = gallery('Header');

  await expectVisible(h.getByText('Serpa Chrysler').first(), 'header title shown');
  await h.getByTestId('nl-logo-input').setInputFiles(FILE);
  await expectVisible(h.locator(`img[src="${IMG}"]`), 'logo shown');
  await h.getByRole('radio', { name: 'Green' }).click();
  expect((await data('Header')).background_color === '#059669', 'background colour saved');
  // 3 Nov: one switch "Header background: Colour | Image"; banners are no longer offered for new use.
  expect(await h.getByRole('radio', { name: 'Banner image' }).count() === 0, 'no Banner image option');
  expect(await h.getByTestId('nl-banner-input').count() === 0, 'no banner upload');
  await h.getByLabel('Header title').fill('Serpa Chrysler Jeep');
  const header = await data('Header');
  expect(header.logo_url === IMG && header.title === 'Serpa Chrysler Jeep' && header.banner_url === null, `header saved (got ${JSON.stringify(header)})`);
  await shot(page, '00-header-logo');

  const f = gallery('Footer');
  // Deepak 23 Nov (Fresha-style footer): no e-card any more — Powered by + logo, the unsubscribe lines, the address.
  for (const gone of ['samantha@serpachrysler.ca', '+1 416 555 0100', 'Your e-card comes from Profile settings']) {
    expect(await f.getByText(gone, { exact: false }).count() === 0, `footer: no ${gone}`);
  }
  expect(await f.getByRole('img', { name: 'Instagram' }).count() === 0, 'footer: no social icons');
  await expectVisible(f.getByText('Powered by', { exact: true }), 'Powered by');
  await expectVisible(f.getByText(/You’re receiving this email because you’re in touch with/), 'why they get it');
  await expectVisible(f.getByText('unsubscribe here'), 'unsubscribe line');
  const stashtLink = f.getByRole('link', { name: 'Stasht' });
  await expectVisible(stashtLink, 'Stasht logo link');
  expect(await stashtLink.getAttribute('href') === 'https://stasht.com', 'the logo links to stasht.com');
  expect(await stashtLink.locator('img').evaluate((i) => i.complete && i.naturalWidth > 0), 'the logo image loads');
  // Chris 9 Dec: subtle, one line: "Powered by [logo]", the logo 16 px tall (it was 130x34 on its own line).
  const logoBox = await stashtLink.locator('img').boundingBox();
  const wordsBox = await f.locator('[data-nl-powered-by]').boundingBox();
  expect(logoBox && Math.round(logoBox.height) === 16, `logo is 16 px tall (got ${logoBox && logoBox.height})`);
  expect(wordsBox && wordsBox.height <= 20, `Powered by and the logo share one line (row ${wordsBox && wordsBox.height} px tall)`);
  await f.getByLabel('Business address').fill('4505 Steeles Ave W, Toronto, ON');
  await f.getByRole('button', { name: 'Save address' }).click();
  await expectVisible(f.getByText('4505 Steeles Ave W, Toronto, ON'), 'address shown');
  expect(api.state.calls.some((c) => c.method === 'PUT' && c.path === '/newsletter-brand' && c.body?.business_address === '4505 Steeles Ave W, Toronto, ON'), 'address saved to the brand');
  await shot(page, '01-header-footer');
  await context.close();
}
