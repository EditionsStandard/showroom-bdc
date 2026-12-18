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
        if (p === '/api/public/orders') return route.abort();
        if (p === '/api/me')
          return send({ role: 'owner', name: 'Synthetic agent', email: 'agent@example.test' });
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
      for (let n = 0; n < 3; n++) await page.locator('#btn-next').click();
      await page.evaluate(() => toggleSigMode());
      await page.locator('#sig-typed').fill('Test Client');
      await page.locator('#cgv-checkbox').check();
      await page.locator('#btn-sign-confirm').click();
      await page.waitForFunction(() =>
        document.querySelector('#order-warning').textContent.includes('Confirmation unavailable'),
      );
      assert.equal(await page.evaluate(() => localStorage.getItem('bdc_pending_orders')), null);
      await page.locator('.sales-switch-buyer').click();
      await page.locator('#sales-buyer-lookup option').nth(2).waitFor({ state: 'attached' });
      await page.locator('#sales-buyer-lookup').selectOption('1');
      await page.locator('#sales-buyer-form button[type=submit]').click();
      assert.deepEqual(
        await page.evaluate(() => [
          document.querySelector('#sig-typed-preview').textContent,
          document.querySelector('#sig-typed').value,
          document.querySelector('#cgv-checkbox').checked,
          Object.keys(cart).length,
        ]),
        ['', '', false, 0],
      );
      assert.deepEqual(errors, []);
      await context.close();
      console.log('PASS lost response, shared device reset ' + profile.name);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
