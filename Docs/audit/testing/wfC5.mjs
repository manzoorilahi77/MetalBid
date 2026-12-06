import {launch,actor} from './wf.mjs'
import {execSync} from 'node:child_process'
const sql=q=>execSync(`bash ./sql.sh "${q}"`,{encoding:'utf8'}).trim().replace(/\n/g,' | ')
const b=await launch()
const e=await actor(b,'sub_admin')
await e.goto('/finance');await e.p.waitForTimeout(3000)
console.log('approvals seen',await e.state("s=>s.ceoApprovals.filter(x=>x.refId==='cat-8').map(x=>x.status).join()"))
const r=await e.act('publishDraftCatalogue','cat-8','now');console.log('publish',JSON.stringify(r),await e.flush())
console.log(sql("select status,starts_at,ends_at,emd_deadline from catalogues where id='cat-8'"),sql("select group_concat(status) from lots where catalogue_id='cat-8'"),sql("select count(*) from notifications where created_at>now()-interval 5 minute"))
await b.close()
