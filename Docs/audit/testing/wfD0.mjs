import {launch,actor} from './wf.mjs'
const b=await launch()
const b1=await actor(b,'buyer')
await b1.act('placeBid','lot-095',22200,undefined,'manual')
await b1.p.waitForTimeout(2500)
console.log([...b1.errs])
await b.close()
