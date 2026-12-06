import {launch,newCtx,H} from './harness.mjs'
import fs from 'node:fs'
const src=fs.readFileSync('S:/FamySys/MetalBid/prototype_v2/ferrobid/src/App.tsx','utf8').replace(/\r/g,'')
const g1=fs.readFileSync('S:/FamySys/MetalBid/prototype_v2/ferrobid/src/guest1/App.jsx','utf8')
const sub=r=>r.replace(':catalogueId','cat-5').replace(':id','cat-5').replace(':lotId','lot-061').replace(':pageKey','home').replace(':slug','x')
let routes=[...new Set([...src.matchAll(/path="([^"]+)"/g)].map(m=>m[1]).filter(r=>r!=='*'))].map(sub)
const g1r=[...new Set([...g1.matchAll(/path="([^"]+)"/g)].map(m=>m[1]).filter(r=>r!=='*'&&r!=='/'))].map(r=>'/home'+sub(r))
routes=[...new Set([...routes,'/home',...g1r])]
const roles={buyer:'Buyer',seller:'Seller',exec_manager:'Operation Manager',field_exec:'Field Executive',auction_manager:'Auction Manager',finance_admin:'Finance Administrator',ceo:'CEO / MD',sub_admin:'Sub-Admin',guest:null}
const only=process.argv[2]?process.argv[2].split(','):Object.keys(roles)
const b=await launch(); const all={}
async function run(role){
  const ctx=await newCtx(b);const p=await ctx.newPage();const res=[]
  let errs=[],bad=[]
  p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,120))})
  p.on('pageerror',e=>errs.push('PAGEERROR '+String(e).slice(0,120)))
  p.on('response',r=>{if(r.status()>=400&&r.url().includes('/api/'))bad.push(r.status()+' '+r.url().replace(H,'').slice(0,60))})
  if(roles[role]){
    await p.goto(H+'/#/home/auth',{waitUntil:'networkidle'});await p.waitForTimeout(800)
    await p.getByRole('button',{name:roles[role],exact:true}).click();await p.waitForTimeout(3500)
    res.push({route:'LOGIN',finalHash:await p.evaluate(()=>location.hash)})
  }
  for(const r of routes){
    errs=[];bad=[]
    const t0=Date.now()
    try{
      await p.goto(H+'/#'+r,{waitUntil:'domcontentloaded',timeout:20000});await p.waitForTimeout(1800)
      const info=await p.evaluate(()=>({hash:location.hash,len:document.body.innerText.length,h:(document.querySelector('h1,h2')?.innerText||'').slice(0,60),txt:document.body.innerText.slice(0,5000)}))
      const t=info.txt.toLowerCase()
      const flag=/not found|404|no access|not authori[sz]ed|forbidden|don.t have access|access denied|something went wrong/.test(t)
      res.push({route:r,final:info.hash.replace('#',''),len:info.len,h:info.h,flag,errs:[...new Set(errs)].slice(0,3),bad:[...new Set(bad)].slice(0,4),ms:Date.now()-t0})
      const f=`shots/${role}__${r.replace(/[^a-z0-9]/gi,'_')}.jpg`
      await p.screenshot({path:f,type:'jpeg',quality:35})
    }catch(e){res.push({route:r,error:String(e).slice(0,100)})}
  }
  all[role]=res;await ctx.close()
}
await Promise.all(only.map(run))
fs.writeFileSync('crawl.json',JSON.stringify(all,null,1))
console.log('routes',routes.length,'roles',only.length)
await b.close()
