import {req,login} from './lib.mjs'
const a=await login('buy@gmail.com'); console.log('login keys',Object.keys(a), 'user' in a? JSON.stringify(a.user).slice(0,250):'')
const r1=await req('POST','/api/auth/refresh',{body:{refreshToken:a.refreshToken}}); console.log('refresh1',r1.status,Object.keys(r1.json))
const r2=await req('POST','/api/auth/refresh',{body:{refreshToken:a.refreshToken}}); console.log('refresh old again (reuse)',r2.status,JSON.stringify(r2.json).slice(0,100))
const r3=await req('POST','/api/auth/refresh',{body:{refreshToken:r1.json.refreshToken}}); console.log('refresh new after reuse-detection',r3.status,JSON.stringify(r3.json).slice(0,100))
const b=await login('buy@gmail.com')
await req('POST','/api/auth/logout',{tok:b.accessToken,body:{refreshToken:b.refreshToken}})
console.log('access after logout',(await req('GET','/api/auth/me',{tok:b.accessToken})).status)
console.log('refresh after logout',(await req('POST','/api/auth/refresh',{body:{refreshToken:b.refreshToken}})).status)
// bad logins
for (const [e,p] of [['buy@gmail.com','wrong'],['nobody@x.com','x'],['','' ],["' OR 1=1--",'x']]) {const r=await req('POST','/api/auth/login',{body:{email:e,password:p}});console.log('login',JSON.stringify(e),r.status,r.json?.error,r.json?.message?.slice(0,60))}
// jwt tamper: alg none
const t=a.accessToken.split('.');const none=Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')+'.'+t[1]+'.'
console.log('alg none',(await req('GET','/api/auth/me',{tok:none})).status)
const pl=JSON.parse(Buffer.from(t[1],'base64url'));pl.role='super_admin';pl.sub='u-super-1'
const forged=t[0]+'.'+Buffer.from(JSON.stringify(pl)).toString('base64url')+'.'+t[2]
console.log('forged payload old sig',(await req('GET','/api/admin',{tok:forged})).status)
console.log('weak password change check (policy) skipped')
