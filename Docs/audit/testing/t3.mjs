import {req,login} from './lib.mjs'
const a=(await login('auction@gmail.com')).accessToken
const now=Date.now(), iso=ms=>new Date(ms).toISOString()
const cat={id:'cat-QAAUDIT-1',code:'QA-AUDIT-1',title:'QA-AUDIT catalogue',sellerId:'u-seller-8',type:'forward',status:'live',startsAt:iso(now-600000),endsAt:iso(now+1800000),emdDeadline:iso(now-3600000),emdOpensAt:iso(now-86400000*5),inspectionFrom:iso(now-86400000),inspectionTo:iso(now-3600000),inspectionHours:'10-5',yardName:'QA Yard',yardAddress:'QA',region:'Karnataka',antiSnipeMinutes:2,bidValidityDays:7,description:'QA-AUDIT'}
const lot=(n,over={})=>({id:'lot-QAAUDIT-00'+n,lotNo:'QA-LOT-'+n,catalogueId:cat.id,sellerId:'u-seller-8',metal:'HMS',category:'ferrous',grade:'HMS 1&2',indicativeQty:10,uom:'MT',yard:'QA Yard',description:'QA-AUDIT',startRate:1000,increment:50,reserveRate:1500,preBidEmd:100,hazardous:false,status:'live',currentRate:null,leadingBidderId:null,bidCount:0,endsAt:iso(now+1500000),extensions:0,saleBasis:'as-is-where-is',knownSeller:false,inspectionWaived:false,overrides:[],...over})
let r=await req('POST','/api/mutate',{tok:a,body:{ops:[{entity:'catalogues',op:'upsert',row:cat},{entity:'lots',op:'upsert',row:lot(1)},{entity:'lots',op:'upsert',row:lot(2,{endsAt:iso(now+60000)})}]}})
console.log(r.status,JSON.stringify(r.json))
