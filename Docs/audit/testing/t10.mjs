import {req,login,H} from './lib.mjs'
const s=(await login('sell@gmail.com')).accessToken
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64')
const up=async(q,body=png,name='qa-audit.png')=>{const r=await fetch(H+'/api/uploads?'+q,{method:'POST',headers:{authorization:'Bearer '+s,'content-type':'image/png','x-filename':name},body});return {status:r.status,json:await r.json()}}
let r=await up('kind=lot_photo&entityType=lot&entityId=lot-QAAUDIT-001');console.log('own QA lot',r.status,JSON.stringify(r.json).slice(0,120))
r=await up('kind=lot_photo&entityType=lot&entityId=lot-061');console.log('ANOTHER seller lot-061',r.status,JSON.stringify(r.json).slice(0,120));const id=r.json.id
const l=await req('GET','/api/uploads?entityType=lot&entityId=lot-061');console.log('public list lot-061 shows',JSON.stringify(l.json).slice(0,150))
if(id){const d=await req('DELETE','/api/uploads/'+id,{tok:s});console.log('cleanup',d.status)}
r=await up('kind=lot_photo&entityType=lot&entityId=lot-QAAUDIT-001',Buffer.from('<html><script>alert(1)</script></html>'),'x.html');console.log('html disguised as png',r.status,r.json.message)
r=await up('kind=kyc&entityType=user&entityId=u-seller-8',Buffer.from('%PDF-1.4 QA-AUDIT'),'../../etc/passwd.pdf');console.log('pdf traversal name',r.status,JSON.stringify(r.json).slice(0,160))
