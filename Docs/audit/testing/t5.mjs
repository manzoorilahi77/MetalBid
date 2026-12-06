import {req,login,sleep} from './lib.mjs'
const T={};for(const [k,e] of Object.entries({buyer:'buy',finance:'finance',ceo:'ceo'}))T[k]=(await login(e+'@gmail.com')).accessToken
const bid=(who,rate,lot='lot-QAAUDIT-001')=>req('POST','/api/bids',{tok:T[who],body:{lotId:lot,rate}})
const s=r=>`${r.status} ${r.json?.message??('ok cur='+r.json?.lot?.currentRate)}`
console.log('off-increment 1301 (cur 1250, inc 50):',s(await bid('buyer',1301)))
console.log('fractional 1351.555:',s(await bid('buyer',1351.555)))
// duplicate parallel same rate
const dup=await Promise.all([1,2,3,4,5].map(()=>bid('buyer',1500)))
console.log('5 parallel identical bids @1500:',dup.map(s).join(' | '))
// concurrent different users same rate
const c=await Promise.all([bid('buyer',1700),bid('finance',1700),bid('ceo',1700)])
console.log('3 users parallel @1700:',c.map(s).join(' | '))
// self-outbid by leader
const l=(await req('GET','/api/home')).json.lots.find(x=>x.id==='lot-QAAUDIT-001'); console.log('leader',l.leadingBidderId,l.currentRate,l.bidCount)
// anti-snipe lot2 (ends in <60s)
const before=(await req('GET','/api/home')).json.lots.find(x=>x.id==='lot-QAAUDIT-002'); console.log('lot2 ends',before.endsAt)
console.log('lot2 bid inside window:',s(await bid('buyer',1000,'lot-QAAUDIT-002')))
const after=(await req('GET','/api/home')).json.lots.find(x=>x.id==='lot-QAAUDIT-002'); console.log('lot2 ends after',after.endsAt,'ext',after.extensions,'serverTime',(await req('GET','/api/health')).json.serverTime)
// reserve: lot1 reserve 1500; bids go beyond. stale status check
const bids=(await req('GET','/api/buyer/u-buyer-9',{tok:T.buyer})).json.bids?.filter(b=>b.lotId==='lot-QAAUDIT-001'); console.log('buyer sees bids on lot1:',bids?.length, JSON.stringify(bids?.slice(0,2)))
