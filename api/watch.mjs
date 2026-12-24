import {shopPreview} from './shop16688.mjs'

export function verdict(item,watch){
 if(!item)return '未找到商品'
 if(item.sold)return '缺货'
 if(item.model!==watch.original)return '标题变更'
 if(!item.price)return '库存或价格待核实'
 if(Math.abs(item.price/watch.price-1)>0.5)return '价格异常'
 return '有货'
}

export function monitor(all,run,save,read=shopPreview,log=()=>{}){
 let running=false
 return async function poll(){
 if(running)return
 running=true
 try{
 const sql="select w.*,c.source,o.shop,o.model,o.category,o.kind,o.unit,o.price/1000000.0 price from watch w join offers o on o.id=w.offer join shops s on s.id=o.shop join content c on c.offer=o.id where s.status='已通过'"
 for(const store of new Set(all(sql).map(x=>x.store))){
 const before=all(sql+' and w.store=?',store)
 let items
 try{
 const result=await read('https://www.16688.com.cn/shop/'+store)
 items=new Map(result.products.map(p=>[p.source,p]))
 }catch{}
 for(const w of before){
 if(!all('select 1 from watch where offer=? and store=? and checked=?',w.offer,store,w.checked).length)continue
 let locked=false
 try{locked=!!all('select locked from offer_locks where offer=?',w.offer)[0]?.locked}catch{}
 if(locked){
 log(store+' #'+w.offer,'已人工锁定跳过')
 continue
 }
 const item=items?.get(w.source)
 let state=items?verdict(item,w):'读取失败'
 if(state==='有货'){
 try{save(w.shop,{...w,price:item.price},{auto:true})}catch{state='更新失败'}
 }
 run('update watch set state=?,checked=? where offer=?',state,Date.now(),w.offer)
 log(store+' #'+w.offer,state==='有货'?'成功':state)
 }
 }
 }finally{running=false}
 }
}
