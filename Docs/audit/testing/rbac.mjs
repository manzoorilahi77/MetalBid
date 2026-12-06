const H='https://ferrobid.famysys.com'
const roles={buyer:'buy',seller:'sell',field_exec:'field',exec_manager:'executive',auction_manager:'auction',finance_admin:'finance',sub_admin:'sub',ceo:'ceo'}
const tok={}, uid={}
for(const [r,e] of Object.entries(roles)){
  const x=await (await fetch(H+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:e+'@gmail.com',password:process.env.FB_DEMO_PW})})).json()
  tok[r]=x.accessToken; uid[r]=JSON.parse(Buffer.from(x.accessToken.split('.')[1],'base64')).sub
}
// break-glass
const bg=await fetch(H+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'super@gmail.com',password:process.env.FB_BG_PW})})
const bgj=await bg.json().catch(()=>({}));console.log('break-glass login',bg.status,bgj.accessToken?'OK':JSON.stringify(bgj).slice(0,120))
if(bgj.accessToken){tok.super_admin=bgj.accessToken;uid.super_admin=JSON.parse(Buffer.from(bgj.accessToken.split('.')[1],'base64')).sub}
console.log(uid)
const eps=['/api/home','/api/buyer/'+uid.buyer,'/api/buyer/'+uid.seller,'/api/seller/'+uid.seller,'/api/seller/'+uid.buyer,'/api/field/'+uid.field_exec,'/api/field/'+uid.buyer,'/api/exec','/api/auction','/api/finance','/api/sub','/api/admin','/api/ceo','/api/auth/me','/api/uploads','/api/cms/blocks','/api/cms/changes','/api/cms/sections','/api/stream-x']
const out={}
for(const ep of eps){
  const row={}
  for(const r of ['anon',...Object.keys(tok)]){
    let t;for(let i=0;i<4;i++){try{t=await fetch(H+ep,{headers:r==='anon'?{}:{authorization:'Bearer '+tok[r]}});break}catch(e){await new Promise(s=>setTimeout(s,1500));t={status:'ERR'}}}
    row[r]=t.status
  }
  out[ep]=row
}
console.table(out)
