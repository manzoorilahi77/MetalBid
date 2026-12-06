import {launch,actor} from './wf.mjs'
const b=await launch();const a=await actor(b,'finance_admin');await a.goto('/finance');await a.p.waitForTimeout(3000)
console.log(await a.p.evaluate(async()=>{const m=await import('/src/lib/money.ts');const s=(await import('/src/store/store.ts')).useStore.getState();
 const bad=s.lots.filter(l=>(l.status==='sold'||l.status==='sta')&&Number.isNaN(m.commissionFor(l,s.financeConfig)));
 const bd=s.deliveryOrders.filter(d=>Number.isNaN(m.buyerPremiumFor(d,s.financeConfig)));
 return JSON.stringify({badLots:bad.length,sample:bad[0]&&{id:bad[0].id,rate:bad[0].resultH1Rate,cur:bad[0].currentRate,q:bad[0].indicativeQty,rq:bad[0].reserveRate,aq:bad[0].awardedQty},badDO:bd.length,doSample:bd[0]&&{h:bd[0].h1Rate,q:bd[0].awardedQty,mv:bd[0].materialValue}})}))
await b.close()
