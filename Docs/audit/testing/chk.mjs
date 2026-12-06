import {req,login} from './lib.mjs'
const pw=process.env.FB_DEMO_PW
for(const [e] of [['sub@gmail.com'],['auction@gmail.com'],['executive@gmail.com'],['finance@gmail.com'],['ceo@gmail.com']]){
 const l=await login(e,pw);if(!l.accessToken&&!l.token){console.log(e,'login fail',JSON.stringify(l).slice(0,100));continue}
 const tok=l.accessToken||l.token
 for(const p of ['/api/admin','/api/auction','/api/exec','/api/finance','/api/platform','/api/ceo']){
  const r=await req('GET',p,{tok});const has=r.json&&typeof r.json==='object'&&'ceoApprovals' in r.json
  console.log(e,p,r.status,has?('ceoApprovals:'+r.json.ceoApprovals.length):'')}
}
