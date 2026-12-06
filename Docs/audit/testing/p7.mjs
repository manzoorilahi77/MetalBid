import {launch,newCtx,H} from './harness.mjs'
const b=await launch();const ctx=await newCtx(b);const p=await ctx.newPage()
await p.goto(H+'/#/home/auth',{waitUntil:'networkidle'});await p.waitForTimeout(800)
await p.getByRole('button',{name:'Seller',exact:true}).click();await p.waitForTimeout(3500)
await p.goto(H+'/#/seller/verification');await p.waitForTimeout(2000)
const firm=p.getByPlaceholder('e.g. Mehta Metals & Alloys'),gst=p.getByPlaceholder('27AAACM1234F1Z5',{exact:true}),pan=p.getByPlaceholder('AAACM1234F',{exact:true}),addr=p.getByPlaceholder('Plot, street, city, state, PIN')
const next=p.getByRole('button',{name:'Continue'})
const cases=[['',' ','','',],['QA-AUDIT Firm','123','ABC','x'],['QA-AUDIT Firm','29ABCDE1234F1Z5','ZZZZZ9999Z','Plot 1, Peenya, Bengaluru 560058'],['QA-AUDIT Firm','29ABCDE1234F1Z5','ABCDE1234F','Plot 1, Peenya, Bengaluru 560058'],['<img src=x onerror=alert(1)>QA','29ABCDE1234F1Z5','ABCDE1234F','Plot 1, Peenya, Bengaluru 560058']]
for(const [f,g,pn,a] of cases){
  await firm.fill(f);await gst.fill(g);await pan.fill(pn);await addr.fill(a)
  const dis=await next.isDisabled();
  if(!dis){await next.click();await p.waitForTimeout(700)}
  const step=await p.evaluate(()=>document.body.innerText.includes('Upload')||document.body.innerText.toLowerCase().includes('document')&&!document.body.innerText.includes('Firm / trade name'))
  const errs=(await p.evaluate(()=>[...document.querySelectorAll('[class*=red],[class*=error],[role=alert]')].map(e=>e.innerText).filter(Boolean))).slice(0,3)
  console.log(JSON.stringify([f.slice(0,20),g,pn]),'continueDisabled',dis,'advanced',step,errs)
  if(step){await p.getByRole('button',{name:'Back'}).click();await p.waitForTimeout(500)}
}
await p.screenshot({path:'verif2.png'})
await b.close()
