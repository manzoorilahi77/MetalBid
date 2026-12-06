import {launch,newCtx,H} from './harness.mjs'
import {req,login} from './lib.mjs'
const s=await login('sell@gmail.com');console.log('seller me:',JSON.stringify((await req('GET','/api/auth/me',{tok:s.accessToken})).json).slice(0,300))
const home=(await req('GET','/api/home')).json;console.log('seller-8 in home users:',JSON.stringify(home.users.find(u=>u.id==='u-seller-8')))
const b=await launch();const ctx=await newCtx(b);const p=await ctx.newPage()
const net=[];p.on('response',async r=>{const u=r.url();if(u.includes('/api/')&&r.request().method()!=='GET')net.push(r.request().method()+' '+u.replace(H,'')+' '+r.status()+' '+(await r.text().catch(()=>'')).slice(0,140))})
await p.goto(H+'/#/home/auth?tab=register',{waitUntil:'networkidle'});await p.waitForTimeout(1200)
console.log((await p.locator('input,button').evaluateAll(els=>els.map((e,i)=>i+'|'+e.tagName+'|'+e.type+'|'+(e.placeholder||e.innerText||'').trim().slice(0,30)))).join('\n'))
await b.close()
