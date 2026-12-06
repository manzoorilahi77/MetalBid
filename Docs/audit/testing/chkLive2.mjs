import {req,login} from './lib.mjs'
for(const e of ['finance@gmail.com','ceo@gmail.com']){const l=await login(e,process.env.FB_DEMO_PW);const r=await req('GET',e.startsWith('fin')?'/api/finance':'/api/ceo',{tok:l.accessToken});const lots=r.json?.lots||[];console.log(e,r.status,lots.length,'reserveRate present:',lots.filter(x=>x.reserveRate!=null).length)}
