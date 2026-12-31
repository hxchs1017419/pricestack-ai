import {spawn,spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,openSync,closeSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {monitor,verdict} from './api/watch.mjs'
const dir=mkdtempSync(tmpdir()+'/price-')
const server=spawn(process.execPath,['api/server.mjs'],{windowsHide:true,env:{...process.env,DATA_DIR:dir,DEMO:'0',PORT:'18877',POST_LIMIT:'200'}})
try{
 for(let i=0;i<100;i++){
 if(server.exitCode!==null)throw Error('test server exited')
 try{if((await fetch('http://127.0.0.1:18877/api/catalog')).ok)break}catch{}
 await new Promise(r=>setTimeout(r,200))
 }
 const admin=readFileSync(dir+'/admin.key','utf8')
 async function call(path,body,key='',status=200){
 const r=await fetch('http://127.0.0.1:18877/api/'+path,body?{method:'POST',headers:{Authorization:key,'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 assert.equal(r.status,status,`/api/${path} expected ${status}, received ${r.status}`)
 return r.json()
 }
 const shopUrl='https://shop.example.com/store/2'
 const productUrl='https://shop.example.com/product/123?sku=1&plan=pro'
 const offer=async id=>(await call('catalog')).rows.find(row=>row.id===id)
 await call('apply',{name:'Invalid',contact:'contact',shopUrl:'javascript:void(0)'},'',400)
 const {token}=await call('apply',{name:'Test',contact:'Test',shopUrl})
 const pending=await call('apply',{name:'审核测试',contact:'contact'})
 const bulk={ids:[3],status:'已通过'}
 await call('reviews',bulk,token,403)
 await call('reviews',bulk,admin)
 assert.equal((await call('account',{},pending.token)).status,'已通过')
 const account=await call('account',{},admin)
 assert.ok(Array.isArray(account.logs))
 assert.equal(account.shops.find(s=>s.id===2).shopUrl,shopUrl)
 assert.equal((await call('account',{},token)).shopUrl,shopUrl)
 const b={shop:1,model:'test',category:'对话助手',price:10,unit:'月'}
 await call('offer',b,token,403)
 await call('shop-link',{shop:2,shopUrl:''},token,403)
 const review={id:2,status:'已通过'}
 await call('review',review,token,403)
 await call('review',review,admin)
 await call('offer',b,admin)
 await call('offer',{...b,productUrl},token)
 await call('offer',{...b,price:5},token)
 await call('remove',{id:1},token)
 assert.deepEqual((await call('catalog')).rows.map(r=>r.price),[10,5])
 const before=await offer(2)
 assert.equal(before.shopUrl,shopUrl)
 assert.equal(before.productUrl,productUrl)
 assert.equal((await offer(1)).productUrl,'')
 await call('offer',{...b,productUrl:'http://shop.example.com/product/123'},token,400)
 await call('shop-link',{shop:2,shopUrl:''},pending.token,403)
 await call('product-link',{id:2,productUrl:''},pending.token,403)
 await call('shop-link',{shop:2,shopUrl:'https://127.0.0.1/store'},token,400)
 for(const invalid of ['javascript:void(0)','https://user:pass@shop.example.com/',productUrl+'&access_token=private']){
  await call('product-link',{id:2,productUrl:invalid},token,400)
 }
 assert.deepEqual(await offer(2),before)
 const newProduct=productUrl+'&item=2'
 await call('product-link',{id:2,productUrl:newProduct},token)
 await call('shop-link',{shop:2,shopUrl:shopUrl+'/home'},token)
 assert.deepEqual(await offer(2),{...before,shopUrl:shopUrl+'/home',productUrl:newProduct})
 await call('product-link',{id:2,productUrl:''},admin)
 await call('shop-link',{shop:2,shopUrl:''},admin)
 assert.deepEqual(await offer(2),{...before,shopUrl:'',productUrl:''})
 assert.equal((await call('history/2')).length,2)
 await call('offer',{...b,kind:'成品号',price:19,warranty:'首登 1 小时'},token)
 await call('offer',{...b,kind:'合租',price:3},token)
 await call('offer',{...b,kind:'随机'},token,400)
 const {rows,today}=await call('catalog')
 assert.equal(rows.length,4)
 assert.equal(rows.find(r=>r.kind==='成品号').warranty,'首登 1 小时')
 assert.deepEqual(rows.find(x=>x.kind==='成品号').series,[[today,19]])
 assert.deepEqual(rows.find(x=>x.shop===2&&x.kind==='未分类').series,[[today,5]])
 await call('review',{id:2,status:'已拒绝'},admin)
 assert.equal((await call('catalog')).rows.length,1)
 const {extract}=await import('./api/import.mjs')
 const source='https://example.com/products/1'
 const p=extract('<script type="application/ld+json">{"@type":"Product","name":"测试","description":"商品描述","image":"/a.png","offers":{"priceCurrency":"CNY","price":"29"}}</script>',source).products[0]
 assert.equal(p.image,'https://example.com/a.png')
 assert.equal(p.price,29)
 assert.equal(extract('<meta property="og:title" content="标题"><a href="/products/a">A</a>',source).links.length,1)
 await call('preview',{url:'https://127.0.0.1/'},admin,422)
 await call('preview',{url:source},token,403)
 await call('publish',{...b,...p,shop:0,image:'',rights:'on'},admin)
 const item=(await call('catalog')).rows.find(x=>x.source===source)
 assert.equal(item.description,'商品描述')
 assert.equal(item.productUrl,source)
 const db=new DatabaseSync(dir+'/prices.db')
 db.prepare('insert into watch values(?,?,?,?,?)').run(item.id,'S123','原商品','有货',Date.now())
 const product={source,price:30,model:'原商品'}
 const query=(sql,...params)=>db.prepare(sql).all(...params)
 const run=(sql,...params)=>db.prepare(sql).run(...params)
 let saved
 const tick=monitor(query,run,(_,row)=>{saved=row.price},async()=>({products:[product]}))
 const baseline=query('select * from watch')[0]
 assert.equal(verdict({...product,price:100},{...baseline,price:30}),'价格异常')
 assert.equal(verdict({...product,model:'其他'},baseline),'标题变更')
 product.sold=true
 await tick()
 assert.equal((await call('catalog')).rows.length,1)
 product.sold=false
 await tick()
 assert.equal(saved,30)
 assert.equal((await call('catalog')).rows.length,2)
 run('update watch set checked=0')
 assert.equal((await call('catalog')).rows.length,1)
 await tick()
 db.close()
 await call('report',{id:item.id,reason:'错误'})
 const report=(await call('account',{},admin)).reports[0]
 await call('resolve',{id:report.id},admin)
 await call('remove',{id:item.id},admin)
 assert.equal((await call('catalog')).rows.length,1)
 const goods='https://www.16688.com.cn/goods/G123'
 await call('publish',{...b,source:goods,shop:0,shopId:'S123',rights:'on'},admin)
 const imported=(await call('catalog')).rows.find(x=>x.source===goods)
 assert.equal(imported.shopUrl,'https://www.16688.com.cn/shop/S123')
 assert.equal(imported.productUrl,goods)
 // New feature tests: health check, official catalog, shop fees, outbound click tracking & dedup, offer lock protection
 const health=await call('health')
 assert.equal(health.ok,true)
 assert.ok(health.offers>=1&&health.shops>=1)
 const off=await call('official')
 assert.ok(off.items.length>=10&&off.items.some(i=>i.id==='chatgpt-plus')&&off.items.some(i=>i.id==='claude-max-5x')&&off.items.some(i=>i.id==='grok-super'))
 assert.ok(imported.shopCreated>0)
 await call('shop-fee',{shop:imported.shop,feeRate:0.035,feeNote:'支付宝通道约 3.5%'},token,403)
 await call('shop-fee',{shop:imported.shop,feeRate:0.8,feeNote:'过高'},admin,400)
 await call('shop-fee',{shop:imported.shop,feeRate:0.035,feeNote:'支付宝通道约 3.5%'},admin)
 const afterFee=(await call('catalog')).rows.find(x=>x.id===imported.id)
 assert.equal(afterFee.feeRate,0.035)
 assert.equal(afterFee.feeNote,'支付宝通道约 3.5%')
 await call('click',{id:imported.id})
 await call('click',{id:imported.id})
 assert.equal((await call('catalog')).rows.find(x=>x.id===imported.id).clicks,1)
 await call('click',{id:999999},'',400)
 await call('offer-lock',{id:imported.id,locked:true},token,403)
 await call('offer-lock',{id:imported.id,locked:true},admin)
 assert.equal((await call('catalog')).rows.find(x=>x.id===imported.id).locked,1)
 const db2=new DatabaseSync(dir+'/prices.db')
 db2.prepare('insert into watch values(?,?,?,?,?)').run(imported.id,'S123','原商品','有货',Date.now())
 let lockedSaved=false
 const lockTick=monitor((sql,...p)=>db2.prepare(sql).all(...p),(sql,...p)=>db2.prepare(sql).run(...p),()=>{lockedSaved=true},async()=>({products:[{source:goods,price:99,model:'原商品'}]}))
 await lockTick()
 assert.equal(lockedSaved,false)
 db2.close()
 await call('offer-lock',{id:imported.id,locked:false},admin)
 assert.equal((await call('catalog')).rows.find(x=>x.id===imported.id).locked,0)
 console.log('API OK')
}finally{server.kill()}
if(process.argv.includes('--edge')){
 const fd=openSync(dir+"/page.html","w")
 const r=spawnSync('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless','--disable-gpu','--no-first-run','--user-data-dir='+dir+'/edge','--virtual-time-budget=3000','--dump-dom','http://127.0.0.1:5173'],{windowsHide:true,stdio:['ignore',fd,'ignore'],timeout:30000})
 closeSync(fd)
 r.stdout=readFileSync(dir+"/page.html","utf8")
 console.log(r.error||r.stdout?.match(/<tbody>.{0,140}/)?.[0],r.stderr?.slice(-200))
 assert.equal(r.stdout?.match(/data-view=/g)?.length,24)
}
