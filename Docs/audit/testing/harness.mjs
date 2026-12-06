import { createRequire } from 'node:module'
const require=createRequire('C:/Users/91807/.claude/skills/gstack/')
export const { chromium } = require('playwright-core')
export const H=process.env.H||'https://ferrobid.famysys.com'
export const launch=()=>chromium.launch({channel:'msedge',headless:true})
export const newCtx=(b,o={})=>b.newContext({viewport:{width:1366,height:850},...o})
