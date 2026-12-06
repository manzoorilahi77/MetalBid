import {req,login} from './lib.mjs'
const b=(await login('buy@gmail.com')).accessToken
console.log((await req('GET','/api/health')).json.serverTime)
const l=(await req('GET','/api/home')).json.lots.filter(x=>x.id.startsWith('lot-QAAUDIT'));console.log(l.map(x=>[x.id,x.status,x.currentRate,x.endsAt].join(' ')).join('\n'))
const r=await req('POST','/api/bids',{tok:b,body:{lotId:'lot-QAAUDIT-002',rate:9000}});console.log('post-close bid',r.status,r.json?.message)
const d=(await req('GET','/api/buyer/u-buyer-9',{tok:b})).json;console.log('delivery orders QA',JSON.stringify(d.deliveryOrders.filter(o=>o.lotId?.includes('QAAUDIT'))).slice(0,300));console.log('notifs',d.notifications.slice(0,4).map(n=>n.title))
