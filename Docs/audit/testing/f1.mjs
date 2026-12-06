import {launch,newCtx,H} from './harness.mjs'
const b=await launch();const p=await (await newCtx(b)).newPage()
const net=[];p.on('response',r=>{if(r.url().includes('/api/')&&r.request().method()!=='GET')net.push(r.request().method()+' '+r.status()+' '+r.url().replace(/https?:\/\/[^/]+/,''))})
p.on('pageerror',e=>console.log('PAGEERR',String(e).slice(0,100)))
await p.goto(H+'/#/home/auth',{waitUntil:'domcontentloaded'});await p.waitForTimeout(3000)
await p.getByRole('button',{name:'Buyer',exact:true}).click();await p.waitForTimeout(3500)
// profile
await p.goto(H+'/#/profile');await p.waitForTimeout(2000)
console.log('PROFILE text:',(await p.innerText('main')).replace(/\s+/g,' ').slice(0,500))
await p.getByRole('button',{name:/Add mobile/}).click().catch(e=>console.log('click fail'));await p.waitForTimeout(800)
console.log('inputs after Add mobile',await p.locator('input:visible').count())
await p.screenshot({path:'shots/prof1.png'})
// watchlist
await p.goto(H+'/#/buyermarketplace');await p.waitForTimeout(2500)
net.length=0
await p.getByRole('button',{name:/Add to watchlist/}).first().click();await p.waitForTimeout(2500)
console.log('after watchlist net',net)
// notifications settings
await p.goto(H+'/#/settings/notifications');await p.waitForTimeout(2000)
console.log('NOTIF text:',(await p.innerText('main')).replace(/\s+/g,' ').slice(0,400))
net.length=0
const sw=p.locator('main button:visible').nth(2);await sw.click().catch(()=>{});await p.waitForTimeout(2000)
console.log('after toggle net',net)
await p.screenshot({path:'shots/notif1.png'})
await b.close()
