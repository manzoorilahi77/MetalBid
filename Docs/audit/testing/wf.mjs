// Workflow driver: each Actor = a browser page logged in via the sign-in quick-login, calling real store actions.
import {launch,newCtx,H} from './harness.mjs'
export const labels={buyer:'Buyer',seller:'Seller',exec_manager:'Operation Manager',field_exec:'Field Executive',auction_manager:'Auction Manager',finance_admin:'Finance Administrator',ceo:'CEO / MD',sub_admin:'Sub-Admin'}
export async function actor(b,role,{email,pw}={}){
  const ctx=await newCtx(b);const p=await ctx.newPage()
  const api=[],errs=new Set();p.on('response',async r=>{if(r.url().includes('/api/')&&r.request().method()!=='GET'){api.push(r.request().method()+' '+r.status()+' '+r.url().replace(/https?:\/\/[^/]+/,''));if(r.status()>=400&&r.status()!==429)try{errs.add(r.status()+' '+(await r.text()).slice(0,220))}catch{}}})
  p.on('pageerror',e=>console.log(`[${role}] PAGEERROR`,String(e).slice(0,120)))
  p.on('dialog',d=>d.dismiss().catch(()=>{}))
  await p.goto(H+'/#/home/auth',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3500)
  if(email){await p.locator('input[type=email]').fill(email);await p.locator('input[type=password]').first().fill(pw||process.env.FB_DEMO_PW);await p.locator('button[type=submit]').first().click()}
  else await p.getByRole('button',{name:labels[role],exact:true}).click()
  await p.waitForTimeout(3500)
  const a={role,p,api,errs,errs,
    async act(name,...args){const r=await p.evaluate(async([n,ar])=>{const m=await import('/src/store/store.ts');const f=m.useStore.getState()[n];if(!f)return {__missing:n};try{return await f(...ar)}catch(e){return {__threw:String(e)}}},[name,args]);await p.waitForTimeout(2000);return r},
    async state(sel){return p.evaluate(async s=>{const m=await import('/src/store/store.ts');return eval('('+s+')')(m.useStore.getState())},sel)},
    goto:async h=>{await p.goto(H+'/#'+h,{waitUntil:'domcontentloaded'});await p.waitForTimeout(2000)},
    flush:async()=>{await p.waitForTimeout(2500);const x=api.splice(0);return x}}
  return a
}
export {launch,H}
