import {launch,actor} from './wf.mjs'
import {execSync} from 'node:child_process'
const sql=q=>execSync(`bash ./sql.sh "${q}"`,{encoding:'utf8'}).trim().replace(/\n/g,' | ')
const b=await launch()
const a=await actor(b,'auction_manager'),c=await actor(b,'ceo')
await c.goto('/ceo/approvals');await c.p.reload();await c.p.waitForTimeout(4000)
const n=await c.state("s=>s.ceoApprovals.length");console.log('ceo store approvals',n, await c.state("s=>s.ceoApprovals.filter(x=>x.status==='pending').map(x=>x.id+':'+x.refId).join()"))
const id=sql("select id from ceo_approvals where ref_id='cat-8'").split('| ')[1]
console.log('C2 decide',id,JSON.stringify(await c.act('decideCeoApproval',id,true,'ok')),await c.flush(),sql("select status from ceo_approvals where ref_id='cat-8'"))
await a.p.reload();await a.p.waitForTimeout(4000)
console.log('C3 publish now',JSON.stringify(await a.act('publishDraftCatalogue','cat-8','now')),await a.flush(),sql("select status,starts_at,ends_at,emd_deadline from catalogues where id='cat-8'"),sql("select group_concat(status) from lots where catalogue_id='cat-8'"))
await b.close()
