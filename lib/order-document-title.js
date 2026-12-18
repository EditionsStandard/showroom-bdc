'use strict';

// An agency signature alone is not evidence that the brand accepted an order.
function orderDocumentTitle(order) {
  if (order.status === 'cancelled') return 'COMMANDE ANNULÉE';
  if (order.status === 'draft') return 'BROUILLON';
  if (order.buyer_signature && order.agent_signature) {
    return 'BON DE COMMANDE — SIGNATURES ACHETEUR ET AGENCE';
  }
  if (order.buyer_signature) return 'PROPOSITION SIGNÉE PAR L’ACHETEUR';
  return 'PROPOSITION DE COMMANDE';
}

module.exports = { orderDocumentTitle };
