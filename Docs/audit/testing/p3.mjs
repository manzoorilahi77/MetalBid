import {launch,newCtx,H} from './harness.mjs'
const b=await launch()
const ids=['cat-5','cat-13','cat-14','cat-24','cat-QAAUDIT-1','cat-nope']
for(const id of ids){
  const ctx=await newCtx(b);const p=await ctx.newPage();const errs=[]
  p.on('pageerror',e=>errs.push(String(e).slice(0,140)))
  await p.goto(H+'/#/home/catalogue/'+id,{waitUntil:'networkidle'});await p.waitForTimeout(2500)
  const len=await p.evaluate(()=>document.body.innerText.length)
  console.log(id,'textLen',len,'pageerrors',errs)
  if(id==='cat-5'){await p.screenshot({path:'g1cat5.png'})}
  await ctx.close()
}
// does a crash persist: navigate within same page after crash
const ctx=await newCtx(b);const p=await ctx.newPage()
await p.goto(H+'/#/home/catalogue/cat-5',{waitUntil:'networkidle'});await p.waitForTimeout(2000)
await p.goto(H+'/#/home/marketplace');await p.waitForTimeout(2000)
console.log('after crash, marketplace len',await p.evaluate(()=>document.body.innerText.length))
await b.close()
