import {req,login} from './lib.mjs'
const t=(await login('sell@gmail.com')).accessToken
const id='lot-QAAUDIT-002'
const row={id,lotNo:'UNL-QA02',catalogueId:null,sellerId:'u-seller-8',metal:'QA-AUDIT Scrap',category:'ferrous',grade:'HMS1',indicativeQty:10,uom:'MT',yard:'QA Yard',description:'QA-AUDIT',startRate:1000,increment:10,reserveRate:900,preBidEmd:100,hazardous:false,status:'pending_inspection',currentRate:null,leadingBidderId:null,bidCount:0,endsAt:null,extensions:0,resultH1Rate:null,saleBasis:'as-is-where-is',knownSeller:false,inspectionReportId:null,inspectionWaived:false,overrides:[]}
const r=await req('POST','/api/mutate',{tok:t,body:{ops:[{entity:'lots',op:'upsert',row}]}}); console.log(r.status,JSON.stringify(r.json))
const g=await req('GET','/api/seller/u-seller-8',{tok:t}); console.log(JSON.stringify(g.json.lots?.find(x=>x.id===id)))
