'use strict';
// Browser profiles for isolated buyer tests; WebKit is not a real iOS device.
const {chromium,webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const apple=process.env.BUYER_BROWSER==='webkit';
const browserType=apple?webkit:chromium;
const profiles=apple?[
  {width:360,name:'iphone-13',options:{...devices['iPhone 13']}},
  {width:1440,name:'ipad-mini',options:{...devices['iPad Mini']}},
  {width:1440,name:'desktop-webkit',options:{viewport:{width:1440,height:1000}}}
]:[{width:360,name:'360',options:{viewport:{width:360,height:1000}}},{width:1440,name:'1440',options:{viewport:{width:1440,height:1000}}}];
function contextOptions(profile){const {defaultBrowserType,...options}=profile.options;return {...options,serviceWorkers:'block'};}
module.exports={browserType,profiles,contextOptions};
