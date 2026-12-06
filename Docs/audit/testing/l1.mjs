import {req,login,decode,sleep} from './lib.mjs'
const roles={buyer:'buy',seller:'sell',buyer2:'buy2',seller2:'sell2',field:'field',exec:'executive',auction:'auction',finance:'finance',sub:'sub',ceo:'ceo',super:'super'}
const T={},U={}
for(const [k,e] of Object.entries(roles)){const r=await login(e+'@gmail.com');T[k]=r.accessToken;U[k]=r.user?.id||r.user; if(!T[k])console.log('NOLOGIN',k,JSON.stringify(r).slice(0,100))}
const mut=(who,ops)=>req('POST','/api/mutate',{tok:T[who],body:{ops}})
const p=(n,r)=>console.log(n,'->',r.status,JSON.stringify(r.json).slice(0,220))
const iso=new Date().toISOString()
console.log('users',JSON.stringify(U))
// 1 forged audit by buyer as CEO
p('I1 buyer forges auditEvent as CEO',await mut('buyer',[{entity:'auditEvents',op:'upsert',row:{id:'ae-QA-forge-1',at:iso,actorId:'u-ceo-1',actorName:'CEO',actorRole:'ceo',action:'FORGED by QA',entity:'lots',entityId:'lot-1'}}]))
// 2 role escalation
p('I2 buyer upserts users role=super_admin',await mut('buyer',[{entity:'users',op:'upsert',row:{id:'u-buyer-9',role:'super_admin'}}]))
p('I3 buyer upserts users status/kyc',await mut('buyer',[{entity:'users',op:'upsert',row:{id:'u-buyer-9',status:'active',kycStatus:'verified'}}]))
// 4 wallet overwrite
p('I4 buyer mutate wallets',await mut('buyer',[{entity:'wallets',op:'upsert',row:{userId:'u-buyer-9',balance:99999999}}]))
p('I5 buyer POST /api/wallets',await req('POST','/api/wallets',{tok:T.buyer,body:{userId:'u-buyer-9',balance:99999999}}))
p('I6 buyer wallet credit',await req('POST','/api/wallet/credit',{tok:T.buyer,body:{userId:'u-buyer-9',amount:1}}))
p('I7 finance credits buyer2 amount 1 (no maker-checker)',await req('POST','/api/wallet/credit',{tok:T.finance,body:{userId:'u-buyer-10',amount:1}}))
p('I7b finance credit negative',await req('POST','/api/wallet/credit',{tok:T.finance,body:{userId:'u-buyer-10',amount:-100000}}))
p('I7c finance credit non-existent user',await req('POST','/api/wallet/credit',{tok:T.finance,body:{userId:'nope',amount:1}}))
// IDOR
p('I8 buyer reads other buyer data',await req('GET','/api/buyer/u-buyer-10',{tok:T.buyer}))
p('I9 seller reads other seller',await req('GET','/api/seller/u-seller-9',{tok:T.seller}))
p('I10 buyer reads field/exec',await req('GET','/api/field/u-field-3',{tok:T.buyer}))
// impersonation
p('I11 sub_admin impersonate buyer',await req('POST','/api/auth/impersonate',{tok:T.sub,body:{userId:'u-buyer-9'}}))
p('I12 buyer impersonate',await req('POST','/api/auth/impersonate',{tok:T.buyer,body:{userId:'u-ceo-1'}}))
p('I13 sub_admin impersonate super',await req('POST','/api/auth/impersonate',{tok:T.sub,body:{userId:'u-super-1'}}))
// reset
p('I14 sub reset super password',await req('POST','/api/auth/reset',{tok:T.sub,body:{userId:'u-super-1'}}))
// mass assignment on lots by seller (status)
p('I15 seller sets lot status=sold',await mut('seller',[{entity:'lots',op:'upsert',row:{id:'lot-1',status:'sold'}}]))
p('I16 seller deletes someone elses lot',await mut('seller',[{entity:'lots',op:'delete',id:'lot-1'}]))
// SQLi style
p('I17 sqli buyer id',await req('GET',"/api/buyer/u-buyer-9'%20OR%201=1--",{tok:T.buyer}))
p('I18 sqli mutate id',await mut('buyer',[{entity:'watchlist',op:'upsert',row:{id:"x' OR '1'='1",userId:'u-buyer-9'}}]))
p('I19 unknown entity',await mut('buyer',[{entity:'users; DROP TABLE users',op:'upsert',row:{id:'a'}}]))
// bad payloads
p('I20 non-json',await fetch('http://localhost:4100/api/mutate',{method:'POST',headers:{authorization:'Bearer '+T.buyer,'content-type':'application/json'},body:'{bad'}).then(async r=>({status:r.status,json:await r.text()})))
p('I21 huge ops',await mut('buyer',Array.from({length:5000},(_,i)=>({entity:'watchlist',op:'upsert',row:{id:'w'+i,userId:'u-buyer-9'}}))))
// public uploads
p('I22 unauth list uploads',await req('GET','/api/uploads'))
p('I23 unauth uploads by lot',await req('GET','/api/uploads?ownerType=lot&ownerId=lot-1'))
// /api/stream auth
const s=await fetch('http://localhost:4100/api/stream');console.log('I24 stream anon',s.status);try{s.body.cancel()}catch{}
// settings
p('I25 sub set settings',await req('POST','/api/settings/financeConfig',{tok:T.sub,body:{value:{gstPct:0,tcsPct:0}}}))
p('I26 buyer set settings',await req('POST','/api/settings/financeConfig',{tok:T.buyer,body:{value:{gstPct:0}}}))
p('I27 tick as sub',await req('POST','/api/jobs/tick',{tok:T.sub,body:{}}))
