'use strict';
const {browserType,profiles,contextOptions}=require('./buyer-browser-profiles.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{const browser=await browserType.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});try{
 for(const profile of profiles){
  const ctx=await browser.newContext(contextOptions(profile)),page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));let fail=false,revoked=false,requests=[];
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url()),p=u.pathname;if(u.hostname!=='showroom.test')return route.abort();
   const send=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(p==='/agent')return route.fulfill({contentType:'text/html',body:fs.readFileSync('public/agent.html','utf8')});
   if(['/agent-v45.css','/es-brand-theme.css','/fonts/brand.css'].includes(p))return route.fulfill({contentType:'text/css',body:fs.readFileSync('public'+p,'utf8')});
   if(p==='/agent-v45.js')return route.fulfill({contentType:'application/javascript',body:fs.readFileSync('public'+p,'utf8')});
   if(p==='/buyer-v45-wordmark.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync('public'+p)});
   if(p.startsWith('/api/'))requests.push(p);
   if(p==='/api/agent/me')return send({role:'agent',name:'Synthetic agent',brands:[{id:'brand-allowed',name:'Synthetic authorized brand'}],grants:[{brand_id:'brand-allowed',country_code:'FR'}]});
   if(p==='/api/staff/ping'||p==='/api/agent/logout')return send({ok:true});
   if(p==='/api/stats')return fail?send({},503):send({orders_count:2,revenue_total:1200,validated_orders_total:500,pending_validation_total:700,buyers_count:1,brands_count:1});
   if(p==='/api/admin/dashboard/priorities')return send({todayAppointments:[],expiringSelections:[],unsignedOrders:[],pendingReminders:[]});
   if(p==='/api/orders')return send({rows:[{order_number:'SYN-001',brand_name:'Synthetic authorized brand',total:1200,status:'confirmed'}],total:1});
   if(p==='/api/buyers')return revoked?send({},403):send([{name:'Synthetic buyer',company:'Synthetic store',country:'FR'}]);
   if(p==='/api/agent-selections'||p==='/api/admin/appointments')return send([]);
   return route.fulfill({status:404,body:''});
  });
  await page.goto('http://showroom.test/agent');await page.locator('.agent-metric').first().waitFor();
  assert.equal(await page.locator('.agent-metric').count(),6);
  assert.equal(await page.locator('.brand-row').getAttribute('href'),'/commande/brand-allowed');
  assert.match(await page.locator('#agent-workspace').innerText(),/ni factures ni encaissements/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(process.env.SCREENSHOT_DIR){fs.mkdirSync(process.env.SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'agent-v45-'+profile.name+'.png')});}
  fail=true;await page.locator('#agent-refresh').click();await page.getByText('Indicateurs indisponibles',{exact:true}).waitFor();assert.equal(await page.locator('.agent-metric').count(),0);
  fail=false;await page.locator('.agent-retry').first().click();await page.locator('.agent-metric').first().waitFor();
  for(const [view,label] of [['orders','SYN-001'],['buyers','Synthetic store'],['selections','Aucun élément accessible.'],['appointments','Aucun élément accessible.']]){await page.locator('[data-agent-view='+view+']').click();await page.getByText(label,{exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
  revoked=true;await page.locator('[data-agent-view=buyers]').click();await page.locator('#screen-login').waitFor({state:'visible'});assert.equal(await page.locator('#agent-workspace').innerText(),'');assert.equal(await page.locator('#brands-list').innerText(),'');
  assert.deepEqual(errors,[]);assert.ok(requests.every(p=>['/api/agent/me','/api/staff/ping','/api/stats','/api/admin/dashboard/priorities','/api/orders','/api/buyers','/api/agent-selections','/api/admin/appointments'].includes(p)));
  await ctx.close();console.log('PASS Agent V4.5 scoped workspace '+profile.name);
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
