'use strict';
window.brandApprovalUI = (() => {
  const en = () => currentLang === 'en';
  const t = (fr, english) => (en() ? english : fr);
  function grants(staff) {
    for (const row of document.querySelectorAll('tr[data-staff-id]')) {
      const s = staff.find((x) => x.id === row.dataset.staffId);
      if (!s || s.role !== 'designer' || !s.brand_id) continue;
      const button = document.createElement('button');
      button.className = 'btn btn-sm';
      button.type = 'button';
      const enable = !s.can_confirm_brand;
      button.disabled = enable && !s.mfa_enabled;
      button.textContent = button.disabled
        ? t('Double authentification requise', 'MFA required')
        : enable
          ? t('Autoriser la confirmation', 'Allow order confirmation')
          : t('Retirer le droit de confirmer', 'Revoke order confirmation');
      button.onclick = async () => {
        if (!confirm(button.textContent + ' — ' + s.email + ' · ' + s.brand_name + ' ?')) return;
        button.disabled = true;
        try {
          const r = await fetch('/api/staff/' + encodeURIComponent(s.id) + '/brand-confirmation', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: enable, brand_id: s.brand_id, email: s.email }),
          });
          if (!r.ok) throw Error();
        } catch {
          toast(t('Vérifiez les droits avant de réessayer.', 'Check access before retrying.'));
        } finally {
          await loadStaff();
        }
      };
      row.lastElementChild.prepend(button);
      row.lastElementChild.style.flexWrap = 'wrap';
    }
  }
  function render(order, approval) {
    const el = document.getElementById('mo-brand-approval');
    el.replaceChildren();
    el.hidden = !approval || (!approval.confirmed && !approval.revision && order.status !== 'validated');
    if (el.hidden) return;
    const add = (tag, text, parent = el) => {
      const a = document.createElement(tag);
      a.textContent = text;
      parent.append(a);
      return a;
    };
    add('strong', t('Accord de la marque', 'Brand approval'));
    if (approval.confirmed) {
      add(
        'p',
        t('Confirmé par ', 'Confirmed by ') +
          approval.confirmed.staff_name +
          ' · ' +
          new Date(approval.confirmed.confirmed_at).toLocaleString(en() ? 'en-GB' : 'fr-FR'),
      );
      return;
    }
    if (!approval.revision) {
      add('p', t('Aucun accord enregistré pour cette version.', 'No approval recorded for this version.'));
      return;
    }
    const details = add('details', '');
    details.open = true;
    add('summary', t('Voir les conditions de cette commande', 'Review terms for this order'), details);
    const terms = order.commercial_snapshot;
    add(
      'p',
      [
        order.delivery_window && t('Livraison · ', 'Delivery · ') + order.delivery_window,
        terms.payment_terms && t('Paiement · ', 'Payment · ') + terms.payment_terms,
        terms.delivery_terms && t('Expédition · ', 'Shipping · ') + terms.delivery_terms,
        terms.return_terms && t('Retours · ', 'Returns · ') + terms.return_terms,
        terms.cgv_text_snapshot,
      ]
        .filter(Boolean)
        .join('\n\n'),
      details,
    ).style.whiteSpace = 'pre-wrap';
    const label = add('label', '');
    label.style.cssText =
      'display:block;margin:14px 0;font-size:14px;text-transform:none;letter-spacing:normal;color:inherit;cursor:pointer';
    const box = add('input', '', label);
    box.type = 'checkbox';
    box.style.cssText = 'width:auto;margin-right:8px';
    label.append(
      t(
        'Je suis habilité à confirmer cette commande et ses conditions pour ',
        'I am authorized to confirm this order and its terms for ',
      ) +
        order.brand_name +
        '.',
    );
    const button = add('button', t('Confirmer la commande', 'Confirm order'));
    button.type = 'button';
    button.className = 'btn btn-primary';
    button.disabled = true;
    button.style.cssText = 'margin-top:12px;min-height:44px';
    box.onchange = () => (button.disabled = !box.checked);
    const message = add('p', '');
    message.setAttribute('role', 'status');
    button.onclick = async () => {
      if (!box.checked || button.disabled || _currentOrderId !== order.id) return;
      button.disabled = box.disabled = true;
      try {
        const r = await fetch('/api/orders/' + encodeURIComponent(order.id) + '/brand-confirmation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accept: true, revision: approval.revision }),
        });
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!data.confirmed) throw Error();
        if (_currentOrderId === order.id) await viewOrder(order.id);
      } catch {
        message.textContent = t(
          'Rouvrez la commande pour vérifier sa version, vos droits et la confirmation.',
          'Reopen the order to check its version, your access and the result.',
        );
      }
    };
  }
  return { grants, render };
})();
