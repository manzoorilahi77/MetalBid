import { createRequire } from 'node:module'
const require=createRequire('C:/Users/91807/.claude/skills/gstack/')
const { chromium } = require('playwright-core')
const b=await chromium.launch({channel:'msedge',headless:true})
const p=await b.newPage(); const errs=[]
p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,150))})
await p.goto('https://ferrobid.famysys.com/home/auth',{waitUntil:'networkidle'})
console.log(await p.title(), p.url())
console.log((await p.locator('button').allInnerTexts()).slice(0,30).join(' | '))
console.log('console errors',errs)
await p.screenshot({path:'auth.png'})
await b.close()
