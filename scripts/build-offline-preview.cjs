'use strict';
// A self-contained, no-network visual preview of the real B2B pages.
// No production server, credentials, database or external provider is used.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../public'),out=path.resolve(__dirname,'../preview-export');
fs.mkdirSync(out,{recursive:true});
const mime={'.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff'};
const asset=p=>{const f=path.resolve(root,p.replace(/^\//,''));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!mime[path.extname(f)])return '';return 'data:'+mime[path.extname(f)]+';base64,'+fs.readFileSync(f).toString('base64');};
const get=p=>fs.readFileSync(path.join(root,p.replace(/^\//,'').split('?')[0]),'utf8');
const readCss=p=>get(p).replace(/url\((['"]?)(\/fonts\/[^)'"]+)\1\)/g,(m,q,u)=>'url("'+asset(u)+'")');
const safeScript=s=>s.replace(/<\/script/gi,'<\\/script');
const fixtures=fs.readFileSync(path.join(__dirname,'offline-preview-fixtures.js'),'utf8');
function make(role,file){
 let html=get(file);
 // Replace external assets with local inline content. No remote script is included.
 html=html.replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi,(m,src)=>src.startsWith('/')?'<script>'+safeScript(get(src))+'</script>':'');
 html=html.replace(/<link\b[^>]*>/gi,m=>{const href=m.match(/\bhref=["']([^"']+)["']/i)?.[1];return href&&href.startsWith('/')&&/\.css(?:\?|$)/.test(href)?'<style>'+readCss(href)+'</style>':'';});
 html=html.replace(/<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]*>/gi,'');
 const assets=['/logo.svg','/editions-standard-icon-192.png','/favicon-editions-standard.ico'];
 for(const u of assets){const a=asset(u);if(a)html=html.replaceAll(u,a);}
 // Preserve current page and visual navigation even when opened as a local file.
 html=html.replace(/history\.(pushState|replaceState)\(([^;\n]+),\s*['"]\/portal['"]\)/g,'history.$1($2, location.href)');
 const banner='<div style="position:fixed;right:5px;bottom:2px;z-index:2147483647;pointer-events:none;background:#33251F;color:#B8D3E7;border:1px solid #B8D3E7;padding:3px 6px;font:10px monospace">DEMO OFFLINE / DONNÉES FICTIVES</div>';
 const guard = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; media-src data: blob:; form-action 'none'; object-src 'none'; base-uri 'none'\">";
 html=html.replace(/<head[^>]*>/i,m=>m+guard+'<script>window.__PREVIEW_ROLE__='+JSON.stringify(role)+';'+safeScript(fixtures)+'</script>');
 html=html.replace(/<\/body>/i,banner+'</body>');
 fs.writeFileSync(path.join(out,role+'-preview.html'),html);
}
make('buyer','portal.html');make('agent','agent.html');make('admin','admin.html');
fs.writeFileSync(path.join(out,'index.html'),'<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Éditions Standard — Aperçu privé</title><style>body{background:#33251f;color:#b8d3e7;font:14px monospace;max-width:680px;margin:12vh auto;padding:24px}a{display:block;color:inherit;border:1px solid;padding:18px;margin:16px 0;text-decoration:none}p{line-height:1.6}</style><h1>ÉDITIONS STANDARD</h1><p>FW27 / Aperçu autonome. Ouvrir les pages dans un navigateur. Les données sont fictives, aucune connexion à la production.</p><a href="buyer-preview.html">01 / Buyer — catalogue et panier</a><a href="agent-preview.html">02 / Agent — espace marques</a><a href="admin-preview.html">03 / Admin — aperçu de gestion</a><p>Les actions de commande, paiement, envoi et administration sont désactivées. Pas une recette backend. Sur iPhone, le lecteur de fichiers peut ne pas exécuter JavaScript : utiliser un navigateur de bureau si nécessaire.</p></html>');
fs.writeFileSync(path.join(out,'README.txt'),'Éditions Standard — aperçu hors ligne, données fictives. Ouvrir index.html dans Chrome, Safari ou Firefox sur ordinateur. Ne pas utiliser pour saisir de vraies données. Les mutations métier sont bloquées ; les sélections et favoris sont locaux à la démonstration. Certains écrans Admin/Agent ne sont pas alimentés. Pas de connexion à Railway, Airtable, e-mails, Cloudinary ou au serveur réel. Les images abstraites sont des placeholders. RM Mono non fournie : Plex Mono embarquée.');
console.log('Preview files:',fs.readdirSync(out));
