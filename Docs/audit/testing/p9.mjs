import {launch,newCtx,H} from './harness.mjs'
const b=await launch();const ctx=await newCtx(b);const p=await ctx.newPage()
const net=[];p.on('response',async r=>{const u=r.url();if(u.includes('/api/')&&r.request().method()!=='GET')net.push(r.request().method()+' '+u.replace(H,'')+' '+r.status()+' '+(await r.text().catch(()=>'')).slice(0,140))})
await p.goto(H+'/#/home/auth',{waitUntil:'networkidle'});await p.waitForTimeout(800)
await p.getByRole('button',{name:'Seller',exact:true}).click();await p.waitForTimeout(3500)
await p.goto(H+'/#/seller/verification');await p.waitForTimeout(2000)
await p.getByPlaceholder('e.g. Mehta Metals & Alloys').fill('QA-AUDIT Metals Pvt Ltd')
await p.getByPlaceholder('27AAACM1234F1Z5',{exact:true}).fill('123');await p.getByPlaceholder('AAACM1234F',{exact:true}).fill('ABC')
await p.getByPlaceholder('Plot, street, city, state, PIN').fill('QA-AUDIT Plot 1 Peenya Bengaluru 560058')
await p.getByRole('button',{name:'Continue'}).click();await p.waitForTimeout(800)
let chooser=false;p.on('filechooser',()=>chooser=true)
await p.getByRole('button',{name:/GST registration certificate/}).click();await p.waitForTimeout(1200)
console.log('file chooser opened',chooser)
console.log('doc button text now:',await p.getByRole('button',{name:/GST registration certificate/}).innerText())
const cont=p.getByRole('button',{name:'Continue'});console.log('continue disabled w/o docs',await cont.isDisabled())
for(const n of [/GST registration/,/PAN card/,/Cancelled cheque/]){await p.getByRole('button',{name:n}).click().catch(()=>{});await p.waitForTimeout(300)}
console.log('continue disabled after clicking all three',await cont.isDisabled())
await cont.click().catch(()=>{});await p.waitForTimeout(800)
console.log((await p.evaluate(()=>document.body.innerText)).split('\n').slice(14,40).join(' / '))
console.log('NET',net)


const inputs=p.locator('input');console.log('inputs',await inputs.count())
const ph=await inputs.evaluateAll(e=>e.map(x=>x.type+'|'+x.placeholder+'|'+x.maxLength))
console.log(ph)
const n=await inputs.count()
await inputs.nth(n-3).fill('abc');await inputs.nth(n-2).fill('x');
await p.locator('input[type=checkbox]').check().catch(async()=>{await p.getByText(/I declare/).click()})
const sub=p.getByRole('button',{name:'Submit for verification'});console.log('submit disabled',await sub.isDisabled())
if(!(await sub.isDisabled())){await sub.click();await p.waitForTimeout(3500)}
console.log('NET2',net.slice(1))
console.log((await p.evaluate(()=>document.body.innerText)).split('
').slice(10,30).join(' / '))
await p.screenshot({path:'verif5.png'})
await b.close()
