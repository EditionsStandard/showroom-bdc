'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { orderDocumentTitle } = require('../lib/order-document-title');

const signed = { buyer_signature: 'buyer', agent_signature: 'agent' };
test('an internal status cannot assert signatures or brand approval', () => {
  for (const status of ['confirmed','validated','in_production','shipped']) {
    assert.equal(orderDocumentTitle({status}), 'PROPOSITION DE COMMANDE');
    assert.equal(orderDocumentTitle({status,agent_signature:'agent'}), 'PROPOSITION DE COMMANDE');
    assert.equal(orderDocumentTitle({status,buyer_signature:'buyer'}), 'PROPOSITION SIGNÉE PAR L’ACHETEUR');
    assert.equal(orderDocumentTitle({status,...signed}), 'BON DE COMMANDE — SIGNATURES ACHETEUR ET AGENCE');
  }
});
test('draft and cancelled states take precedence over signatures', () => {
  assert.equal(orderDocumentTitle({status:'cancelled',...signed}), 'COMMANDE ANNULÉE');
  assert.equal(orderDocumentTitle({status:'draft',...signed}), 'BROUILLON');
});
