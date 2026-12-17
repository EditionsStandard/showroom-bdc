'use strict';
const {browserType,profiles,contextOptions}=require('./buyer-browser-profiles.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{const browser=await browserType.launch({headless:true});try{
for(const profile of profiles){const context=await browser.newContext(contextOptions(profile));const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));let fail=false,statsReads=0,loggedOut=false;
await page.route('**/*',async route=>{const u=new URL(route.request().url()),p=u.pathname;const send=(d,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(d)});if(u.origin!=='http://agent.test')return route.abort();
if(p==='/agent')return route.fulfill({contentType:'text/html',body:fs.readFileSync('public/agent.html','utf8')});
if(['/agent-v45.css','/es-brand-theme.css','/fonts/brand.css'].includes(p))return route.fulfill({contentType:'text/css',body:fs.readFileSync('public'+p,'utf8')});
if(p==='/buyer-v45-wordmark.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync('public'+p)});
if(p==='/api/agent/me')return send({role:'agent',name:'Synthetic Agent',brands:[{id:'brand-a',name:'Synthetic Brand'}]});
if(p==='/api/stats'){statsReads++;return fail?send({error:'unavailable'},503):send({orders_count:7,buyers_count:3,validated_orders_total:'1250.00',pending_validation_total:'250.00'});}
if(p==='/api/admin/dashboard/priorities')return send({todayAppointments:[{}],expiringSelections:[],unsignedOrders:[{},{}],pendingReminders:[]});
if(p==='/api/agent/logout'){loggedOut=true;return send({ok:true});}
if(p==='/api/staff/ping')return send({ok:true});
return route.fulfill({status:404,body:''});});
await page.goto('http://agent.test/agent');await page.locator('#agent-kpis .agent-kpi').first().waitFor();await page.locator('#agent-priorities .agent-priority').first().waitFor();
assert.equal(await page.locator('#agent-kpis .agent-kpi').count(),4);assert.match(await page.locator('#agent-kpis').innerText(),/1\s?250/);assert.equal(await page.locator('.brand-row').getAttribute('href'),'/commande/brand-a');
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
if(process.env.SCREENSHOT_DIR){fs.mkdirSync(process.env.SCREENSHOT_DIR,{recursive:true});for(const mode of ['light','dark']){await page.evaluate(m=>document.documentElement.setAttribute('data-theme',m),mode);await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'agent-v45-'+profile.name+'-'+mode+'.png'),animations:'disabled'});}}
fail=true;await page.locator('#agent-overview button').click();await page.waitForFunction(()=>document.querySelector('#agent-kpis').textContent.includes('indisponibles'));assert.equal(await page.locator('#agent-priorities .agent-priority').count(),4);
fail=false;await page.locator('#agent-overview button').click();await page.locator('#agent-kpis .agent-kpi').first().waitFor();assert.equal(statsReads,3);
await page.locator('.logout-link').click();await page.locator('#screen-login').waitFor({state:'visible'});assert.equal(loggedOut,true);assert.equal(await page.locator('#agent-kpis').textContent(),'');assert.equal(await page.locator('#brands-list').textContent(),'');assert.deepEqual(errors,[]);
console.log('PASS Agent workspace scoped read-only dashboard, independent retry, responsive display and logout: '+profile.name);await context.close();}
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
