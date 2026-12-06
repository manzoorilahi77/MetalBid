import {launch,actor} from './wf.mjs'
import {execSync} from 'node:child_process'
const sql=q=>execSync(`bash ./sql.sh "${q}"`,{encoding:'utf8'}).trim().replace(/\n/g,' | ')
const J=o=>JSON.stringify(o)
const b=await launch()
const DO='do-H1TL35aAgYCL3j1H'
const by=await actor(b,'buyer',{email:'buy2@gmail.com',pw:process.env.FB_DEMO_PW})
await by.goto('/buyer/wallet');
console.log('F1 submitDepositClaim',J(await by.act('submitDepositClaim',100000,'UTR-QA-F1','2026-12-06','proof.pdf')),'errs',[...by.errs].slice(0,2),'db',sql("select id,status,amount from deposit_claims where utr='UTR-QA-F1'"))
const fin=await actor(b,'finance_admin')
await fin.goto('/finance');await fin.p.reload();await fin.p.waitForTimeout(3500)
console.log('F2 finance sees claims',await fin.state("s=>s.depositClaims.filter(c=>c.utr==='UTR-QA-F1').length"),'order',await fin.state(`s=>s.deliveryOrders.some(d=>d.id==='${DO}')`))
console.log('F3 confirmBuyerPayment',J(await fin.act('confirmBuyerPayment',DO,'neft','QA-REF')),'db',sql(`select stage,paid_amount,gst_amount,tcs_amount from delivery_orders where id='${DO}'`))
const inv={kind:'buyer_invoice',partyId:'u-buyer-1',catalogueId:'cat-8',lotId:'lot-093',doId:DO,taxable:1128500,gst:1,tcs:99999999,note:'QA arbitrary tax'}
console.log('F4 issueInvoice (client-supplied wrong tax)',J(await fin.act('issueInvoice',inv)),'db',sql("select number,taxable,gst,tcs,total from invoices order by issued_at desc limit 1"))
const sa=await actor(b,'sub_admin');await sa.goto('/finance');await sa.p.reload();await sa.p.waitForTimeout(3500)
const inv2=await Promise.all([fin.act('issueInvoice',{...inv,note:'dupA'}),sa.act('issueInvoice',{...inv,note:'dupB'})])
console.log('F5 concurrent invoices numbers',sql("select number,note from invoices where note like 'dup%'"))
console.log('F6 duplicate invoice for same order allowed?',sql(`select count(*) from invoices where do_id='${DO}'`))
const ex=await actor(b,'exec_manager');await ex.goto('/exec');await ex.p.reload();await ex.p.waitForTimeout(3500)
console.log('F7 confirmHandover before lifting',J(await ex.act('confirmHandover',DO,'QA handover')),sql(`select stage,handover_confirmed_at from delivery_orders where id='${DO}'`))
console.log('F8 audit tail',sql("select action,target from audit_events order by at desc limit 6"))
await b.close()
