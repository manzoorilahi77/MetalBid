import {req} from './lib.mjs'
const c=[];for(let i=0;i<14;i++){const r=await req('POST','/api/auth/login',{body:{email:'qa-nonexistent-'+i+'@example.com',password:'wrongwrongwrong'}});c.push(r.status)}
console.log(c.join(','))
const r=await req('POST','/api/mutate',{tok:'x',body:{ops:[]}});console.log(r.status,JSON.stringify(r.json).slice(0,100))
