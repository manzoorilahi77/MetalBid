import {req,login} from './lib.mjs'
const b=(await login('buy@gmail.com')).accessToken
console.log((await req('GET','/api/health')).json.serverTime)
const l=(await req('GET','/api/home')).json.lots.filter(x=>x.id.startsWith('lot-QAAUDIT'));console.log(l.map(x=>[x.id,x.status,x.currentRate,x.leadingBidderId,x.endsAt,x.bidCount].join(' ')).join('\n'))
const r=await req('POST','/api/bids',{tok:b,body:{lotId:'lot-QAAUDIT-002',rate:5000}});console.log('post-close bid',r.status,JSON.stringify(r.json).slice(0,150))
