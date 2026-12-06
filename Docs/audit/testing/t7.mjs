import {req,login} from './lib.mjs'
const f=(await login('finance@gmail.com')).accessToken, b=(await login('buy@gmail.com')).accessToken
const iso=new Date().toISOString()
const row={id:'dc-QAAUDIT-2',userId:'u-buyer-9',amount:1,utr:'QA-AUDIT',at:iso}
let r=await req('POST','/api/mutate',{tok:f,body:{ops:[{entity:'depositClaims',op:'upsert',row}]}});console.log('finance, no status',r.status,JSON.stringify(r.json).slice(0,100))
r=await req('POST','/api/mutate',{tok:f,body:{ops:[{entity:'depositClaims',op:'upsert',row:{...row,status:'pending'}}]}});console.log('finance, status pending',r.status,JSON.stringify(r.json).slice(0,100))
r=await req('POST','/api/mutate',{tok:b,body:{ops:[{entity:'depositClaims',op:'upsert',row:{...row,id:'dc-QAAUDIT-3',status:'pending'}}]}});console.log('buyer, status pending',r.status,JSON.stringify(r.json).slice(0,100))
