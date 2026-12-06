import {launch,actor} from './wf.mjs'
const b=await launch()
for(const [role,path] of [['ceo','/ceo'],['finance_admin','/finance'],['exec_manager','/exec'],['auction_manager','/auction'],['sub_admin','/sub']]){
 const a=await actor(b,role);await a.goto(path);await a.p.waitForTimeout(3000)
 console.log('=====',role,path);console.log((await a.p.innerText('main')).replace(/\s+/g,' ').slice(0,900))
}
await b.close()
