'use strict';
const { browserType, profiles, contextOptions } = require('./buyer-browser-profiles.cjs');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
(async () => {
  const browser = await browserType.launch({ headless: true });
  try {
    for (const profile of profiles) {
      const context = await browser.newContext(contextOptions(profile));
      await context.addInitScript(() => localStorage.setItem('portal_lang', 'en'));
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      let payload,
        fail = true,
        posts = 0;
      await page.route('**/*', async (route) => {
        const u = new URL(route.request().url()),
          p = u.pathname;
        const send = (d, status = 200) =>
          route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(d) });
        if (u.origin !== 'http://sales.test') return route.abort();
        if (p === '/commande/brand-a')
          return route.fulfill({
            contentType: 'text/html',
            body: fs.readFileSync('public/commande.html', 'utf8'),
          });
        if (['/sales-session-v45.css', '/es-brand-theme.css', '/fonts/brand.css'].includes(p))
          return route.fulfill({ contentType: 'text/css', body: fs.readFileSync('public' + p, 'utf8') });
        if (p === '/countries.js')
          return route.fulfill({
            contentType: 'application/javascript',
            body: fs.readFileSync('public' + p, 'utf8'),
          });
        if (p === '/buyer-v45-wordmark.png')
          return route.fulfill({ contentType: 'image/png', body: fs.readFileSync('public' + p) });
        if (p === '/api/public/brands/brand-a')
          return send({
            brand: { name: 'Synthetic collection', cgv_text: 'Synthetic terms' },
            products: [
              {
                id: 'p1',
                reference: 'SAMPLE-1',
                sizes: 'M,L',
                price: 100,
                price_retail: 260,
                variants: JSON.stringify([{ color: 'Gold' }, { color: 'Silver' }]),
              },
              {
                id: 'p2',
                reference: 'SAMPLE-2',
                sizes: '',
                price: 0,
                variants: JSON.stringify([{ color: 'Black' }, { color: 'Blue' }]),
              },
            ],
          });
        if (p === '/api/me')
          return send({ role: 'agent', name: 'Synthetic agent', email: 'agent@example.test' });
        if (p === '/api/buyers')
          return send([
            { email: 'synthetic@example.test', company: 'Synthetic Shop', name: 'Buyer One', country: 'FR' },
            { email: 'second@example.test', company: 'Second Shop', name: 'Buyer Two', country: 'DE' },
          ]);
        if (p === '/api/brands/brand-a/agent-selection') {
          posts++;
          payload = route.request().postDataJSON();
          return fail
            ? send({ error: 'Synthetic scope refusal' }, 403)
            : send({ ok: true, token: 'synthetic-token' });
        }
        if (p === '/api/public/translate') return send({ translations: [] });
        if (p.startsWith('/api/')) return send([]);
        return route.fulfill({ status: 404, body: '' });
      });
      await page.goto('http://sales.test/commande/brand-a');
      await page.locator('body.sales-session-mode').waitFor();
      await page.locator('#btn-start').click();
      await page.locator('#sales-buyer-lookup option').nth(1).waitFor({ state: 'attached' });
      await page.locator('#sales-buyer-lookup').selectOption('0');
      await page.locator('#sales-buyer-form button[type=submit]').click();
      await page.locator('#sales-buyer-modal').waitFor({ state: 'hidden' });
      await page.locator('[data-pid="p1"][data-size="M"][data-delta="1"]').click();
      await page.locator('#vcolors_p1 .color-btn').nth(1).click();
      await page.locator('[data-pid="p1"][data-size="M"][data-delta="1"]').click();
      await page.evaluate(() => applyFilters());
      assert.equal(await page.locator('#vcolors_p1 .color-btn.active').innerText(), 'Silver');
      assert.equal(await page.locator('#qd_p1_M').innerText(), '1');
      await page.locator('#vcolors_p2 .color-btn').nth(1).click();
      await page.locator('[data-pid="p2"][data-size=""][data-delta="1"]').click();
      await page.locator('#vcolors_p2 .color-btn').nth(0).click();
      assert.equal(await page.locator('#qd_p2_').innerText(), '0');
      await page.locator('#vcolors_p2 .color-btn').nth(1).click();
      assert.equal(await page.locator('#qd_p2_').innerText(), '1');
      assert.match(await page.locator('#sales-budget-note').innerText(), /Known subtotal/);
      assert.match(await page.locator('#cart-total').innerText(), /200\.00/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      if (process.env.SCREENSHOT_DIR) {
        fs.mkdirSync(process.env.SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({
          path: path.join(process.env.SCREENSHOT_DIR, 'sales-session-' + profile.name + '.png'),
        });
      }
      await page.locator('.sales-switch-buyer').click();
      await page.locator('#sales-buyer-lookup option').nth(2).waitFor({ state: 'attached' });
      await page.locator('#sales-buyer-lookup').selectOption('1');
      await page.locator('#sales-buyer-form button[type=submit]').click();
      assert.equal(await page.evaluate(() => Object.keys(cart).length), 0);
      await page.locator('[data-pid="p1"][data-size="L"][data-delta="1"]').click();
      await page.locator('.sales-switch-buyer').click();
      await page.locator('#sales-draft-lookup').selectOption('synthetic@example.test|FR');
      await page.locator('#sales-buyer-form button[type=submit]').click();
      assert.equal(await page.evaluate(() => Object.keys(cart).length), 3);
      assert.equal(await page.evaluate(() => localStorage.getItem('bdc_cart_brand-a')), null);
      await page.locator('#btn-next').click();
      await page.locator('#btn-next').click();
      assert.equal(
        await page.locator('#btn-next').innerText(),
        await page.locator('.sales-send-action').innerText(),
      );
      await page.locator('#btn-next').click();
      assert.equal(await page.locator('#agent-send-modal').isVisible(), true);
      assert.equal(await page.locator('#page4').isVisible(), false);
      await page.locator('#agent-send-email').fill('synthetic@example.test');
      await page.locator('#agent-send-country').selectOption('FR');
      await page.locator('#agent-send-btn').click();
      await page.waitForFunction(() =>
        document.querySelector('#agent-send-result').textContent.includes('scope refusal'),
      );
      assert.equal(payload.client_country, 'FR');
      assert.equal(payload.items.find((x) => x.product_id === 'p2').variant_color, 'Blue');
      assert.deepEqual(
        payload.items
          .filter((x) => x.product_id === 'p1')
          .map((x) => x.variant_color)
          .sort(),
        ['Gold', 'Silver'],
      );
      assert.equal(await page.evaluate(() => Object.keys(cart).length), 3);
      fail = false;
      await page.locator('#agent-send-btn').click();
      await page.waitForFunction(() =>
        document.querySelector('#agent-send-result').textContent.includes('Selection saved'),
      );
      assert.equal(posts, 2);
      assert.equal(await page.evaluate(() => Object.keys(cart).length), 0);
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        'PASS sales session color quantities, country, scope refusal and preserved selection: ' +
          profile.name,
      );
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
