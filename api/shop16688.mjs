import {spawn} from 'node:child_process'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {link} from './import.mjs'
const wait=n=>new Promise(r=>setTimeout(r,n))
let active=false
export async function shopPreview(url){
 if(active||!/^https:\/\/www\.16688\.com\.cn\/shop\/S\d+\/?$/.test(url))throw Error('invalid shop or busy')
 active=true
 try{return await render(url)}finally{active=false}
}
async function render(url){
 const dir=await mkdtemp(join(tmpdir(),'shop-preview-'))
 const edge=spawn(process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 ['--headless','--no-first-run','--disable-gpu','--user-data-dir='+dir,'--remote-debugging-port=0','about:blank'],{windowsHide:true,stdio:'ignore'})
 let failure,ws,seq=0,requestId,categoriesId
 edge.on('error',e=>failure=e)
 const callbacks=new Map()
 const send=(method,params={})=>new Promise((resolve,reject)=>{
 const id=++seq
 const timer=setTimeout(()=>reject(Error('timeout')),12000)
 callbacks.set(id,m=>{clearTimeout(timer);callbacks.delete(id);m.error?reject(Error(method)):resolve(m.result)})
 ws.send(JSON.stringify({method,params,id}))
 })
 try{
 for(let i=0;i<100&&!ws;i++){
 if(failure)throw failure
 await wait(200)
 try{
 const port=parseInt(await readFile(join(dir,'DevToolsActivePort'),'utf8'))
 const pages=await (await fetch('http://127.0.0.1:'+port+'/json',{signal:AbortSignal.timeout(1000)})).json()
 const page=pages.find(p=>p.type==='page'&&p.url==='about:blank')
 if(page)ws=new WebSocket(page.webSocketDebuggerUrl)
 }catch{}
 }
 if(!ws)throw Error('Edge unavailable')
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;if(ws.readyState===1)resolve()})
 ws.onmessage=e=>{
 const m=JSON.parse(e.data)
 callbacks.get(m.id)?.(m)
 if(m.method==='Network.responseReceived'){
 const {response,requestId:id}=m.params
 if(response.url==='https://www.16688.com.cn/shopApi/goods/list')requestId=id
 if(response.url==='https://www.16688.com.cn/shopApi/goodsCategory/list')categoriesId=id
 }
 }
 await send('Network.enable')
 await send('Page.navigate',{url})
 const body=async id=>{
 const r=await send('Network.getResponseBody',{requestId:id})
 const data=JSON.parse(r.base64Encoded?Buffer.from(r.body,'base64').toString():r.body).data
 return data.list||data
 }
 for(let i=0;i<75;i++){
 await wait(400)
 if(!requestId)continue
 const {result}=await send('Runtime.evaluate',{expression:"({url:location.href,name:document.querySelector('.profile-name')?.textContent,cards:Array.from(document.querySelectorAll('.product-card'),el=>[el.querySelector('.product-title')?.textContent,el.querySelector('.product-price')?.textContent,el.innerText.includes('缺货')])})",returnByValue:true})
 const page=result.value
 if(!page?.cards[0]?.[0]||page.url!==url)continue
 const items=await body(requestId)
 if(items.length!==page.cards.length)continue
 const categories=await body(categoriesId).catch(()=>[])
 const labels=new Map((Array.isArray(categories)?categories:[]).map(x=>[x.goods_category_no||x.category_no,x.name||x.goods_category_name]))
 const products=items.map((item,index)=>{
 const [name,text,sold]=page.cards[index]
 const price=Number(text?.replace(/[¥￥,\s]/g,''))
 if(!/^G\d+$/.test(item.goods_no)||name.trim()!==item.name.trim())throw Error('unexpected product')
 const available=!sold&&item.stock_available_quantity>0&&price>0&&price===Number(item.price)
 return {model:name.trim(),source:'https://www.16688.com.cn/goods/'+item.goods_no,
 description:String(item.description||'').replace(/<[^<>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/[\s\p{Cc}\p{Cf}]+/gu,' ').trim().slice(0,600),
 image:link(item.image),price:available?price:'',listed:price,sold,
 hint:[labels.get(item.goods_category_no)||item.goods_category_no,text,sold?'缺货':available?'':'库存或价格待核实'].filter(Boolean).join(' · ')}
 })
 return {products,links:[],shopName:page.name,shopId:url.split('/')[4]}
 }
 throw Error('no products')
 }finally{
 if(ws?.readyState===1)ws.send(JSON.stringify({id:++seq,method:'Browser.close'}))
 ws?.close()
 await wait(1200)
 if(edge.exitCode===null)edge.kill()
 await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{})
 }
}
