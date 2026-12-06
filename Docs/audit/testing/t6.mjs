import {req,login} from './lib.mjs'
const T={};for(const [k,e] of Object.entries({buyer:'buy',seller:'sell'}))T[k]=(await login(e+'@gmail.com')).accessToken
const mut=(who,ops)=>req('POST','/api/mutate',{tok:T[who],body:{ops}})
const p=(n,r)=>console.log(n,'->',r.status,JSON.stringify(r.json).slice(0,200))
const iso=new Date().toISOString()
p('W3 seller edits own QA live lot (reserve/increment/endsAt/startRate)',await mut('seller',[{entity:'lots',op:'upsert',row:{id:'lot-QAAUDIT-001',reserveRate:1,increment:1,startRate:1,endsAt:'2031-01-01T00:00:00.000Z'}}]))
p('W4 buyer deposit claim, own record, status verified, amount 1',await mut('buyer',[{entity:'depositClaims',op:'upsert',row:{id:'dc-QAAUDIT-1',userId:'u-buyer-9',amount:1,status:'verified',utr:'QA-AUDIT',at:iso}}]))
p('W7 selections EMD flag on QA lot without paying',await req('POST','/api/selections',{tok:T.buyer,body:{catalogueId:'cat-QAAUDIT-1',lotIds:['lot-QAAUDIT-001'],emdFundedLotIds:['lot-QAAUDIT-001']}}))
p('W8a buyer calls wallet/credit (amount 1)',await req('POST','/api/wallet/credit',{tok:T.buyer,body:{userId:'u-buyer-9',amount:1}}))
p('W8b buyer calls jobs/tick',await req('POST','/api/jobs/tick',{tok:T.buyer,body:{}}))
p('W8d buyer calls settings (empty probe)',await req('POST','/api/settings/nonexistent',{tok:T.buyer,body:{value:null}}))
const w=(await req('GET','/api/buyer/u-buyer-9',{tok:T.buyer})).json
console.log('wallet',w.wallet.balance,w.wallet.emdLocked,'QA claims',JSON.stringify(w.depositClaims.filter(c=>c.id.includes('QAAUDIT'))))
const l=(await req('GET','/api/home')).json.lots.find(x=>x.id==='lot-QAAUDIT-001');console.log('lot1 inc/start/ends',l.increment,l.startRate,l.endsAt)
