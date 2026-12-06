import {launch,actor} from './wf.mjs'
const b=await launch()
const a=await actor(b,'auction_manager')
await a.goto('/auction/schedule');await a.p.waitForTimeout(3000)
console.log('hash',await a.p.evaluate(()=>location.hash))
console.log('approvals seen',await a.state("s=>JSON.stringify(s.ceoApprovals.map(x=>x.id+':'+x.status))"))
await b.close()
