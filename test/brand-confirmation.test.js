'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHmac } = require('node:crypto');
const { startServer, withDb } = require('./helpers');

test('brand confirmation is delegated, scoped, versioned and idempotent', async (t) => {
  const server = await startServer({ dbNameSuffix: 'brand_review_' + Date.now(), port: 3287 });
  t.after(() => server.stop());
  const cookies = {};
  const db = (fn) => withDb(server.dbUrl, fn);
  await db(async (c) => {
    await c.query(
      'CREATE TABLE IF NOT EXISTS user_sessions(sid varchar PRIMARY KEY,sess json NOT NULL,expire timestamp NOT NULL)',
    );
    await c.query(
      "INSERT INTO brands(id,name,subscription_status) VALUES('a','Studio A','active'),('b','Studio B','active')",
    );
    for (const [id, role, brand] of [
      ['owner', 'owner', null],
      ['designer', 'designer', 'a'],
      ['other', 'designer', 'b'],
      ['agent', 'agent', null],
    ]) {
      const email = id + '@example.test',
        sid = randomUUID(),
        now = Date.now();
      await c.query(
        'INSERT INTO admin_users(id,email,name,password_hash,role,brand_id,mfa_enabled) VALUES($1,$2,$3,$4,$5,$6,true)',
        [id, email, 'Test ' + id, 'disabled', role, brand],
      );
      const sess = {
        staffUser: { id, email, role, brand_id: brand, mfaEnrolled: true },
        cookie: {
          originalMaxAge: 86400000,
          expires: new Date(now + 86400000).toISOString(),
          httpOnly: true,
          path: '/',
        },
        authAt: now,
        lastActive: now,
      };
      await c.query("INSERT INTO user_sessions VALUES($1,$2,NOW()+INTERVAL '1 day')", [
        sid,
        JSON.stringify(sess),
      ]);
      cookies[id] = encodeURIComponent(
        's:' +
          sid +
          '.' +
          createHmac('sha256', 'test-secret-not-for-production')
            .update(sid)
            .digest('base64')
            .replace(/=+$/, ''),
      );
    }
    await c.query("INSERT INTO products(id,brand_id,reference,price,active) VALUES('p','a','FW27',100,1)");
    await c.query(
      "INSERT INTO orders(id,brand_id,client_name,client_email,status,buyer_signature,agent_signature,agent_signed_at,cgv_accepted,commercial_snapshot,order_number) VALUES('ord','a','Test buyer','buyer@example.test','validated','buyer','agent',NOW(),1,$1,'DEMO-27')",
      [JSON.stringify({ cgv_text_snapshot: 'Conditions de test', payment_terms: '30 days' })],
    );
    await c.query(
      "INSERT INTO order_lines(id,order_id,product_id,quantity,unit_price) VALUES('line','ord','p',3,100)",
    );
  });
  const request = (user, path, method = 'GET', body) =>
    fetch(server.baseUrl + path, {
      method,
      headers: { Cookie: 'sid=' + cookies[user], 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  await db(async (c) => {
    await c.query("UPDATE orders SET internal_notes='hidden-private' WHERE id='ord'");
    await c.query(
      "INSERT INTO order_events(order_id,event_type,note) VALUES('ord','note','hidden-private'),('ord','validated','hidden-private')",
    );
  });
  for (const suffix of ['', '/events']) {
    const response = await request('designer', '/api/orders/ord' + suffix);
    assert.equal(response.status, 200);
    assert.doesNotMatch(await response.text(), /hidden-private/);
  }
  const grant = (enabled, user = 'owner', id = 'designer') =>
    request(user, '/api/staff/' + id + '/brand-confirmation', 'PUT', {
      enabled,
      email: id + '@example.test',
      brand_id: id === 'other' ? 'b' : 'a',
    });
  const detail = async () => {
    const r = await request('designer', '/api/orders/ord');
    assert.equal(r.status, 200);
    return (await r.json()).brandApproval;
  };
  const post = (revision, user = 'designer', accept = true) =>
    request(user, '/api/orders/ord/brand-confirmation', 'POST', { accept, revision });
  assert.equal((await detail()).revision, null);
  assert.equal((await grant(true, 'designer')).status, 403);
  await db(c=>c.query("UPDATE admin_users SET mfa_enabled=false WHERE id='designer'"));
  assert.equal((await grant(true)).status,409);
  await db(c=>c.query("UPDATE admin_users SET mfa_enabled=true WHERE id='designer'"));
  assert.equal((await grant(true)).status, 200);
  const first = (await detail()).revision;
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal((await grant(true, 'owner', 'other')).status, 200);
  for (const user of ['owner', 'agent', 'other']) assert.equal((await post(first, user)).status, 403);
  assert.equal((await post(first, 'designer', false)).status, 400);
  await grant(false);
  assert.equal((await post(first)).status, 403);
  await grant(true);
  await db((c) => c.query("UPDATE order_lines SET quantity=4 WHERE id='line'"));
  assert.equal((await post(first)).status, 409);
  const next = (await detail()).revision;
  const results = await Promise.all([post(next), post(next)]);
  for (const r of results) assert.equal(r.status, 200);
  const { confirmed } = await detail();
  assert.equal(confirmed.staff_name, 'Test designer');
  assert.ok(confirmed.confirmed_at);
  await db(async (c) => {
    assert.equal((await c.query('SELECT staff_id FROM brand_confirmations')).rows.length, 1);
    assert.equal(
      (await c.query("SELECT id FROM order_events WHERE event_type='brand_confirmed'")).rowCount,
      1,
    );
  });
  const pdf = await request('designer', '/api/orders/ord/pdf');
  assert.equal(pdf.status, 200);
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    '%PDF-',
  );
  await db((c) => c.query("UPDATE orders SET delivery_window='April' WHERE id='ord'"));
  assert.equal((await detail()).confirmed, null);
  assert.equal((await post(next)).status, 409);
  const latest = (await detail()).revision;
  assert.equal((await post(latest)).status, 200);
  const status = (value) => request('owner', '/api/orders/ord/status', 'PUT', { status: value });
  assert.equal((await status('cancelled')).status, 200);
  assert.equal((await post(latest)).status, 409);
  assert.equal((await status('validated')).status, 200);
  assert.equal((await detail()).confirmed, null);
  assert.equal((await post(latest)).status, 409);
});
