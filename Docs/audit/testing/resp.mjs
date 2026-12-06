import {launch,actor,H} from './wf.mjs'
import fs from 'node:fs'
const b=await launch()
const sets={guest:['/home','/home/marketplace','/home/auth','/home/catalogue/cat-5'],buyer:['/buyer','/buyermarketplace','/buyer/wallet','/bidding/cat-5'],seller:['/seller','/seller/create-lot','/seller/lots'],finance_admin:['/finance','/finance/deposits'],ceo:['/ceo','/ceo/approvals'],auction_manager:['/auction','/auction/schedule'],exec_manager:['/exec'],sub_admin:['/sub'],field_exec:['/field']}
const vps=[[375,812],[768,1024],[1280,800]]
const out=[]
for(const [role,paths] of Object.entries(sets)){
 const ctx=await b.newContext({viewport:{width:1280,height:800}});const p=await ctx.newPage()
 if(role!=='guest'){await p.goto(H+'/#/home/auth',{waitUntil:'domcontentloaded'});await p.waitForTimeout(3000);const L={buyer:'Buyer',seller:'Seller',exec_manager:'Operation Manager',field_exec:'Field Executive',auction_manager:'Auction Manager',finance_admin:'Finance Administrator',ceo:'CEO / MD',sub_admin:'Sub-Admin'};await p.getByRole('button',{name:L[role],exact:true}).click();await p.waitForTimeout(3000)}
 for(const path of paths)for(const [w,h] of vps){
  await p.setViewportSize({width:w,height:h});await p.goto(H+'/#'+path,{waitUntil:'domcontentloaded'});await p.waitForTimeout(1800)
  const r=await p.evaluate(()=>{const d=document.documentElement;const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0}
   const name=e=>(e.getAttribute('aria-label')||e.getAttribute('title')||e.innerText||e.getAttribute('aria-labelledby')||'').trim()
   const btns=[...document.querySelectorAll('button,[role=button],a[href]')].filter(vis)
   const small=btns.filter(e=>{const r=e.getBoundingClientRect();return r.width<24||r.height<24}).length
   return {overflowX:d.scrollWidth>d.clientWidth+2,sw:d.scrollWidth,textLen:document.body.innerText.length,
    unnamedBtn:btns.filter(e=>!name(e)&&!e.querySelector('img[alt]:not([alt=""])')).length,
    imgNoAlt:[...document.images].filter(i=>!i.hasAttribute('alt')).length,
    inputNoLabel:[...document.querySelectorAll('input,select,textarea')].filter(vis).filter(i=>i.type!=='hidden'&&!i.getAttribute('aria-label')&&!i.id?!i.closest('label'):(!i.getAttribute('aria-label')&&!document.querySelector(`label[for="${i.id}"]`)&&!i.closest('label'))).length,
    h1:document.querySelectorAll('h1').length,small,lang:document.documentElement.lang,
    main:!!document.querySelector('main,[role=main]')}})
  out.push({role,path,w,...r})
  if(w===375&&(r.overflowX))await p.screenshot({path:`shots/resp-${role}-${path.replace(/\W+/g,'_')}-375.png`})
 }
 await ctx.close()
}
fs.writeFileSync('results/responsive-a11y.json',JSON.stringify(out,null,1))
const ov=out.filter(x=>x.overflowX);console.log('rows',out.length,'overflow',ov.length);for(const x of ov)console.log('OVERFLOW',x.role,x.path,x.w,x.sw)
const agg=(k)=>out.filter(x=>x.w===1280&&x[k]>0).map(x=>x.role+x.path+':'+x[k]).join(' ; ');console.log('unnamedBtn',agg('unnamedBtn'));console.log('imgNoAlt',agg('imgNoAlt'));console.log('inputNoLabel',agg('inputNoLabel'));console.log('h1!=1',out.filter(x=>x.w===1280&&x.h1!==1).map(x=>x.role+x.path+':'+x.h1).join(' ; '));console.log('no main',out.filter(x=>x.w===1280&&!x.main).map(x=>x.role+x.path).join(' ; '));console.log('lang',[...new Set(out.map(x=>x.lang))]);console.log('blank',out.filter(x=>x.textLen<100).map(x=>x.role+x.path+'@'+x.w).join(' ; '))
await b.close()
