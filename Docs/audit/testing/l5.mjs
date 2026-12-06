import {req,login} from './lib.mjs'
const T={};for(const [k,e] of Object.entries({buyer:'buy',seller:'sell',sub:'sub',auction:'auction',ceo:'ceo'})){T[k]=(await login(e+'@gmail.com')).accessToken}
const mut=(who,ops)=>req('POST','/api/mutate',{tok:T[who],body:{ops}})
const p=(n,r)=>console.log(n,'->',r.status,JSON.stringify(r.json).slice(0,240))
// N-10: sub_admin promotes buyer2-ish test user? use u-field-3 (local only)
p('K1 sub sets u-field-3 role=super_admin',await mut('sub',[{entity:'users',op:'upsert',row:{id:'u-field-3',role:'super_admin'}}]))
const me=await login('field@gmail.com');console.log('field login role after',me.user?.role)
// FB-003 mint: selection emd flag then scheduler release -> check later
const w0=(await req('GET','/api/buyer/u-buyer-9',{tok:T.buyer})).json.wallet
p('K2 selection with emd flag on cat-13 lot-138 (upcoming)',await req('POST','/api/selections',{tok:T.buyer,body:{catalogueId:'cat-13',lotIds:['lot-138'],emdFundedLotIds:['lot-138']}}))
// N-9 pause ignored: bid on paused? skip. N-3 delete: buyer deletes own selection / watchlist
const lot=(await req('GET','/api/home')).json.lots.find(l=>l.catalogueId==='cat-5'&&l.status==='live')
console.log('lot',lot?.id,lot?.currentRate,lot?.increment,lot?.reserveRate)
// FB-001 variants on cat-5 lot: ceo bid, seller bid own lot? (seller of lot)
for(const who of ['ceo','sub','auction','seller']){p('K3 bid by '+who,await req('POST','/api/bids',{tok:T[who],body:{lotId:lot.id,rate:(lot.currentRate||lot.startRate)+lot.increment*(who==='ceo'?1:who==='sub'?2:who==='auction'?3:4)}}))}
p('K4 buyer bids with no EMD funded',await req('POST','/api/bids',{tok:T.buyer,body:{lotId:lot.id,rate:(lot.currentRate||lot.startRate)+lot.increment*10}}))
p('K5 rate=1e15',await req('POST','/api/bids',{tok:T.buyer,body:{lotId:lot.id,rate:1e15}}))
p('K6 rate null',await req('POST','/api/bids',{tok:T.buyer,body:{lotId:lot.id,rate:null}}))
p('K7 rate -5',await req('POST','/api/bids',{tok:T.buyer,body:{lotId:lot.id,rate:-5}}))
p('K8 rate string',await req('POST','/api/bids',{tok:T.buyer,body:{lotId:lot.id,rate:'abc'}}))
p('K9 lot seller edits reserve',await mut('seller',[{entity:'lots',op:'upsert',row:{id:lot.id,reserveRate:1}}]))
