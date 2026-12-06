// FB-067 accessibility gate: axe-core on the same 20 pages x 3 viewports as resp.mjs (60 checks).
// Usage: H=http://127.0.0.1:5173 node axe.mjs <label>     (writes results/axe-<label>.json)
// axe comes from the frontend's devDependency @axe-core/playwright; the browser driver is the same
// playwright-core the other scripts use.
import { createRequire } from 'node:module'
import { launch, actor, H } from './wf.mjs'
import fs from 'node:fs'
const FE = createRequire('S:/FamySys/MetalBid/prototype_v2/ferrobid/')
const AxeBuilder = FE('@axe-core/playwright').default ?? FE('@axe-core/playwright').AxeBuilder
const label = process.argv[2] || 'run'
const sets = { guest: ['/home', '/home/marketplace', '/home/auth', '/home/catalogue/cat-5'], buyer: ['/buyer', '/buyermarketplace', '/buyer/wallet', '/bidding/cat-5'], seller: ['/seller', '/seller/create-lot', '/seller/lots'], finance_admin: ['/finance', '/finance/deposits'], ceo: ['/ceo', '/ceo/approvals'], auction_manager: ['/auction', '/auction/schedule'], exec_manager: ['/exec'], sub_admin: ['/sub'], field_exec: ['/field'] }
const vps = [[375, 812], [768, 1024], [1280, 800]]
const only = process.env.ROLES ? process.env.ROLES.split(',') : null
const b = await launch()
const out = []
for (const [role, paths] of Object.entries(sets)) {
  if (only && !only.includes(role)) continue
  const a = role === 'guest' ? null : await actor(b, role)
  const p = a ? a.p : await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  for (const path of paths) for (const [w, h] of vps) {
    await p.setViewportSize({ width: w, height: h })
    await p.goto(H + '/#' + path, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2200)
    const res = await new AxeBuilder({ page: p }).analyze()
    const geo = await p.evaluate(() => { const d = document.documentElement; return { overflowX: d.scrollWidth > d.clientWidth + 2, sw: d.scrollWidth, h1: document.querySelectorAll('h1').length, main: !!document.querySelector('main,[role=main]') } })
    out.push({ role, path, w, ...geo, violations: res.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(' ').slice(0, 90) })) })
  }
  await p.context().close()
}
fs.writeFileSync(`results/axe-${label}.json`, JSON.stringify(out, null, 1))
const tally = {}
for (const r of out) for (const v of r.violations) { const k = `${v.impact}:${v.id}`; tally[k] = (tally[k] || 0) + 1 }
const count = imp => out.reduce((s, r) => s + r.violations.filter(v => v.impact === imp).length, 0)
console.log('checks', out.length, 'critical', count('critical'), 'serious', count('serious'), 'moderate', count('moderate'), 'minor', count('minor'))
console.log('overflow', out.filter(r => r.overflowX).map(r => `${r.role}${r.path}@${r.w}(${r.sw})`).join(' '))
console.log('no h1 / no main', out.filter(r => r.w === 1280 && (r.h1 !== 1 || !r.main)).map(r => `${r.role}${r.path}:h1=${r.h1},main=${r.main}`).join(' '))
console.log(Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} x${n}`).join('\n'))
await b.close()
