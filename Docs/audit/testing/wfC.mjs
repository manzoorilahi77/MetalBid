import {launch,actor} from './wf.mjs'
import {execSync} from 'node:child_process'
const sql=q=>execSync(`bash ./sql.sh "${q}"`,{encoding:'utf8'}).trim().replace(/\n/g,' | ')
const b=await launch()
const a=await actor(b,'auction_manager'),c=await actor(b,'ceo')
await a.goto('/auction');
const req=await a.act('requestCeoSignoff',{kind:'auction_publish',refId:'cat-8',amount:5848000,summary:'Publish AUC-2430',reason:'QA'})
console.log('C1 request signoff',JSON.stringify(req),await a.flush(),sql("select id,kind,status from ceo_approvals where ref_id='cat-8'"))
await c.goto('/ceo/approvals');
const apprId=await c.state("s=>s.ceoApprovals.find(x=>x.refId==='cat-8')?.id")
console.log('C2 ceo sees approval',apprId)
console.log('C2 decide',JSON.stringify(await c.act('decideCeoApproval',apprId,true,'ok')),await c.flush(),sql("select status from ceo_approvals where ref_id='cat-8'"))
await a.goto('/auction');await a.p.reload();await a.p.waitForTimeout(3500)
console.log('C3 publish now',JSON.stringify(await a.act('publishDraftCatalogue','cat-8','now')),await a.flush(),sql("select status,starts_at,ends_at,emd_deadline from catalogues where id='cat-8'"),sql("select group_concat(status) from lots where catalogue_id='cat-8'"))
await b.close()
