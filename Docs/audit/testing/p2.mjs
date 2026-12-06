import {launch,newCtx,H} from './harness.mjs'
const b=await launch();const ctx=await newCtx(b);const p=await ctx.newPage()
await p.goto(H+'/#/home/auth',{waitUntil:'networkidle'});await p.waitForTimeout(1500)
await p.screenshot({path:'auth3.png'})
console.log((await p.locator('button, input').evaluateAll(els=>els.map(e=>e.tagName+':'+(e.innerText||e.placeholder||e.name||'').trim().replace(/\s+/g,' ').slice(0,40)))).join('\n'))
await b.close()
