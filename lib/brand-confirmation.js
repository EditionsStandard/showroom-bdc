'use strict';
const { createHash } = require('node:crypto');

async function migrate(pool) {
  await pool.query(`
 ALTER TABLE orders ADD COLUMN IF NOT EXISTS brand_review_cycle INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS can_confirm_brand BOOLEAN NOT NULL DEFAULT false;
 CREATE TABLE IF NOT EXISTS brand_confirmations (
   order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
   brand_id TEXT NOT NULL, revision TEXT NOT NULL,
   staff_id TEXT NOT NULL, staff_name TEXT NOT NULL, staff_email TEXT NOT NULL,
   confirmed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
   PRIMARY KEY(order_id, revision)
 );`);
}

function revision(o, lines) {
  const terms = o.commercial_snapshot;
  if (
    !o.buyer_signature ||
    !o.agent_signature ||
    !o.agent_signed_at ||
    !o.cgv_accepted ||
    !lines.length ||
    typeof terms?.cgv_text_snapshot !== 'string' ||
    !terms.cgv_text_snapshot.trim() ||
    !['validated', 'in_production', 'shipped', 'archived'].includes(o.status)
  )
    return null;
  const items = lines
    .map((l) => [
      l.id,
      l.product_id,
      l.reference,
      l.variant_color || l.product_color || '',
      l.size,
      l.quantity,
      String(l.unit_price),
      String(l.price_retail),
      l.note,
    ])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return createHash('sha256')
    .update(
      JSON.stringify([
        1,
        o.brand_review_cycle,
        o.id,
        o.brand_id,
        o.brand_name,
        o.order_number,
        o.buyer_po_number,
        o.client_company,
        o.client_email,
        o.client_name,
        o.client_country,
        o.delivery_window,
        o.notes,
        o.buyer_signature,
        o.agent_signature,
        o.agent_signed_by,
        o.agent_signed_at,
        terms.cgv_text_snapshot,
        terms.payment_terms,
        terms.delivery_terms,
        terms.return_terms,
        items,
      ]),
    )
    .digest('hex');
}
async function receipt(db, order, version) {
  if (!version) return null;
  const r = await db.query(
    'SELECT staff_name,confirmed_at FROM brand_confirmations WHERE order_id=$1 AND brand_id=$2 AND revision=$3',
    [order.id, order.brand_id, version],
  );
  return r.rows[0] || null;
}
async function info(pool, req, o, lines) {
  const version = revision(o, lines);
  const confirmed = await receipt(pool, o, version);
  let allowed = false;
  if (version && !confirmed && o.status === 'validated' && req.userRole === 'designer') {
    const r = await pool.query(
      "SELECT 1 FROM admin_users WHERE id=$1 AND brand_id=$2 AND role='designer' AND can_confirm_brand AND mfa_enabled",
      [req.session.staffUser.id, o.brand_id],
    );
    allowed = r.rowCount === 1;
  }
  return { confirmed, revision: allowed ? version : null };
}
function register({ app, pool, requireRole, logAudit }) {
  app.put('/api/staff/:id/brand-confirmation', requireRole('owner'), async (req, res) => {
    const { enabled, brand_id, email } = req.body || {};
    if (typeof enabled !== 'boolean' || !brand_id || typeof email !== 'string') return res.sendStatus(400);
    const r = await pool.query(
      "UPDATE admin_users SET can_confirm_brand=$1 WHERE id=$2 AND role='designer' AND brand_id=$3 AND email=$4 AND (NOT $1 OR mfa_enabled IS TRUE)",
      [enabled, req.params.id, brand_id, email],
    );
    if (!r.rowCount) return res.sendStatus(409);
    logAudit(
      req,
      enabled ? 'grant_brand_confirmation' : 'revoke_brand_confirmation',
      'staff',
      req.params.id,
      brand_id,
    );
    res.json({ enabled });
  });
  app.post('/api/orders/:id/brand-confirmation', requireRole('designer'), async (req, res) => {
    const body = req.body || {};
    if (body.accept !== true || typeof body.revision !== 'string' || !/^[a-f0-9]{64}$/.test(body.revision))
      return res.sendStatus(400);
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const deny = async (code) => {
        await db.query('ROLLBACK');
        res.sendStatus(code);
      };
      const actor = (
        await db.query(
          "SELECT id,name,email,brand_id FROM admin_users WHERE id=$1 AND role='designer' AND brand_id=$2 AND mfa_enabled AND can_confirm_brand FOR SHARE",
          [req.session.staffUser.id, req.userBrandId],
        )
      ).rows[0];
      if (!actor) return await deny(403);
      const order = (
        await db.query(
          'SELECT o.*,b.name AS brand_name FROM orders o JOIN brands b ON b.id=o.brand_id WHERE o.id=$1 AND o.brand_id=$2 FOR UPDATE OF o FOR SHARE OF b',
          [req.params.id, actor.brand_id],
        )
      ).rows[0];
      if (!order) return await deny(403);
      if (order.status !== 'validated') return await deny(409);
      const lines = (
        await db.query(
          'SELECT l.*,p.reference,p.color AS product_color FROM order_lines l JOIN products p ON p.id=l.product_id WHERE l.order_id=$1 FOR SHARE OF l,p',
          [order.id],
        )
      ).rows;
      const version = revision(order, lines);
      if (!version || body.revision !== version) return await deny(409);
      const inserted = await db.query(
        'INSERT INTO brand_confirmations(order_id,brand_id,revision,staff_id,staff_name,staff_email) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING confirmed_at',
        [order.id, order.brand_id, version, actor.id, actor.name.trim() || actor.id, actor.email],
      );
      if (inserted.rowCount)
        await db.query(
          "INSERT INTO order_events(order_id,event_type,note,created_by,detail) VALUES($1,'brand_confirmed',$2,$3,$4)",
          [
            order.id,
            'Accord de la marque enregistré pour la version ' + version.slice(0, 12),
            actor.name.trim() || actor.id,
            JSON.stringify({ revision: version }),
          ],
        );
      const confirmed = await receipt(db, order, version);
      await db.query('COMMIT');
      res.json({ confirmed });
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    } finally {
      db.release();
    }
  });
}
module.exports = { migrate, register, info, receipt, revision };
