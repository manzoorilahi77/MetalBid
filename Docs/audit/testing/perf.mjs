import {req,login,H} from './lib.mjs'
const t=(await login('buy@gmail.com',process.env.FB_DEMO_PW)).accessToken
const pct=(a,p)=>a.sort((x,y)=>x-y)[Math.floor(a.length*p)]
async function run(name,n,conc,fn){const lat=[];let i=0,ok=0,codes={};await Promise.all(Array.from({length:conc},async()=>{while(i<n){i++;const s=performance.now();const r=await fn();lat.push(performance.now()-s);codes[r.status]=(codes[r.status]||0)+1}}));console.log(name,'n',n,'conc',conc,'p50',pct(lat,.5).toFixed(0),'p95',pct(lat,.95).toFixed(0),'max',Math.max(...lat).toFixed(0),'ms',JSON.stringify(codes))}
await run('GET /api/home',150,10,()=>req('GET','/api/home'))
await run('GET /api/buyer',60,6,()=>req('GET','/api/buyer/u-buyer-9',{tok:t}))
const tf=(await login('finance@gmail.com',process.env.FB_DEMO_PW)).accessToken
await run('GET /api/finance (large payload)',20,4,async()=>{const r=await req('GET','/api/finance',{tok:tf});return r})
const r=await req('GET','/api/finance',{tok:tf});console.log('finance payload bytes',JSON.stringify(r.json).length)
const r2=await req('GET','/api/auction',{tok:(await login('auction@gmail.com',process.env.FB_DEMO_PW)).accessToken});console.log('auction payload bytes',JSON.stringify(r2.json).length)
console.log('home bytes',JSON.stringify((await req('GET','/api/home')).json).length)
