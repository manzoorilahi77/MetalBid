import {launch,actor} from './wf.mjs'
import {execSync} from 'node:child_process'
const sql=q=>execSync(`bash ./sql.sh "${q}"`,{encoding:'utf8'}).trim().replace(/\n/g,' | ')
const b=await launch()
const f=await actor(b,'field_exec'),e=await actor(b,'exec_manager'),a=await actor(b,'auction_manager')
console.log('field me',await f.state('s=>s.currentUser?.id'),'exec me',await e.state('s=>s.currentUser?.id'),'auction me',await a.state('s=>s.currentUser?.id'))
const rep={inspectorId:'x',measuredQty:5,uom:'MT',condition:'good',notes:'QA-AUDIT',checklist:[],photoCount:1,status:'verified'}
const lots=['lot-093','lot-094']
for(const l of lots){
 console.log('B1 inspect',l,JSON.stringify(await f.act('submitInspection',l,rep,'verified')),'| api',await f.flush(),'| db:',sql(`select status from lots where id='${l}'`),sql(`select count(*) from inspection_reports where lot_id='${l}'`))
}
console.log('B1b inspect by exec_manager (should a manager inspect?)',JSON.stringify(await e.act('submitInspection','lot-095',rep,'verified')),sql("select status from lots where id='lot-095'"))
for(const l of lots){
 console.log('B2 approve',l,JSON.stringify(await e.act('decideLot',l,'approved','')),'| api',await e.flush(),'| db:',sql(`select status from lots where id='${l}'`))
}
console.log('B3 publish with unresolved lots:',JSON.stringify(await a.act('publishDraftCatalogue','cat-8','now')))
// approve remaining
for(const l of ['lot-095','lot-096','lot-097']){await f.act('submitInspection',l,rep,'verified');await e.act('decideLot',l,'approved','')}
await e.flush();console.log('lots now',sql("select group_concat(status) from lots where catalogue_id='cat-8'"))
console.log('B4 publish now:',JSON.stringify(await a.act('publishDraftCatalogue','cat-8','now')),'| api',await a.flush(),'| db:',sql("select status,starts_at,ends_at from catalogues where id='cat-8'"),sql("select group_concat(status) from lots where catalogue_id='cat-8'"))
console.log('notifs for buyers',sql("select count(*) from notifications where title like '%AUC-2430%'"))
console.log('audit',sql("select action,target from audit_events order by at desc limit 6"))
await b.close()
