import {launch,newCtx,H} from './harness.mjs'
import fs from 'node:fs'
const role=process.argv[2]
const labels={buyer:'Buyer',seller:'Seller',exec_manager:'Operation Manager',field_exec:'Field Executive',auction_manager:'Auction Manager',finance_admin:'Finance Administrator',ceo:'CEO / MD',sub_admin:'Sub-Admin'}
const emails={super_admin:'super@gmail.com',buyer2:'buy2@gmail.com'}
const crawl=JSON.parse(fs.readFileSync('crawl.json','utf8'))
let routes
if(role==='super_admin'){routes=[...new Set(Object.values(crawl).flat().map(x=>x.route).filter(r=>r&&r.startsWith('/admin')))]; routes=[...routes,'/sub','/ceo']}
else routes=crawl[role].filter(x=>x.route&&x.route!=='LOGIN'&&x.final===x.route&&x.len>150).map(x=>x.route)
const maxPer=Number(process.env.MAXB||25)
const b=await launch();const ctx=await newCtx(b);const p=await ctx.newPage()
let errs=[],bad=[]
p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,140))})
p.on('pageerror',e=>errs.push('PAGEERROR '+String(e).slice(0,140)))
p.on('response',r=>{if(r.status()>=400&&r.url().includes('/api/'))bad.push(r.request().method()+' '+r.status()+' '+r.url().replace(/https?:\/\/[^/]+/,'').slice(0,70))})
p.on('dialog',d=>d.dismiss().catch(()=>{}))
await p.goto(H+'/#/home/auth',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(4000);await p.waitForTimeout(800)
if(labels[role])await p.getByRole('button',{name:labels[role],exact:true}).click()
else{await p.locator('input[type=email]').fill(emails[role]);await p.locator('input[type=password]').first().fill(process.env.FB_DEMO_PW);await p.locator('button[type=submit]').first().click()}
await p.waitForTimeout(3500)
const start=await p.evaluate(()=>location.hash);console.log(role,'landed',start)
const out=[]
const snap=()=>p.evaluate(()=>document.body.innerText.length+':'+document.body.innerText.slice(0,400).replace(/\s+/g,' ')+':'+document.querySelectorAll('[role=dialog],.modal,[aria-modal=true]').length)
for(const r of routes){
  const rec={route:r,buttons:[]}
  try{
    await p.goto(H+'/#'+r,{waitUntil:'domcontentloaded',timeout:20000});await p.waitForTimeout(1500)
    rec.final=await p.evaluate(()=>location.hash.slice(1))
    errs=[];bad=[]
    const loc=p.locator('main button:visible, main [role=tab]:visible, main summary:visible')
    const n=Math.min(await loc.count(),maxPer)
    rec.total=await loc.count()
    for(let i=0;i<n;i++){
      const el=loc.nth(i)
      let txt='';try{txt=((await el.innerText({timeout:800}))||await el.getAttribute('aria-label')||'').trim().replace(/\s+/g,' ').slice(0,40)}catch{}
      if(/sign out|log ?out|switch role|time travel|toggle theme|^close$/i.test(txt))continue
      const before=await snap().catch(()=>'');errs=[];bad=[]
      const url0=await p.evaluate(()=>location.hash)
      let res='ok'
      try{await el.click({timeout:2000,trial:false})}catch(e){res='noclick'}
      await p.waitForTimeout(500)
      const after=await snap().catch(()=>'')
      const url1=await p.evaluate(()=>location.hash)
      const changed=before!==after||url0!==url1
      rec.buttons.push({txt,res,changed,nav:url0!==url1?url1:undefined,errs:[...new Set(errs)].slice(0,2),bad:[...new Set(bad)].slice(0,3)})
      if(url0!==url1||/dialog|modal/.test(after)){await p.keyboard.press('Escape').catch(()=>{});if(url0!==url1){await p.goto(H+'/#'+r,{waitUntil:'domcontentloaded'});await p.waitForTimeout(1000)}}
    }
  }catch(e){rec.error=String(e).slice(0,120)}
  out.push(rec)
  fs.writeFileSync(`ui/${role}.json`,JSON.stringify(out,null,1))
}
console.log(role,'done',out.length,'routes',out.reduce((a,r)=>a+r.buttons.length,0),'buttons')
await b.close()
