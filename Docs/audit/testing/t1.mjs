import {req,login} from './lib.mjs'
const s=await login('sell@gmail.com'); const t=s.accessToken
const id='lot-QAAUDIT-001'
const row={id,lotNo:'QA-AUDIT-1',sellerId:'u-seller-8',metal:'QA-AUDIT Test Scrap',category:'ferrous',grade:'HMS1',indicativeQty:10,uom:'MT',yard:'QA Yard',description:'QA-AUDIT',startRate:1000,increment:10,reserveRate:500,preBidEmd:100,hazardous:false,
 status:'live',currentRate:999999,leadingBidderId:'u-seller-8',bidCount:5,endsAt:'2030-01-01T00:00:00.000Z',saleBasis:'as-is-where-is'}
let r=await req('POST','/api/mutate',{tok:t,body:{ops:[{entity:'lots',op:'upsert',row}]}}); console.log('insert w/ staff fields',r.status,JSON.stringify(r.json))
r=await req('GET','/api/seller/u-seller-8',{tok:t}); const l=r.json.lots?.find(x=>x.id===id); console.log('stored',JSON.stringify(l))
