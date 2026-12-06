import {req,login} from './lib.mjs'
import {execSync} from 'node:child_process'
const sql=q=>execSync(`bash ./sql.sh "${q}"`,{encoding:'utf8'}).trim().replace(/\n/g,' | ')
const a=(await login('auction@gmail.com',process.env.FB_DEMO_PW)).accessToken
const r=await req('POST','/api/jobs/tick',{tok:a,body:{}});console.log('tick',r.status,JSON.stringify(r.json).slice(0,200))
console.log(sql("select id,status,current_rate,reserve_rate,leading_bidder_id,bid_count from lots where id in ('lot-093','lot-094','lot-095','lot-096','lot-097')"))
console.log('orders',sql("select id,lot_id,buyer_id,stage from delivery_orders where lot_id in ('lot-093','lot-094','lot-095')"))
console.log('notifs',sql("select title,user_id from notifications where title like '%LOT-0%' and id>(select max(id)-12 from notifications) "))
console.log('wallet',sql("select user_id,balance,emd_locked from wallets where user_id in ('u-buyer-1','u-buyer-9')"))
console.log('cat',sql("select status from catalogues where id='cat-8'"),'results',sql("select * from result_confirmations where catalogue_id='cat-8'"))
