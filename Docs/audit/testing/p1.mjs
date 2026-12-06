import {launch,newCtx,H} from './harness.mjs'
const b=await launch();const ctx=await newCtx(b);const p=await ctx.newPage()
await p.goto(H+'/',{waitUntil:'networkidle'});console.log(p.url(),await p.title())
await p.screenshot({path:'root.png'})
console.log((await p.locator('a,button').evaluateAll(els=>els.map(e=>(e.innerText||'').trim().slice(0,30)+(e.href?' ->'+e.getAttribute('href'):'')))).filter(Boolean).slice(0,60).join('\n'))
await p.goto(H+'/home/auth',{waitUntil:'networkidle'});await p.screenshot({path:'auth2.png'});console.log('auth buttons',(await p.locator('button').allInnerTexts()).join(' | '))
await b.close()
