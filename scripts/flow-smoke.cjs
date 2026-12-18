'use strict';
const { browserType, profiles, contextOptions } = require('./buyer-browser-profiles.cjs');
const { startServer, withDb, id } = require('../test/helpers');
const { randomUUID, createHmac } = require('node:crypto');
const assert = require('node:assert/strict');
(async () => {
  let server, browser;
  try {
    server = await startServer({ dbNameSuffix: 'agent_live_' + Date.now(), port: 3279 });
    const brand = id('brand'),
      other = id('brand'),
      staff = id('agent'),
      product = id('product'),
      otherProduct = id('product'),
      sid = randomUUID(),
      now = Date.now();
    await withDb(server.dbUrl, async (db) => {
      await db.query(
        'CREATE TABLE IF NOT EXISTS user_sessions(sid varchar PRIMARY KEY,sess json NOT NULL,expire timestamp NOT NULL)',
      );
      for (const [b, name] of [
        [brand, 'Synthetic assigned brand'],
        [other, 'Synthetic other brand'],
      ])
        await db.query("INSERT INTO brands(id,name,subscription_status) VALUES($1,$2,'active')", [b, name]);
      await db.query(
        "INSERT INTO admin_users(id,email,password_hash,role,brand_id,name,mfa_enabled) VALUES($1,'agent@example.test','not-a-password','agent',$2,'Synthetic agent',true)",
        [staff, brand],
      );
      await db.query("INSERT INTO user_sessions(sid,sess,expire) VALUES($1,$2,NOW()+INTERVAL '1 day')", [
        sid,
        JSON.stringify({
          cookie: {
            originalMaxAge: 86400000,
            expires: new Date(now + 86400000).toISOString(),
            httpOnly: true,
            path: '/',
          },
          staffUser: {
            id: staff,
            role: 'agent',
            brand_id: brand,
            email: 'agent@example.test',
            mfaEnrolled: true,
          },
          authAt: now,
          lastActive: now,
        }),
      ]);
      for (const [p, b] of [
        [product, brand],
        [otherProduct, other],
      ])
        await db.query(
          "INSERT INTO products(id,brand_id,reference,price,active,collection_name) VALUES($1,$2,'SYN-PRODUCT',100,1,'FW27')",
          [p, b],
        );
      await db.query("INSERT INTO agent_scope_grants(staff_id,brand_id,country_code) VALUES ($1,$2,'FR')", [
        staff,
        brand,
      ]);
      await db.query("UPDATE products SET sizes='M,L',color='Gold',variants=$1 WHERE id=$2", [
        JSON.stringify([{ color: 'Gold' }, { color: 'Silver' }]),
        product,
      ]);
      await db.query(
        "INSERT INTO buyers(id,email,password_hash,name,company,country) VALUES($1,'buyer@example.test',$2,'Synthetic Client','Shop Test','FR')",
        [id('buyer'), await require('bcryptjs').hash('TestingOnly123!', 5)],
      );
    });
    const signed = encodeURIComponent(
      's:' +
        sid +
        '.' +
        createHmac('sha256', 'test-secret-not-for-production')
          .update(sid)
          .digest('base64')
          .replace(/=+$/, ''),
    );
    const base = server.baseUrl,
      headers = { Cookie: 'sid=' + signed, 'Content-Type': 'application/json' };
    const staffApi = async (p, data) => {
      const r = await fetch(base + p, {
        headers,
        ...(data ? { method: 'POST', body: JSON.stringify(data) } : {}),
      });
      if (!r.ok) throw Error(r.status + ' ' + (await r.text()).slice(0, 200));
      return r;
    };
    const sel = await (
      await staffApi('/api/brands/' + brand + '/agent-selection', {
        client_name: 'Synthetic Client',
        client_email: 'buyer@example.test',
        client_country: 'FR',
        items: ['Gold', 'Silver'].map((variant_color, i) => ({
          product_id: product,
          size: 'M',
          quantity: i + 3,
          variant_color,
        })),
      })
    ).json();
    browser = await browserType.launch();
    const ctx = await browser.newContext(contextOptions(profiles[Number(process.env.PROFILE || 1)]));
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    await page.route('**/*', (r) => (new URL(r.request().url()).origin === base ? r.continue() : r.abort()));
    page.on('pageerror', (e) => console.log(e.message));
    page.on('response', (r) => {
      if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname.slice(0, 22));
    });
    await page.goto(base + '/selection/' + sel.token);
    await page.locator('#pw').fill('TestingOnly123!');
    await page.locator('#cgv').check();
    const lines = await page.evaluate(() => selectionLines());
    console.log(lines.map((x) => [x.variant_color, x.quantity]));
    assert.deepEqual(lines.map((x) => x.quantity).sort(), [3, 4]);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    assert.ok(
      await page.evaluate(
        () =>
          document.querySelector('nav').getBoundingClientRect().bottom <=
            document.querySelector('#bar').getBoundingClientRect().top + 1 &&
          document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const sig = page.locator('#sig');
    await sig.evaluate((c) => c.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(300);
    const box = await sig.boundingBox();
    await page.mouse.move(box.x + 20, box.y + 55);
    await page.mouse.click(box.x + 20, box.y + 55);
    assert.equal(await page.evaluate(() => drawn), false);
    await page.mouse.down();
    for (let x = 21; x < 160; x += 3) await page.mouse.move(box.x + x, box.y + 55 + 20 * Math.sin(x / 10));
    await page.mouse.up();
    assert.ok(await page.evaluate(() => drawn));
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/confirm'), { timeout: 10000 }),
      page.locator('#confirm-btn').click(),
    ]);
    const data = await res.json();
    assert.ok(data.ok, data.error);
    const path = '/api/orders/' + data.order_id;
    const duplicate = await ctx.request.post(base + '/api/selection/' + sel.token + '/confirm', { data: {} });
    assert.equal(duplicate.status(), 410);
    const signature = await page.evaluate(() => {
      let c = document.createElement('canvas'),
        p = c.getContext('2d');
      p.font = '24px sans-serif';
      p.fillText('TEST AGENCY', 12, 60);
      return c.toDataURL();
    });
    await staffApi(path + '/sign', { signature });
    const pdf = await staffApi(path + '/pdf');
    assert.match(pdf.headers.get('content-type'), /pdf/);
    assert.equal(
      Buffer.from(await pdf.arrayBuffer())
        .subarray(0, 5)
        .toString(),
      '%PDF-',
    );
    await withDb(server.dbUrl, async (db) => {
      const r = await db.query(
        'SELECT status, buyer_signature,agent_signature,cgv_accepted FROM orders WHERE id=$1',
        [data.order_id],
      );
      let o = r.rows[0];
      assert.equal(o.status, 'validated');
      assert.ok(o.buyer_signature && o.agent_signature && o.cgv_accepted);
      assert.equal((await db.query('SELECT count(*)::int FROM orders')).rows[0].count, 1);
    });
    console.log('PASS double signature and PDF');
  } finally {
    await browser?.close();
    server?.stop();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
