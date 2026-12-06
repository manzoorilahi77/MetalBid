import {launch,newCtx,H} from './harness.mjs'
const b=await launch();const ctx=await newCtx(b);const p=await ctx.newPage()
await p.goto(H+'/#/home/auth',{waitUntil:'networkidle'});await p.waitForTimeout(800)
await p.getByRole('button',{name:'Seller',exact:true}).click();await p.waitForTimeout(3500)
await p.goto(H+'/#/seller/verification');await p.waitForTimeout(2500)
await p.screenshot({path:'verif.png',fullPage:true})
console.log((await p.locator('input,select,textarea,button').evaluateAll(els=>els.map((e,i)=>i+'|'+e.tagName+'|'+(e.type||'')+'|'+(e.placeholder||'')+'|'+(e.innerText||'').trim().replace(/\s+/g,' ').slice(0,40)))).join('\n'))
console.log((await p.evaluate(()=>document.body.innerText)).slice(0,1800))
await b.close()
