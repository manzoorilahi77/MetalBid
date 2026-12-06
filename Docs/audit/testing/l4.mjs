import {req,login} from './lib.mjs'
const h=(await req('GET','/api/home')).json
const now=Date.now()
const cats=h.catalogues.map(c=>c.id+':'+c.status+':'+c.endsAt)
console.log(cats.join('\n'))
console.log(h.lots.filter(l=>l.status==='live').length,'live lots',h.lots.slice(0,2).map(l=>JSON.stringify(l).slice(0,300)))
