'use strict';
const {browserType,profiles,contextOptions}=require('./buyer-browser-profiles.cjs');
const {startServer,withDb,id}=require('../test/helpers');
const {randomUUID,createHmac}=require('node:crypto');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{let server,browser;try{
 server=await startServer({dbNameSuffix:'brand_v45_'+Date.now(),port:3238});
 const brand=id('brand'),other=id('brand'),staff=id('designer'),product=id('product'),otherProduct=id('product'),sid=randomUUID(),now=Date.now(),orders={};
 await withDb(server.dbUrl,async db=>{
  await db.query('CREATE TABLE IF NOT EXISTS user_sessions(sid varchar PRIMARY KEY,sess json NOT NULL,expire timestamp NOT NULL)');
  for(const [b,name] of [[brand,'Synthetic assigned brand'],[other,'Synthetic other brand']])await db.query('INSERT INTO brands(id,name,subscription_status) VALUES($1,$2,\'active\')',[b,name]);
  await db.query("INSERT INTO admin_users(id,email,password_hash,role,brand_id,name,mfa_enabled) VALUES($1,'designer@example.test','not-a-password','designer',$2,'Synthetic designer',true)",[staff,brand]);
  await db.query("INSERT INTO user_sessions(sid,sess,expire) VALUES($1,$2,NOW()+INTERVAL '1 day')",[sid,JSON.stringify({cookie:{originalMaxAge:86400000,expires:new Date(now+86400000).toISOString(),httpOnly:true,path:'/'},staffUser:{id:staff,role:'designer',brand_id:brand,email:'designer@example.test',mfaEnrolled:true},authAt:now,lastActive:now})]);
  for(const [p,b] of [[product,brand],[otherProduct,other]])await db.query("INSERT INTO products(id,brand_id,reference,price,active,collection_name) VALUES($1,$2,'SYN-PRODUCT',100,1,'FW27')",[p,b]);
  for(const [status,total,b,p] of [['confirmed',100,brand,product],['validated',200,brand,product],['cancelled',9999,brand,product],['draft',9999,brand,product],['archived',9999,brand,product],['validated',99999,other,otherProduct]]){
   const order=id('order');if(b===brand)orders[status]=order;else orders.other=order;
   await db.query("INSERT INTO orders(id,brand_id,client_name,client_email,client_country,order_number,status,admin_notes) VALUES($1,$2,'Synthetic buyer','buyer@example.test','FR',$3,$4,'PRIVATE-AGENCY-NOTE')",[order,b,'SYN-'+status,status]);
   await db.query('INSERT INTO order_lines(id,order_id,product_id,quantity,unit_price) VALUES($1,$2,$3,1,$4)',[id('line'),order,p,total]);
  }
 });
 const signed=encodeURIComponent('s:'+sid+'.'+createHmac('sha256','test-secret-not-for-production').update(sid).digest('base64').replace(/=+$/,''));
 const api=async p=>{const r=await fetch(server.baseUrl+p,{headers:{Cookie:'sid='+signed},redirect:'manual'});return {status:r.status,body:await r.json()}};
 const own=await api('/api/orders');assert.equal(own.status,200);assert.equal(own.body.rows.length,5);assert.ok(own.body.rows.every(r=>r.brand_id===brand&&!('admin_notes'in r)));
 const detail=await api('/api/orders/'+orders.confirmed);assert.equal(detail.status,200);assert.ok(!('admin_notes'in detail.body.order));
 for(const p of ['/api/brands/'+other+'/products','/api/brands/'+other+'/appointments','/api/orders/'+orders.other,'/api/staff','/api/buyers','/api/wholesale-commissions'])assert.equal((await api(p)).status,403,p);
 browser=await browserType.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
 for(const profile of profiles){
  const ctx=await browser.newContext(contextOptions(profile));await ctx.addCookies([{name:'sid',value:signed,url:server.baseUrl}]);await ctx.addInitScript(()=>{localStorage.setItem('portal_lang','en');localStorage.setItem('es-theme','light')});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));let fail=false,partial=false;const calls=[];
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==server.baseUrl)return route.abort();if(u.pathname.startsWith('/api/'))calls.push(u.pathname);
   if(u.pathname==='/api/orders'&&fail)return route.fulfill({status:503,contentType:'application/json',body:'{}'});
   if(u.pathname==='/api/orders'&&partial){const r=await route.fetch(),data=await r.json();return route.fulfill({contentType:'application/json',body:JSON.stringify({...data,total:data.total+1})})}
   return route.continue();
  });
  await page.goto(server.baseUrl+'/admin');await page.locator('#brand-v45-metrics').waitFor();
  assert.equal(await page.locator('#brand-v45-dashboard h1').innerText(),'Synthetic assigned brand');
  assert.equal(await page.locator('[data-metric=orders] strong').innerText(),'2');assert.match(await page.locator('[data-metric=volume] strong').innerText(),/300/);
  assert.match(await page.locator('[data-metric=validated] strong').innerText(),/200/);assert.match(await page.locator('[data-metric=pending] strong').innerText(),/100/);
  assert.doesNotMatch(await page.locator('#brand-v45-dashboard').innerText(),/9999|other brand|PRIVATE-AGENCY-NOTE/);
  assert.equal(await page.locator('#nav-buyers').isVisible(),false);assert.equal(await page.locator('#nav-commissions').isVisible(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.ok(!calls.some(p=>['/api/stats','/api/buyers','/api/staff','/api/access-requests','/api/admin/pending-reminders'].includes(p)));
  if(process.env.SCREENSHOT_DIR){fs.mkdirSync(process.env.SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'brand-v45-'+profile.name+'.png')});}
  fail=true;await page.evaluate(()=>loadDesignerDashboard());assert.equal(await page.locator('[data-metric=volume] strong').innerText(),'—');
  fail=false;partial=true;await page.evaluate(()=>loadDesignerDashboard());assert.equal(await page.locator('[data-metric=volume] strong').innerText(),'—');assert.match(await page.locator('#brand-v45-dashboard').innerText(),/Incomplete history/);
  partial=false;await page.evaluate(()=>loadDesignerDashboard());assert.match(await page.locator('[data-metric=volume] strong').innerText(),/300/);
  await page.evaluate(()=>showSection('buyers'));assert.equal(await page.locator('#dashboard').isVisible(),true);assert.deepEqual(errors,[]);
  await ctx.close();console.log('PASS Brand V4.5 authorized scope, confidential notes, order metrics and partial failure '+profile.name);
 }
}finally{await browser?.close();server?.stop()}})().catch(e=>{console.error(e);process.exitCode=1});
