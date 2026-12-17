'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanWebsite, cleanInstagram, validateBuyerAccessRequest } = require('../lib/buyer-access-validation');

test('website: URL http(s) normalisee, les schemas dangereux sont rejetes', () => {
  assert.equal(cleanWebsite('boutique.fr'), 'https://boutique.fr/');
  assert.equal(cleanWebsite('https://store.co.uk/shop'), 'https://store.co.uk/shop');
  for (const bad of ['', 'localhost', 'javascript:alert(1)', 'https://admin:secret@store.fr', 'ftp://store.fr']) {
    assert.equal(cleanWebsite(bad), null, bad);
  }
});

test('instagram: compte, arobase ou URL du profil seulement', () => {
  assert.equal(cleanInstagram('@Store.Paris'), 'store.paris');
  assert.equal(cleanInstagram('https://www.instagram.com/STORE/'), 'store');
  for (const bad of ['', 'a..b', 'bad handle', 'https://badinstagram.com/store', 'https://instagram.com/store/reels', 'https://instagram.com/store?x=1']) {
    assert.equal(cleanInstagram(bad), null, bad);
  }
});

test('une demande publique exige une boutique et au moins un lien professionnel valide', () => {
  const good = { company:'Sample Boutique', website:'sample.fr', instagram:'@sampleboutique' };
  assert.equal(validateBuyerAccessRequest(good).ok, true);
  assert.deepEqual(validateBuyerAccessRequest({...good, instagram:''}), {ok:true,company:'Sample Boutique',website:'https://sample.fr/',instagram:''});
  assert.deepEqual(validateBuyerAccessRequest({...good, website:undefined}), {ok:true,company:'Sample Boutique',website:'',instagram:'sampleboutique'});
  assert.equal(validateBuyerAccessRequest({...good,website:' ',instagram:''}).ok,false);
  assert.equal(validateBuyerAccessRequest({...good,company:''}).ok,false);
  for (const bad of [false,{},'javascript:alert(1)']) assert.equal(validateBuyerAccessRequest({...good,website:bad}).ok,false);
  assert.equal(validateBuyerAccessRequest({...good,instagram:'bad handle'}).ok,false);
});
