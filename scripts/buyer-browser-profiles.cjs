'use strict';
// Browser profiles for isolated buyer tests; WebKit is not a real iOS device.
const {chromium,webkit,firefox,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.env.BUYER_BROWSER||'chromium';
const browserType={chromium,webkit,firefox}[engine];
if(!browserType)throw Error('Unsupported buyer browser: '+engine);
const desktop=(name,width,height)=>({name,width,recoverCommitted:true,options:{viewport:{width,height}}});
const mobile=(name,device)=>({name,width:device.viewport.width,recoverCommitted:false,options:{...device}});
const profiles=process.env.BUYER_PROFILE_SET==='desktop'?[
  desktop('laptop-1280',1280,720),
  desktop('laptop-1366',1366,768),
  desktop('desktop-1920',1920,1080),
  desktop('desktop-2560',2560,1440)
]:engine==='webkit'?[
  mobile('iphone-13',devices['iPhone 13']),
  {...mobile('ipad-mini',devices['iPad Mini']),recoverCommitted:true},
  desktop('desktop-webkit',1440,1000)
]:[
  {width:360,name:'360',recoverCommitted:false,options:{viewport:{width:360,height:1000}}},
  desktop('1440',1440,1000)
];
function contextOptions(profile){const {defaultBrowserType,...options}=profile.options;return {...options,serviceWorkers:'block'};}
module.exports={browserType,profiles,contextOptions};
