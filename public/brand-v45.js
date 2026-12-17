'use strict';
/* Brand accounts read only their assigned brand using existing authenticated
   endpoints. No global CRM, agency commissions, fake metrics or write calls. */
(function(){
 let revision=0;
 const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=String(value);return n};
 const active=new Set(['confirmed','validated','in_production','shipped']);
 const validated=new Set(['validated','in_production','shipped']);
 function amount(v){if(v===null||v===undefined||String(v).trim()===''||!Number.isFinite(Number(v)))return null;return Number(v)}
 function checkRows(value,brand){if(!Array.isArray(value)||value.some(r=>!r||typeof r!=='object'||r.brand_id!==brand))throw Error('scope_or_payload');return value}
 async function get(url){const response=await fetch(url,{cache:'no-store'});if(!response.ok)throw Error('unavailable');return response.json()}
 function https(value){try{const u=new URL(String(value));return ['https:','http:'].includes(u.protocol)?u.href:null}catch{return null}}
 function link(text,href){const a=el('a','btn btn-secondary',text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a}
 function btn(text,fn,primary=false){const b=el('button','btn '+(primary?'btn-primary':'btn-secondary'),text);b.type='button';b.addEventListener('click',fn);return b}
 function card(title){const c=el('section','card');c.append(el('h3','',title));return c}
 function row(title,desc,value){const r=el('div','brand-v45-row'),left=el('div');left.append(el('strong','',title||'—'),el('small','',desc||'—'));r.append(left,el('div','brand-v45-row-value',value||'—'));return r}
 async function load(brand,lang){
  const token=++revision,en=lang==='en',tr=(fr,english)=>en?english:fr,locale=en?'en-GB':'fr-FR';
  const dash=document.getElementById('dashboard');let root=document.getElementById('brand-v45-dashboard');
  if(!root){root=el('div');root.id='brand-v45-dashboard';dash.append(root)}
  const reload=()=>load(brand,lang);
  const error=(message)=>{const p=el('div','brand-v45-error');p.append(el('p','',message),btn(tr('Réessayer','Retry'),reload));return p};
  root.replaceChildren(el('p','brand-v45-note',tr('Chargement de votre collection…','Loading your collection…')));
  if(typeof brand!=='string'||!brand){root.replaceChildren(error(tr('Aucune marque associée à ce compte.','No brand assigned to this account.')));return}
  const bid=encodeURIComponent(brand);
  const results=await Promise.allSettled([
    get('/api/brands').then(rows=>{if(!Array.isArray(rows)||rows.length!==1||rows[0]?.id!==brand)throw Error('scope');return rows[0]}),
    get('/api/brands/'+bid+'/products').then(rows=>checkRows(rows,brand)),
    get('/api/orders?limit=500').then(data=>{const rows=checkRows(data?.rows,brand);const total=amount(data?.total);if(total===null||!Number.isInteger(total)||total<rows.length)throw Error('invalid');return {rows,total}}),
    get('/api/brands/'+bid+'/appointments').then(rows=>checkRows(rows,brand))
  ]);
  if(token!==revision||currentUserRole!=='designer'||currentUserBrandId!==brand)return;
  const [b,p,o,a]=results,good=r=>r.status==='fulfilled';
  if(!good(b)){root.replaceChildren(error(tr('Impossible de vérifier la marque associée.','Unable to verify your assigned brand.')));return}
  const info=b.value,products=good(p)?p.value:null,orders=good(o)?o.value.rows:null;
  const money=n=>n===null?'—':new Intl.NumberFormat(locale,{style:'currency',currency:'EUR'}).format(n);
  const sum=rows=>rows.some(r=>amount(r.total)===null)?null:rows.reduce((s,r)=>s+amount(r.total),0);
  const header=el('header','brand-v45-hero'),heading=el('div');
  heading.append(el('p','brand-v45-kicker','COLLECTION WORKSPACE'),el('h1','',info.name||tr('Votre marque','Your brand')),el('p','brand-v45-note',tr('Collection, commandes et rendez-vous de votre marque.','Your brand’s collection, orders and appointments.')));
  header.append(heading,btn(tr('Actualiser','Refresh'),reload));root.replaceChildren(header);
  const metrics=el('div','brand-v45-metrics');metrics.id='brand-v45-metrics';
  function metric(key,label,value){const c=el('div','brand-v45-metric');c.dataset.metric=key;c.append(el('span','',label),el('strong','',value===null?'—':value));metrics.append(c)}
  const live=orders?.filter(r=>active.has(r.status)),done=orders?.filter(r=>validated.has(r.status)),pending=orders?.filter(r=>r.status==='confirmed');
  const complete=good(o)&&o.value.total===orders.length;
  metric('products',tr('Références actives','Active references'),products?products.filter(r=>Number(r.active)!==0).length:null);
  metric('orders',tr('Commandes actives','Active orders'),complete?live.length:null);
  metric('volume',tr('Montant des commandes actives HT','Active order value excl. VAT'),complete?money(sum(live)):null);
  metric('validated',tr('Validées / en production / expédiées HT','Validated / in production / shipped excl. VAT'),complete?money(sum(done)):null);
  metric('pending',tr('À valider HT','Pending validation excl. VAT'),complete?money(sum(pending)):null);
  const countries=complete?new Set(done.map(r=>String(r.client_country||'').trim().toUpperCase()).filter(x=>/^[A-Z]{2}$/.test(x))):null;
  metric('markets',tr('Pays ISO des commandes validées*','ISO countries of validated orders*'),countries?countries.size:null);
  root.append(metrics,el('p','brand-v45-note',tr('Montants de commandes enregistrées, hors brouillons, annulations et archives. Ni factures ni encaissements. *Pays renseignés au format à deux lettres uniquement.','Recorded order values, excluding drafts, cancelled and archived orders. Not invoices or cash receipts. *Only countries recorded as two-letter codes.')));
  if(!good(p))root.append(error(tr('Catalogue indisponible.','Catalogue unavailable.')));
  if(!good(o))root.append(error(tr('Commandes indisponibles.','Orders unavailable.')));
  else if(!complete)root.append(el('p','brand-v45-error',tr('Historique incomplet : '+orders.length+' commandes chargées sur '+o.value.total+'. Indicateurs globaux non calculés.','Incomplete history: '+orders.length+' orders loaded out of '+o.value.total+'. Full-history metrics not calculated.')));
  const grid=el('div','brand-v45-grid'),collection=card(tr('Votre collection','Your collection'));
  const cover=https(info.cover_image||info.thumbnail);
  if(cover){const img=el('img','brand-v45-cover');img.alt='';img.src=cover;img.loading='lazy';img.addEventListener('error',()=>img.remove());collection.append(img)}
  const names=products?[...new Set(products.map(r=>String(r.collection_name||'').trim()).filter(Boolean))]:[];
  collection.append(el('p','brand-v45-note',products?(names.length?names.join(' · '):tr('Saison non renseignée','Season not specified')):tr('Catalogue indisponible','Catalogue unavailable')));
  const actions=el('div','brand-v45-actions');actions.append(btn(tr('Gérer la collection','Manage collection'),()=>loadProducts(brand,info.name),true));
  const lookbook=https(info.lookbook_url);if(lookbook)actions.append(link('Lookbook',lookbook));if(products?.length)actions.append(link('Line sheet PDF','/api/brands/'+bid+'/linesheet-pdf'));
  collection.append(actions);
  const distribution=card(tr('Distribution & agence','Distribution & agency'));distribution.append(el('p','brand-v45-note',tr('La diffusion commerciale est gérée par Éditions Standard. Demandez un lien de partage à l’agence.','Commercial distribution is managed by Éditions Standard. Request a share link from the agency.')),btn(tr('Demander un lien','Request a share link'),()=>requestShareLink()));
  grid.append(collection,distribution);root.append(grid);
  const ordersCard=card(tr('Dernières commandes actives','Recent active orders'));ordersCard.classList.add('brand-v45-section');root.append(ordersCard);
  if(!orders)ordersCard.append(error(tr('Chargement impossible.','Unable to load orders.')));
  else if(!live.length)ordersCard.append(el('p','brand-v45-note',tr('Aucune commande active chargée.','No active orders loaded.')));
  else for(const r of live.slice(0,10)){const x=row(r.order_number||tr('Commande','Order'),r.client_company||r.client_name,money(amount(r.total)));x.append(link('PDF','/api/orders/'+encodeURIComponent(r.id)+'/pdf'));ordersCard.append(x)}
  ordersCard.append(btn(tr('Toutes les commandes','All orders'),()=>showSection('orders')));
  const agenda=card(tr('Prochains rendez-vous','Upcoming appointments'));agenda.classList.add('brand-v45-section');root.append(agenda);
  if(!good(a))agenda.append(error(tr('Rendez-vous indisponibles.','Appointments unavailable.')));
  else {
    const paris=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replace(' ','T');
    const upcoming=a.value.map(r=>({...r,local:String(r.slot_date||'').slice(0,10)+'T'+String(r.slot_time||'').slice(0,5)})).filter(r=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(r.local)&&r.local>=paris).sort((x,y)=>x.local.localeCompare(y.local)).slice(0,5);
    if(!upcoming.length)agenda.append(el('p','brand-v45-note',tr('Aucun rendez-vous à venir enregistré.','No upcoming appointment recorded.')));
    for(const r of upcoming)agenda.append(row(r.client_name,tr('Heure de Paris','Paris time'),r.local.replace('T',' · ')));
  }
  agenda.append(btn(tr('Ouvrir mon agenda','Open my calendar'),()=>showSection('agenda')));
 }
 window.BrandV45={load};
})();
