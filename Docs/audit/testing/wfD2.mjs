import {req,login} from './lib.mjs'
import {execSync} from 'node:child_process'
const sql=q=>execSync(`bash ./sql.sh "${q}"`,{encoding:'utf8'}).trim().replace(/\n/g,' | ')
const pw=process.env.FB_DEMO_PW
const t1=(await login('buy@gmail.com',pw)).accessToken, t2=(await login('buy2@gmail.com',pw)).accessToken
const bid=async(t,lotId,rate,type='manual')=>{const r=await req('POST','/api/bids',{tok:t,body:{lotId,rate,type}});return r.status+' '+JSON.stringify(r.json).slice(0,160)}
console.log('wallets',sql("select user_id,balance,emd_locked from wallets where user_id in ('u-buyer-9','u-buyer-1')"))
console.log('D1 b1 27150 lot-093 (current 27200?)',sql("select current_rate,leading_bidder_id,bid_count from lots where id='lot-093'"))
console.log('D2 b2 27350',await bid(t2,'lot-093',27350))
console.log('D3 b1 at 27350 (equal)',await bid(t1,'lot-093',27350))
console.log('D4 b1 27400 (inc 50<150)',await bid(t1,'lot-093',27400))
console.log('D5 b1 27500',await bid(t1,'lot-093',27500))
console.log('D6 b2 30000 (jump above reserve)',await bid(t2,'lot-093',30000))
console.log('D7 b2 on own leading lot again 30500 (self-outbid)',await bid(t2,'lot-093',30500))
console.log('D8 b1 negative -5',await bid(t1,'lot-094',-5))
console.log('D9 b1 float 28000.555',await bid(t1,'lot-094',28000.555))
console.log('D10 non-existent lot',await bid(t1,'lot-zzz',1000))
console.log('D11 string rate',await bid(t1,'lot-094','28000'))
console.log('D12 b1 lot-094 28000',await bid(t1,'lot-094',28000))
console.log('lot-093',sql("select current_rate,leading_bidder_id,bid_count,ends_at from lots where id='lot-093'"))
console.log('bids',sql("select bidder_id,rate,type,status from bids where lot_id='lot-093' order by at"))
console.log('b1 outbid notifs',sql("select title,kind from notifications where user_id='u-buyer-9' order by id desc limit 3"))
// autobid
const ab=await req('POST','/api/mutate',{tok:t1,body:{ops:[{entity:'autoBids',op:'upsert',row:{buyerId:'u-buyer-9',lotId:'lot-097',maxRate:22500,active:true}}]}})
console.log('autobid save',ab.status,JSON.stringify(ab.json).slice(0,120))
console.log('b2 bids 22000 on 097',await bid(t2,'lot-097',22000),sql("select current_rate,leading_bidder_id,bid_count from lots where id='lot-097'"))
console.log('bids 097',sql("select bidder_id,rate,type from bids where lot_id='lot-097' order by at"))
