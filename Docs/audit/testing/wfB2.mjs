import {launch,actor} from './wf.mjs'
import {execSync} from 'node:child_process'
const sql=q=>execSync(`bash ./sql.sh "${q}"`,{encoding:'utf8'}).trim().replace(/\n/g,' | ')
const b=await launch()
const a=await actor(b,'auction_manager')
await a.goto('/auction');await a.p.waitForTimeout(3000)
console.log('lot statuses seen by auction mgr:',await a.state("s=>s.lots.filter(l=>l.catalogueId==='cat-8').map(l=>l.status).join()"))
console.log('B4 publish now:',JSON.stringify(await a.act('publishDraftCatalogue','cat-8','now')),'| api',await a.flush())
console.log('db:',sql("select status,starts_at,ends_at,emd_deadline from catalogues where id='cat-8'"),sql("select group_concat(status) from lots where catalogue_id='cat-8'"))
console.log('notifs',sql("select user_id is null as bcast,count(*) from notifications where title like '%AUC-2430%' group by 1"))
await b.close()
