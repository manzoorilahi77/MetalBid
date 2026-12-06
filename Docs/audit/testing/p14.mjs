import {launch,newCtx,H} from './harness.mjs'
const b=await launch();const ctx=await newCtx(b);const p=await ctx.newPage()
const net=[];p.on('response',async r=>{const u=r.url();if(u.includes('/api/')&&r.request().method()!=='GET'&&!u.includes('login'))net.push(r.request().method()+' '+u.replace(H,'')+' '+r.status()+' '+(await r.text().catch(()=>'')).slice(0,150))})
await p.goto(H+'/#/home/auth',{waitUntil:'networkidle'});await p.waitForTimeout(800)
await p.getByRole('button',{name:'Buyer',exact:true}).click();await p.waitForTimeout(3500)
await p.goto(H+'/#/buyer/wallet');await p.waitForTimeout(2500)
console.log((await p.locator('button,input,select').evaluateAll(els=>els.map((e,i)=>i+'|'+e.tagName+'|'+e.type+'|'+(e.placeholder||e.innerText||'').trim().replace(/\s+/g,' ').slice(0,40)))).join('\n'))
await p.screenshot({path:'wallet.png'})
await b.close()
