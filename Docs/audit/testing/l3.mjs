import http from 'node:http'
let open=0,err=0
const N=400
const agents=[]
for(let i=0;i<N;i++){http.get('http://localhost:4100/api/stream',res=>{open++;res.on('data',()=>{});},).on('error',()=>err++)}
await new Promise(r=>setTimeout(r,5000))
console.log('open',open,'err',err)
const t=Date.now();const r=await fetch('http://localhost:4100/api/health');console.log('health during',r.status,Date.now()-t,'ms',await r.text())
process.exit(0)
