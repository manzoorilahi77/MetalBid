import {req,login,sleep} from './lib.mjs'
const T={};for(const [k,e] of Object.entries({buyer:'buy',seller:'sell',finance:'finance',ceo:'ceo',sub:'sub',exec:'executive'})){T[k]=(await login(e+'@gmail.com')).accessToken}
const mut=(who,ops)=>req('POST','/api/mutate',{tok:T[who],body:{ops}})
const p=(n,r)=>console.log(n,'->',r.status,JSON.stringify(r.json).slice(0,260))
const iso=new Date().toISOString()
p('J1 buyer forges audit w/ severity',await mut('buyer',[{entity:'auditEvents',op:'upsert',row:{id:'ae-QA-forge-2',at:iso,actorId:'u-ceo-1',actorName:'Forged CEO',actorRole:'ceo',action:'FORGED by QA',severity:'info',entity:'lots',entityId:'lot-1',detail:'qa'}}]))
p('J2 buyer notification to ceo with <script>',await mut('buyer',[{entity:'notifications',op:'upsert',row:{id:'n-QA-xss-1',userId:'u-ceo-1',title:'<img src=x onerror=alert(1)>',body:'<script>alert(1)</script>',createdAt:iso,read:false,type:'info'}}]))
const b0=(await req('GET','/api/buyer/u-buyer-9',{tok:T.buyer})).json.wallet
console.log('wallet before',b0.balance,b0.emdLocked)
p('J3 finance credit 1',await req('POST','/api/wallet/credit',{tok:T.finance,body:{userId:'u-buyer-9',amount:1,ref:'QA-idem-1'}}))
p('J4 finance credit same ref again (idempotency)',await req('POST','/api/wallet/credit',{tok:T.finance,body:{userId:'u-buyer-9',amount:1,ref:'QA-idem-1'}}))
p('J5 finance credit 1e12',await req('POST','/api/wallet/credit',{tok:T.finance,body:{userId:'u-buyer-9',amount:1e12}}))
p('J6 finance credit 0.001',await req('POST','/api/wallet/credit',{tok:T.finance,body:{userId:'u-buyer-9',amount:0.001}}))
p('J7 finance credit string',await req('POST','/api/wallet/credit',{tok:T.finance,body:{userId:'u-buyer-9',amount:'5abc'}}))
const b1=(await req('GET','/api/buyer/u-buyer-9',{tok:T.buyer})).json.wallet
console.log('wallet after',b1.balance,b1.emdLocked)
// uploads anon
p('J8 anon uploads list lot',await req('GET','/api/uploads?entityType=lot&entityId=lot-1'))
p('J9 anon uploads kyc entity',await req('GET','/api/uploads?entityType=user&entityId=u-seller-8'))
p('J9b anon uploads depositClaim',await req('GET','/api/uploads?entityType=depositClaim&entityId=dc-1'))
// login lockout
let codes=[];for(let i=0;i<15;i++){const r=await req('POST','/api/auth/login',{body:{email:'buy@gmail.com',password:'wrong'+i}});codes.push(r.status)}
console.log('J10 15 bad logins',codes.join(','))
const ok=await req('POST','/api/auth/login',{body:{email:'buy@gmail.com',password:process.env.FB_DEMO_PW}});console.log('J11 good login after bad',ok.status,JSON.stringify(ok.json).slice(0,100))
// refresh reuse + logout revocation
await sleep(1000)
const fresh=await fetch('http://localhost:4100/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'sell@gmail.com',password:process.env.FB_DEMO_PW})});
const fj=await fresh.json();console.log('login sell',fresh.status,Object.keys(fj),fresh.headers.get('set-cookie')?.slice(0,160))
