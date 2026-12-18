'use strict';

const { revision } = require('./brand-confirmation');

// Read totals, line values and receipts in the same PostgreSQL snapshot.
// Only the timestamp of a matching receipt may leave this module.
async function buyerOrderList(pool, session, view) {
  const legacy = view === 'legacy';
  const history = view === 'history';
  const filter = legacy ? 'o.brand_id=$1 AND o.client_email=$2' : 'o.buyer_id=$1';
  const params = legacy ? [session.buyerBrandId, session.buyerEmail] : [session.buyerPortal.id];
  const { rows } = await pool.query(
    `
    SELECT o.id, o.order_number, o.brand_id, b.name AS brand_name, o.status, o.created_at,
      o.client_name, o.client_email, o.client_company, o.client_phone, o.client_country,
      o.notes, o.cgv_accepted, o.delivery_window, o.buyer_po_number,
      o.brand_review_cycle, o.agent_signed_at, o.agent_signed_by, c.receipts,
      CASE WHEN c.receipts IS NOT NULL THEN o.commercial_snapshot END AS commercial_snapshot,
      CASE WHEN c.receipts IS NOT NULL THEN o.buyer_signature END AS buyer_signature,
      CASE WHEN c.receipts IS NOT NULL THEN o.agent_signature END AS agent_signature,
      items.total, items.lines
    FROM orders o JOIN brands b ON b.id=o.brand_id
    LEFT JOIN LATERAL (
      SELECT jsonb_object_agg(revision,confirmed_at) AS receipts FROM brand_confirmations
      WHERE order_id=o.id AND brand_id=o.brand_id
    ) c ON true
    LEFT JOIN LATERAL (
      SELECT SUM(l.quantity*l.unit_price) AS total,
        json_agg(json_build_object(
          'id',l.id,'product_id',l.product_id,'reference',p.reference,'product_color',p.color,
          'variant_color',l.variant_color,'size',l.size,'quantity',l.quantity,'unit_price',l.unit_price::text,
          'price_retail',l.price_retail::text,'note',l.note,'description',p.description
        ) ORDER BY p.reference,l.id) FILTER (WHERE $${params.length + 1}::boolean OR c.receipts IS NOT NULL) AS lines
      FROM order_lines l JOIN products p ON p.id=l.product_id WHERE l.order_id=o.id
    ) items ON true
    WHERE ${filter}
    ORDER BY o.created_at DESC,o.id
  `,
    [...params, history],
  );
  return rows.map((o) => {
    const lines = o.lines || [];
    const key = o.receipts && revision(o, lines);
    const at = key && o.receipts[key];
    const common = {
      id: o.id,
      order_number: o.order_number,
      status: o.status,
      created_at: o.created_at,
      brand_confirmed_at: at ? new Date(at).toISOString() : null,
    };
    if (legacy) return { ...common, total: o.total };
    if (history)
      return {
        ...common,
        brand_name: o.brand_name,
        notes: o.notes,
        lines: lines.map((l) => ({
          size: l.size,
          quantity: l.quantity,
          unit_price: l.unit_price,
          price_retail: l.price_retail,
          reference: l.reference,
          color: l.variant_color || l.product_color,
          description: l.description,
        })),
      };
    return {
      ...common,
      brand_id: o.brand_id,
      brand_name: o.brand_name,
      total: o.total,
      client_name: o.client_name,
      client_email: o.client_email,
      client_company: o.client_company,
      client_phone: o.client_phone,
      client_country: o.client_country,
      notes: o.notes,
      cgv_accepted: o.cgv_accepted,
      delivery_window: o.delivery_window,
      buyer_po_number: o.buyer_po_number,
    };
  });
}
module.exports = { buyerOrderList };
