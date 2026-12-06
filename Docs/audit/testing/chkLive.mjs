import {req,login} from './lib.mjs'
const l=await login('finance@gmail.com',process.env.FB_DEMO_PW);const tok=l.accessToken
const r=await req('GET','/api/finance',{tok});console.log(r.status,JSON.stringify(r.json?.financeConfig))
