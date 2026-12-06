import {launch,newCtx,H} from './harness.mjs'
const b=await launch();const ctx=await newCtx(b);const p=await ctx.newPage()
const net=[];p.on('response',async r=>{const u=r.url();if(u.includes('/api/')&&r.request().method()!=='GET')net.push(r.request().method()+' '+u.replace(H,'')+' '+r.status()+' '+(await r.text().catch(()=>'')).slice(0,160))})
await p.goto(H+'/#/home/auth?tab=register',{waitUntil:'networkidle'});await p.waitForTimeout(1200)
await p.locator('button',{hasText:'Bidder ID'}).first().click()
const inp=p.locator('input');
await inp.nth(0).fill('QA Audit Buyer');await inp.nth(1).fill('9876543210');await inp.nth(2).fill('qa-audit-buyer@example.com');await inp.nth(3).fill('QA-AUDIT Traders');await inp.nth(4).fill('QaAudit@2026x');await inp.nth(5).fill('QaAudit@2026x')
await inp.nth(6).evaluate(e=>e.click());await p.waitForTimeout(500);await p.screenshot({path:'reg0.png'})
await p.getByRole('button',{name:'CREATE ACCOUNT'}).last().click();await p.waitForTimeout(4000)
console.log('NET',net);console.log('hash',await p.evaluate(()=>location.hash));
console.log((await p.evaluate(()=>document.body.innerText)).split('\n').filter(l=>l.trim()).slice(0,25).join(' / '))
await p.screenshot({path:'reg.png'})

const boxes=p.locator('input');console.log('otp inputs',await boxes.count())
const n=await boxes.count();for(let i=0;i<n;i++){const t=await boxes.nth(i).getAttribute('maxlength');if(t==='1')await boxes.nth(i).fill(String(i%10))}
if(n<=2){await boxes.first().fill('000000')}
await p.getByRole('button',{name:/VERIFY/}).click().catch(e=>console.log('verify click fail'));await p.waitForTimeout(3500)
console.log('NET2',net);console.log('hash2',await p.evaluate(()=>location.hash))
console.log((await p.evaluate(()=>document.body.innerText)).split('
').filter(l=>l.trim()).slice(12,24).join(' / '))
await p.screenshot({path:'reg2.png'})
await b.close()
