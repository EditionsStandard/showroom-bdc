(()=>{
'use strict';
const role=window.__PREVIEW_ROLE__;
const store={};try{localStorage.getItem('es-theme');}catch(e){try{Object.defineProperty(window,'localStorage',{value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>delete store[k]}});}catch(_){}}
try{localStorage.setItem('es-theme','dark');if(role==='buyer')localStorage.setItem('portal_lang','en');}catch(_){}
const art=(title,i)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><rect width="600" height="800" fill="'+['#b8d3e7','#a8b7b2','#c0ab9d','#9c9b9b'][i%4]+'"/><path d="M80 640L280 120 520 580Z" fill="#33251f" opacity=".19"/><text x="30" y="730" font-family="monospace" font-size="24" fill="#33251f">'+title+'</text><text x="30" y="766" font-family="monospace" font-size="14" fill="#33251f">SYNTHETIC PREVIEW</text></svg>');
const brands=['Studio A','Studio B','Studio C','Studio D'].map((name,i)=>({id:'demo-b'+i,name,season:'FW27',about_text:'Synthetic collection for interface review only.',cover_image:art(name,i),thumbnail:art(name,i),subscription_status:'active',min_per_reference:1,moq_amount:1000,moq_strict:false,cgv_text:'Synthetic terms — no commercial commitment.',payment_terms:'Demo only',delivery_terms:'Demo only',default_currency:'EUR'}));
const products=brands.flatMap((b,i)=>['Jacket','Trousers','Shirt','Knit'].map((description,j)=>({id:'demo-p'+i+j,brand_id:b.id,reference:'DEMO-'+i+'0'+(j+1),description,color:'Brown',sizes:'S,M,L,XL',price:100+j*25,price_retail:(100+j*25)*2.6,active:1,composition:'Synthetic product description',collection_name:'FW27',image_url:art(description,i+j),images:JSON.stringify([art(description,i+j)]),variants:JSON.stringify([{color:'Brown',images:[art(description,i+j)]},{color:'Blue',images:[art(description,i+j+1)]}])})));
const buyer={id:'demo-buyer',name:'Demo Buyer',email:'buyer@example.test',company:'Sample Shop',country:'FR'};
let cart={},revision=0;const cartId='11111111-1111-4111-8111-111111111111',favs=new Set(),shortlist=new Set();
const snapshot=()=>({cart_id:cartId,revision,cart,cycles:[...new Set(Object.values(cart).map(l=>l.brand_id))].map((brand_id,i)=>({brand_id,cycle_id:'22222222-2222-4222-8222-'+String(i+1).padStart(12,'0'),revision:1,state:'open'}))});
const reply=(obj,status=200)=>Promise.resolve(new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json'}}));
window.fetch=async (input,opts={})=>{
 let u;try{u=new URL(typeof input==='string'?input:input.url,'https://offline.invalid');}catch(_){return reply({error:'Preview only'},403);}
 if(u.origin!=='https://offline.invalid'||!u.pathname.startsWith('/api/'))return reply({error:'Offline preview — network blocked'},403);
 const p=u.pathname,m=(opts.method||'GET').toUpperCase();let body={};try{body=JSON.parse(opts.body||'{}');}catch(_){}
 if(p==='/api/portal/cart-state'){if(m==='PUT'){cart=body.cart||{};revision++;}return reply(snapshot());}
 if(p==='/api/portal/cart')return reply(cart);
 if(p==='/api/portal/favorites'||p==='/api/portal/shortlist')return reply([...(p.endsWith('favorites')?favs:shortlist)]);
 if(m==='POST'&&/^\/api\/portal\/(favorites|shortlist)\/demo-p/.test(p)){const a=p.split('/'),s=a[3]==='favorites'?favs:shortlist,k=a[4];s.has(k)?s.delete(k):s.add(k);return reply({ok:true});}
 if(p==='/api/portal/favorites/products')return reply(products.filter(x=>(body.product_ids||body.ids||[...favs,...shortlist]).includes(x.id)));
 if(p==='/api/portal/translate')return reply({translations:body.texts||[]});
 if(p==='/api/portal/ping'||p==='/api/staff/ping'||p.includes('/stats/view/'))return reply({ok:true});
 if(m!=='GET')return reply({error:'Offline preview: action disabled / Action désactivée'},403);
 if(p==='/api/portal/me')return reply(buyer);
 if(p==='/api/agent/me')return reply({name:'Demo Agent',email:'agent@example.test',brands});
 if(p==='/api/me')return reply({role:'owner',email:'admin@example.test',name:'Demo Admin'});
 if(p==='/api/staff/mfa/status'||p==='/api/portal/mfa/status')return reply({enabled:true});
 if(p==='/api/brands'||p==='/api/portal/brands')return reply(brands);
 const b=p.match(/^\/api\/portal\/brands\/([^/]+)\/products$/);if(b)return reply({brand:brands.find(x=>x.id===b[1]),products:products.filter(x=>x.brand_id===b[1])});
 if(p==='/api/portal/currencies')return reply([{code:'EUR',symbol:'€',rate:1},{code:'USD',symbol:'$',rate:1.1}]);
 if(p==='/api/portal/email-preferences')return reply({status:'denied'});
 if(p==='/api/portal/company')return reply({company:{name:'Sample Shop'},locations:[],members:[]});
 if(p.endsWith('/unread'))return reply({unread:0});
 if(p==='/api/stats')return reply({brands_count:4,orders_count:0,buyers_count:1,revenue_total:0,pending_validation_total:0,validated_orders_total:0,selections_proposed:0,selections_accepted:0,selection_acceptance_rate:0});
 if(p==='/api/settings')return reply({});
 return reply([]);
};
const originalPush=history.pushState.bind(history),originalReplace=history.replaceState.bind(history);
history.pushState=(s,t)=>{try{return originalPush(s,t,location.href);}catch(_){}};
history.replaceState=(s,t)=>{try{return originalReplace(s,t,location.href);}catch(_){}};
window.open=()=>null;
document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(!a)return;const h=a.getAttribute('href');if(h&&!h.startsWith('#')){e.preventDefault();e.stopImmediatePropagation();}},true);
document.addEventListener('submit',e=>e.preventDefault(),true);
try{if(navigator.serviceWorker)navigator.serviceWorker.register=()=>Promise.reject(new Error('Offline preview'));}catch(_){}
})();