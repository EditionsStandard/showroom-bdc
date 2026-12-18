'use strict';
/* Only existing server-side brand/territory-scoped endpoints. No new grants,
   no client-side filtering as a substitute for authorization, no writes. */
(function(){
 const $=id=>document.getElementById(id);
 const views={overview:'Vue d’ensemble',orders:'Commandes',buyers:'Acheteurs',selections:'Propositions',appointments:'Rendez-vous'};
 const endpoints={orders:'/api/orders?limit=50',buyers:'/api/buyers',selections:'/api/agent-selections',appointments:'/api/admin/appointments'};
 let generation=0,active=false,current='overview';
 const node=(tag,cls,value)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=String(value);return el};
 const money=v=>v!==null&&v!==''&&Number.isFinite(Number(v))?new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(Number(v)):'—';
 const num=v=>v!==null&&v!==''&&Number.isFinite(Number(v))?new Intl.NumberFormat('fr-FR').format(Number(v)):'—';
 const statuses={draft:'Brouillon',confirmed:'Reçue',validated:'Validée par le showroom',in_production:'En production',shipped:'Expédiée',cancelled:'Annulée',archived:'Archivée',sent:'Proposition enregistrée'};
 function panel(title){const el=node('section','agent-panel');el.append(node('h3','',title));return el}
 function row(a,b,c){const el=node('div','agent-list-row'),left=node('div');left.append(node('strong','',a||'—'),node('small','',b||'—'));el.append(left,node('div','agent-row-value',c||'—'));return el}
 function error(el,label){el.replaceChildren(node('h3','',label),node('p','','Données indisponibles. Aucun montant ni résultat ne peut être confirmé.'));const retry=node('button','agent-retry','Réessayer');retry.type='button';retry.addEventListener('click',()=>render(current));el.append(retry)}
 async function get(url){const r=await fetch(url,{cache:'no-store'});if(r.status===401||r.status===403){const e=new Error('access');e.access=true;throw e;}if(!r.ok)throw Error('http');return r.json()}
 function clear(){generation++;active=false;$('agent-workspace').replaceChildren();$('agent-workspace').hidden=true;$('agent-nav').hidden=true;$('agent-refresh').hidden=true;$('agent-brands-section').hidden=false;}
 function deny(){clear();$('brands-list').textContent='';$('agent-name').textContent='';$('screen-brands').style.display='none';document.body.classList.remove('agent-connected');$('screen-login').style.display='block';$('login-btn').disabled=false;$('login-btn').textContent='Connexion';$('login-pw').value='';$('login-err').textContent='Accès indisponible ou session expirée. Reconnectez-vous.';$('login-err').style.display='block';window.stopStaffPing?.();}
 async function render(view){
  if(!active||!views[view])return;
  current=view;const request=++generation,root=$('agent-workspace');root.hidden=false;$('agent-page-title').textContent=views[view];$('agent-brands-section').hidden=view!=='overview';
  document.querySelectorAll('[data-agent-view]').forEach(b=>{if(b.dataset.agentView===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  root.replaceChildren(node('p','agent-note','Chargement…'));
  const valid=()=>request===generation&&active;
  if(view==='overview'){
    const results=await Promise.allSettled([get('/api/stats'),get('/api/admin/dashboard/priorities')]);
    if(!valid())return;
    if(results.some(r=>r.status==='rejected'&&r.reason?.access)){deny();return}
    root.replaceChildren();
    const [stats,priority]=results;
    if(stats.status==='fulfilled'&&stats.value&&typeof stats.value==='object'&&'orders_count'in stats.value){
      const grid=node('div','agent-metrics');
      for(const [label,value] of [['Commandes actives',num(stats.value.orders_count)],['Montant des commandes actives',money(stats.value.revenue_total)],['Commandes validées et suivantes',money(stats.value.validated_orders_total)],['En attente de validation',money(stats.value.pending_validation_total)],['Acheteurs liés aux commandes',num(stats.value.buyers_count)],['Marques assignées',num(stats.value.brands_count)]]){const card=node('div','agent-metric');card.append(node('span','',label),node('strong','',value));grid.append(card)}
      root.append(grid,node('p','agent-note','Tous historiques dans vos affectations. Montants de commandes, ni factures ni encaissements.'));
    }else{const p=panel('Indicateurs');error(p,'Indicateurs indisponibles');root.append(p)}
    const p=panel('Priorités commerciales');root.append(p);
    if(priority.status==='fulfilled'&&priority.value&&Array.isArray(priority.value.todayAppointments)&&Array.isArray(priority.value.expiringSelections)&&Array.isArray(priority.value.unsignedOrders)&&Array.isArray(priority.value.pendingReminders)){
      for(const [label,key,view] of [['Rendez-vous aujourd’hui','todayAppointments','appointments'],['Propositions expirant sous 48 h','expiringSelections','selections'],['Commandes sans signature agent','unsignedOrders','orders'],['Relances en attente','pendingReminders','selections']]){const item=row(label,'Éléments accessibles',String(priority.value[key].length));const b=node('button','agent-refresh','Voir');b.type='button';b.addEventListener('click',()=>render(view));item.append(b);p.append(item)}
    }else error(p,'Priorités indisponibles');
    return;
  }
  try{
    const result=await get(endpoints[view]);if(!valid())return;
    const records=view==='orders'?result?.rows:result;
    if(!Array.isArray(records))throw Error('invalid');
    const p=panel(views[view]);root.replaceChildren(p);
    const total=view==='orders'&&Number.isFinite(Number(result.total))?Number(result.total):records.length;
    p.append(node('p','',records.length+' élément(s) affiché(s)'+(total>records.length?' sur '+total:'')));
    if(!records.length){p.append(node('p','','Aucun élément accessible.'));return;}
    for(const r of records.slice(0,100)){
      if(!r||typeof r!=='object')continue;
      if(view==='orders')p.append(row(r.order_number||'Commande', [r.brand_name,r.client_company||r.client_name,statuses[r.status]||r.status].filter(Boolean).join(' · '),money(r.total)));
      if(view==='buyers')p.append(row(r.company||r.name,[r.name,r.email].filter(Boolean).join(' · '),r.country||'—'));
      if(view==='selections')p.append(row(r.selection_number||'Proposition',[r.brand_name,r.client_company||r.client_name,statuses[r.status]||r.status].filter(Boolean).join(' · '),r.used?'Acceptée':'—'));
      if(view==='appointments')p.append(row(r.brand_name,[r.client_company||r.client_name,r.slot_date].filter(Boolean).join(' · '),r.slot_time||'—'));
    }
    if(records.length>100)p.append(node('p','','Affichage limité aux 100 premiers éléments.'));
  }catch(e){if(!valid())return;if(e.access){deny();return}const p=panel(views[view]);error(p,'Chargement impossible');root.replaceChildren(p);}
 }
 function start(data){clear();active=data.role==='agent';$('agent-page-title').textContent=active?views.overview:'Marques assignées';$('agent-scope-note').textContent=active?'Données limitées à vos marques et territoires autorisés.':'Accédez aux marques qui vous sont assignées.';if(active){$('agent-nav').hidden=false;$('agent-refresh').hidden=false;render('overview')}}
 document.querySelectorAll('[data-agent-view]').forEach(b=>b.addEventListener('click',()=>render(b.dataset.agentView)));
 $('agent-refresh').addEventListener('click',()=>render(current));
 window.AgentV45={start,clear};
})();
