import {launch,actor} from './wf.mjs'
import {execSync} from 'node:child_process'
const sql=q=>execSync(`bash ./sql.sh "${q}"`,{encoding:'utf8'}).trim().replace(/\n/g,' | ')
const b=await launch()
for(const role of ['exec_manager','sub_admin']){
const e=await actor(b,role)
await e.goto('/exec');await e.p.reload();await e.p.waitForTimeout(4000)
console.log(role,'approvals seen',await e.state("s=>s.ceoApprovals.filter(x=>x.refId==='cat-8').map(x=>x.status).join()"))
const r=await e.act('publishDraftCatalogue','cat-8','now');console.log(role,'publish',JSON.stringify(r),await e.flush())
if(r?.ok!==false)break}
console.log(sql("select status,starts_at,ends_at,emd_deadline from catalogues where id='cat-8'"),sql("select group_concat(status) from lots where catalogue_id='cat-8'"))
await b.close()
