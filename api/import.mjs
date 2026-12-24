import {lookup} from 'node:dns/promises'
import {isIP} from 'node:net'
import {download} from './feeds.mjs'

export function link(value,base){
 if(typeof value!=='string'||!value.trim()||value.length>1500)return ''
 try{
 const u=new URL(value,base)
 if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!isIP(u.hostname)&&/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)){
 u.hash=''
 return u.href
 }
 }catch{}
 return ''
}
export async function fetchPublic(url){
 const u=new URL(link(url))
 const {address}=await lookup(u.hostname,{family:4})
 return download({url:u.href,ip:address,raw:true})
}
export function imageType(b){
 if(b?.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return 'image/png'
 if(b?.subarray(0,3).toString('hex')==='ffd8ff')return 'image/jpeg'
 if(b?.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'image/webp'
 return ''
}
const clean=(s,n=600)=>typeof s==='string'?s.replace(/<[^<>]{0,500}>/g,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;/g,"'").replace(/&nbsp;/gi,' ').replace(/\s+/g,' ').trim().slice(0,n):''
const first=v=>Array.isArray(v)?v[0]:v
export function extract(html,url){
 const products=[],links=new Set(),meta=new Map()
 function walk(o,depth=0){
 if(!o||typeof o!=='object'||depth>12||products.length>=40)return
 if(Array.isArray(o)){for(const v of o.slice(0,100))walk(v,depth+1);return}
 const type=[o['@type']].flat()
 if(type.includes('Product')&&o.name){
 const offer=first(o.offers)||{},img=first(o.image)
 const amount=offer.price??offer.lowPrice
 const currency=clean(offer.priceCurrency,10)
 const exact=(!Array.isArray(o.offers)||o.offers.length===1)&&offer.price!=null&&!offer.highPrice
 products.push({model:clean(o.name,60),description:clean(o.description),image:link(img?.url||img?.contentUrl||img,url),source:link(o.url||offer.url,url)||url,
 price:exact&&currency==='CNY'&&Number(amount)>0?Number(amount):'',
 hint:amount!=null?(exact?'':'多规格 / 起价 ')+String(amount).slice(0,25)+' '+(currency||'币种未知'):'未识别价格'})
 }
 if(type.includes('ListItem')){
 const href=link(o.url||o.item?.url||o.item,url)
 if(href&&new URL(href).origin===new URL(url).origin)links.add(href)
 }
 for(const key of ['@graph','mainEntity','itemListElement','item','hasVariant'])walk(o[key],depth+1)
 }
 for(const m of html.matchAll(/<script\b([^>]{0,2000})>([\s\S]*?)<\/script\s*>/gi)){
 if(/ld\+json/i.test(m[1]))try{walk(JSON.parse(m[2]))}catch{}
 }
 for(const m of html.matchAll(/<(meta|a)\s+([^<>]{1,4000})>/gi)){
 const attrs=new Map()
 for(const a of m[2].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/g))attrs.set(a[1].toLowerCase(),clean(a[2]??a[3]??a[4],1500))
 if(attrs.has('content'))meta.set((attrs.get('property')||attrs.get('name')||'').toLowerCase(),attrs.get('content'))
 const href=link(attrs.get('href'),url)
 if(href&&links.size<40&&new URL(href).origin===new URL(url).origin&&/\/(products?|goods|item|detail|shop)\//i.test(href))links.add(href)
 }
 const title=meta.get('og:title')||html.match(/<title[^>]*>([^<]+)/i)?.[1]
 const amount=meta.get('product:price:amount'),currency=meta.get('product:price:currency')
 if(!products.length&&title)products.push({model:clean(title,60),source:url,price:currency==='CNY'&&Number(amount)>0?Number(amount):'',hint:'网页摘要，需核对是否为单品 '+(amount||'')+' '+(currency||''),description:'',image:''})
 if(products.length===1){
 products[0].description||=clean(meta.get('og:description')||meta.get('description'))
 products[0].image||=link(meta.get('og:image'),url)
 }
 return {products,links:[...links].filter(v=>v!==url).slice(0,40)}
}
