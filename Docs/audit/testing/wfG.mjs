import {req,login} from './lib.mjs'
const t=(await login('finance@gmail.com',process.env.FB_DEMO_PW)).accessToken
const row=n=>({id:'inv-QADUP-'+n,number:'FB/INV/26/1658',kind:'buyer_invoice',partyId:'u-buyer-1',catalogueId:'cat-8',issuedAt:new Date().toISOString(),issuedBy:'u-fin-3',taxable:1,gst:0,tcs:0,total:1,status:'issued'})
for(const n of [1,2]){const r=await req('POST','/api/mutate',{tok:t,body:{ops:[{entity:'invoices',op:'upsert',row:row(n)}]}});console.log('dup number',n,r.status,JSON.stringify(r.json).slice(0,140))}
