import {launch,actor} from './wf.mjs'
const b=await launch();const a=await actor(b,'finance_admin');await a.goto('/finance');await a.p.waitForTimeout(3000)
console.log(await a.state('s=>JSON.stringify(s.financeConfig)'))
console.log(await a.state("s=>JSON.stringify(Object.fromEntries(Object.entries(s.financeConfig).filter(([k,v])=>v===undefined||v===null||Number.isNaN(v))))"))
await b.close()
