import fs from 'node:fs'
for(const r of process.argv.slice(2)){
 let o;try{o=JSON.parse(fs.readFileSync(`ui/${r}.json`))}catch{console.log(r,'none');continue}
 let nb=0,dead=0,errs=0,bad=0;const issues=[]
 for(const x of o){for(const b of x.buttons){nb++;if(!b.changed&&b.res==='ok'){dead++}
  if(b.errs.length){errs++;issues.push(`ERR ${x.route} [${b.txt}] ${b.errs[0]}`)}
  if(b.bad.length){bad++;issues.push(`API ${x.route} [${b.txt}] ${b.bad.join(';')}`)}}
  if(x.error)issues.push('ROUTEERR '+x.route+' '+x.error)}
 console.log(`## ${r}: routes ${o.length} buttons ${nb} noEffect ${dead} withConsoleErr ${errs} withApiErr ${bad}`)
 console.log([...new Set(issues)].slice(0,25).join('\n'))
}
