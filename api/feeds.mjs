import {get} from 'node:https'
import {isIPv4,isIP} from 'node:net'
import {readFileSync,existsSync} from 'node:fs'
export function download({url,ip,raw=false}){
 const u=new URL(url)
 if(u.protocol!=='https:'||u.port||u.username||u.password||isIP(u.hostname)||u.hostname.includes(':')||!isIPv4(ip)||/^(0|10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.(0|168|88)|100\.(6[4-9]|[78]\d|9\d|1[01]\d|12[0-7])|198\.(1[89]|51)|203\.0\.113|22[4-9]|2[3-5]\d)\./.test(ip))throw Error('invalid source')
 return new Promise((resolve,reject)=>{
 const req=get(u,{agent:false,family:4,lookup:(_,opts,cb)=>cb(null,ip,4),signal:AbortSignal.timeout(10000)},r=>{
 r.on('error',reject)
 if(r.statusCode!==200){r.destroy();return reject(Error('HTTP '+r.statusCode))}
 let size=0,chunks=[]
 r.on('data',c=>{size+=c.length;if(size>(raw?2097152:524288))r.destroy(Error('too large'));else chunks.push(c)})
 r.on('end',()=>{try{resolve(raw?Buffer.concat(chunks):JSON.parse(Buffer.concat(chunks)))}catch(e){reject(e)}})
 })
 req.on('error',reject)
 })
}
export function syncFeeds(dir,all,save,log=()=>{}){
 async function tick(){
 try{
 const f=dir+'/feeds.json'
 if(existsSync(f))for(const source of JSON.parse(readFileSync(f,'utf8'))){
 try{
 const active=()=>all("select id from shops where id=? and status='已通过' and demo=0",source.shop).length
 if(!active())continue
 const data=await download(source)
 if(!active())continue
 for(const item of source.items){
 const price=item.path.reduce((v,k)=>Object.hasOwn(v,k)?v[k]:undefined,data)
 save(source.shop,{...item,price},{auto:true})
 }
 log('JSON #'+source.shop,'成功')
 }catch(e){log('JSON #'+source.shop,e.name==='AbortError'?'请求超时':'来源或字段异常')}
 }
 }catch{console.error('请检查 feeds.json')}
 setTimeout(tick,Math.max(5,Number(process.env.INTERVAL_MIN)||360)*60000).unref()
 }
 tick()
}
