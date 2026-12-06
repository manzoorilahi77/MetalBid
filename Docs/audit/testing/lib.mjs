export const H=process.env.H||'https://ferrobid.famysys.com'
export const PW=process.env.FB_DEMO_PW
export const sleep=ms=>new Promise(r=>setTimeout(r,ms))
export async function req(method,path,{tok,body}={}){
  for(let i=0;i<4;i++){try{
    const r=await fetch(H+path,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(tok?{authorization:'Bearer '+tok}:{})},body:body?JSON.stringify(body):undefined})
    let j;const t=await r.text();try{j=JSON.parse(t)}catch{j=t}
    return {status:r.status,json:j,headers:r.headers}
  }catch(e){await sleep(1500)}}
  return {status:'ERR'}
}
export async function login(email,pw=PW){const r=await req('POST','/api/auth/login',{body:{email,password:pw}});return r.json}
export const decode=t=>JSON.parse(Buffer.from(t.split('.')[1],'base64'))
