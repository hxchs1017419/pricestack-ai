import {monitor} from './watch.mjs'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createServer} from 'node:http'
import {syncFeeds} from './feeds.mjs'
import {link,fetchPublic,extract,imageType} from './import.mjs'
import {shopPreview} from './shop16688.mjs'
import {publicLink,enteredLink,storeLink} from './links.mjs'
import {loadOfficialCatalog} from './official.mjs'
const dir=process.env.DATA_DIR||'data'
mkdirSync(dir,{recursive:true})
const secret=()=>randomBytes(32).toString('hex')
const hash=s=>createHash('sha256').update(s).digest('hex')
if(!existsSync(dir+'/admin.key'))writeFileSync(dir+'/admin.key',secret(),{mode:0o600,flag:'wx'})
const admin=hash(readFileSync(dir+'/admin.key','utf8').trim())
const db=new DatabaseSync(dir+'/prices.db')
const run=(sql,...a)=>db.prepare(sql).run(...a)
const all=(sql,...a)=>db.prepare(sql).all(...a)
db.exec(`pragma journal_mode=WAL;
create table if not exists shops(id integer primary key,name text unique,contact text,token text unique,status text, demo integer default 0);
create table if not exists offers(id integer primary key,shop integer references shops(id),model text,category text,unit text,price integer,updated integer,unique(shop,model,category,unit));
create table if not exists history(offer integer,price integer,time integer);`)
const kinds=['成品号','代充','合租','独享订阅','兑换码','API 计费','按量付费','未分类']
const day=()=>Math.floor((Date.now()+28800000)/86400000)
if(!all('pragma table_info(offers)').some(c=>c.name==='kind')){
 db.exec(`begin immediate;
 alter table offers rename to legacy;
 create table offers(id integer primary key,shop integer references shops(id),model text,category text,unit text,price integer,updated integer,kind text not null,unique(shop,model,category,unit,kind));
 insert into offers select *, '未分类' from legacy;
 drop table legacy;
 create table daily(offer integer,day integer,price integer,primary key(offer,day));
 insert or replace into daily select offer,(time+28800000)/86400000,price from history order by time,rowid;
 create index idx_history on history(offer);
 commit;`)
}
db.exec(`create table if not exists shop_links(shop integer primary key references shops(id) on delete cascade,url text not null);
create table if not exists offer_links(offer integer primary key references offers(id) on delete cascade,url text,shopHint text);
create table if not exists shop_meta(shop integer primary key references shops(id) on delete cascade,created_at integer not null,fee_rate real not null default 0,fee_note text not null default '');
create table if not exists offer_locks(offer integer primary key references offers(id) on delete cascade,locked integer not null default 1,updated integer not null);
create table if not exists clicks(offer integer not null,day integer not null,count integer not null default 0,primary key(offer,day));`)
let catalogRev=0,catalogCache=null
const invalidateCatalog=()=>{catalogRev++;catalogCache=null}
function ensureShopMeta(shop,demo=0){
 const created=demo?Date.now()-(35+shop*27)*86400000:Date.now()
 run('insert or ignore into shop_meta(shop,created_at) values(?,?)',shop,created)
}
function setShopLink(shop,url){
 run('insert or replace into shop_links(shop,url) values(?,?)',shop,url)
 invalidateCatalog()
}
function setProductLink(offer,url){
 run('insert into offer_links(offer,url) values(?,?) on conflict(offer) do update set url=excluded.url',offer,url)
 invalidateCatalog()
}
function setShopFee(shop,feeRate,feeNote){
 ensureShopMeta(shop,0)
 run('update shop_meta set fee_rate=?,fee_note=? where shop=?',feeRate,feeNote,shop)
 invalidateCatalog()
}
// Old unmonitored imports still have the platform shop ID in the generated shop name.
for(const shop of all("select id,name from shops where demo=0 and token is null and name like '来源 · www.16688.com.cn / S%'")){
 const url=storeLink(shop.name.split(' / ')[1])
 if(url)run('insert or ignore into shop_links(shop,url) values(?,?)',shop.id,url)
}
const categories=['对话助手','API 模型','图像生成','视频生成','编程工具','音频处理','办公写作','搜索研究','设计工具','其他服务']
const units=['月','年','百万输入 Token','百万输出 Token','张','分钟','次','个','季','周','天','千积分']
function check(ok){if(!ok)throw Error('参数无效')}
function field(s,n=60){check(typeof s==='string'&&s.trim()&&s.length<=n&&!/[\p{Cc}\p{Cf}]/u.test(s));return s.trim()}
function save(shop,{model,category,unit,price,kind="未分类",productUrl},{auto=false}={}){
 model=field(model,240)
 const url=productUrl===undefined?undefined:enteredLink(productUrl)
 check(kinds.includes(kind)&&categories.includes(category)&&units.includes(unit)&&typeof price==='number'&&price>0&&price<=1e7&&Math.abs(price*1e6-Math.round(price*1e6))<0.002)
 if(auto){
  const existing=all('select o.id from offers o join offer_locks l on l.offer=o.id where o.shop=? and o.model=? and o.category=? and o.unit=? and o.kind=? and l.locked=1',shop,model,category,unit,kind)[0]
  if(existing)return existing.id
 }
 const p=Math.round(price*1e6),now=Date.now()
 check(p>0)
 const {id}=db.prepare(`insert into offers(shop,model,category,unit,price,updated,kind) values(?,?,?,?,?,?,?)
 on conflict(shop,model,category,unit,kind) do update set price=excluded.price,updated=excluded.updated returning id`).get(shop,model,category,unit,p,now,kind)
 if(url!==undefined)setProductLink(id,url)
 run("insert or replace into daily values(?,?,?)",id,day(),p)
 run("delete from daily where offer=? and day<?",id,day()-90)
 run('insert into history values(?,?,?)',id,p,now)
 run('delete from history where offer=? and rowid not in (select rowid from history where offer=? order by rowid desc limit 100)',id,id)
 invalidateCatalog()
 return id
}
if(!all('select id from shops limit 1').length){
 run("insert into shops values(1,'站长自录','',null,'已通过',0)")
 if(process.env.DEMO!=='0'){
 ;['云帆智能','星河 AI','青柠科技','极光云','智汇工坊'].forEach(name=>run("insert into shops(name,status,demo) values(?,'已通过',1)",name))
 ;[['ChatGPT Plus',0,0,128],['Claude Pro',0,0,135],['Gemini Advanced',0,0,119],['Midjourney Basic',2,0,59],['Cursor Pro',4,0,125],['DeepSeek V3',1,2,1.5],['Kling AI',3,5,3],['ElevenLabs',5,5,0.8],['GPT-4o',1,3,65],['Flux Pro',2,4,.25],['GitHub Copilot',4,0,58],['Sora',3,6,4]].forEach(([model,c,u,p],i)=>{
 for(let j=0;j<5-i%3;j++)save(2+(i+j)%5,{model,category:categories[c],unit:units[u],price:p*(1+j*.07)})
 })
 }
}
if(all('select id from shops where demo=1').length===5&&!all('pragma user_version')[0].user_version){
 db.exec('begin immediate')
 run("update offers set kind=case when category='API 模型' then 'API 计费' when unit='月' then '独享订阅' else '按量付费' end where shop in (select id from shops where demo=1)")
 ;[['ChatGPT Plus',0,0,98,'成品号'],['Claude Pro',0,0,116,'成品号'],['Gemini Advanced',0,0,69,'成品号'],['Cursor Pro',4,0,88,'成品号'],['ChatGPT Plus',0,0,118,'代充'],['Claude Pro',0,0,129,'代充'],['ChatGPT Plus',0,0,28,'合租'],['Midjourney Basic',2,0,19,'合租'],['Perplexity Pro',7,1,199,'兑换码'],['Notion AI',6,0,68,'独享订阅'],['Canva Pro',8,1,99,'兑换码'],['ChatGPT 免费版',0,7,8,'成品号']].forEach(([model,c,u,p,kind],i)=>{
 for(let j=0;j<5-i%3;j++)save(2+(i+j)%5,{model,category:categories[c],unit:units[u],price:p+j*(p>50?5:1),kind})
 })
 for(const r of all('select * from offers where shop in (select id from shops where demo=1)')){
 for(let i=1;i<90;i++){
 const wave=Math.sin(i*.43+r.id)*.035+Math.sin(i*1.7+r.id)*.022+Math.cos(i*.12+r.id)*.045
 const p=r.price*(1+wave+Math.sin(r.id*.33)*i*.002)
 run('insert or ignore into daily values(?,?,?)',r.id,day()-i,Math.round(p/10000)*10000)
 }
 }
 db.exec('pragma user_version=1;commit')
}
for(const s of all('select id,demo from shops'))ensureShopMeta(s.id,s.demo)
db.exec(`create table if not exists content(offer integer primary key references offers(id) on delete cascade,source text,description text,image blob);
create table if not exists reports(id integer primary key,offer integer,reason text,created integer);`)
const quota=new Map()
setInterval(()=>quota.clear(),60000).unref()
let clickDay=day()
const clickDedup=new Set()
db.exec("create table if not exists watch(offer integer primary key references offers(id) on delete cascade,store text,original text,state text,checked integer)")
const previews=new Map()
db.exec(`create table if not exists tasks(id integer primary key,source text,result text,at integer);
create table if not exists assurance(offer integer primary key references offers(id) on delete cascade,info text);
create table if not exists exchange(day text primary key,rates text)`)
function log(source,result){
 run('insert into tasks(source,result,at) values(?,?,?)',source,result,Date.now())
 run('delete from tasks where id <= (select max(id)-300 from tasks)')
}
async function rates(){
 try{
 const r=await fetch('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',{signal:AbortSignal.timeout(9000),redirect:'error'})
 const xml=await r.text()
 const day=xml.match(/time=['"]([\d-]{10})['"]/)[1]
 const fx=Object.fromEntries([...xml.matchAll(/currency=['"](\w+)['"] rate=['"]([\d.]+)['"]/g)].map(m=>[m[1],Number(m[2])]))
 fx.EUR=1
 if(!['CNY','USD','GBP','JPY'].every(k=>fx[k]>0))throw Error()
 run('insert or replace into exchange values(?,?)',day,JSON.stringify(fx))
 log('欧洲央行汇率','成功')
 }catch{log('欧洲央行汇率','汇率读取失败')}
}
rates()
setInterval(rates,21600000).unref()
const poll=monitor(all,run,save,shopPreview,log)
const schedule=()=>poll().then(invalidateCatalog).catch(e=>console.error('复查失败',e.message))
setInterval(schedule,Math.max(15,Number(process.env.SHOP_INTERVAL_MIN)||360)*60000).unref()
setTimeout(schedule,3000).unref()
const publicSQL=`select o.id,o.shop,s.name,s.demo,o.kind,o.model,o.category,o.unit,o.price/1000000.0 price,o.updated,w.state,w.checked,w.original,w.store,
 ol.url productUrl,coalesce(sl.url,ol.shopHint) shopUrl,
 coalesce(sm.created_at,o.updated) shopCreated,coalesce(sm.fee_rate,0) feeRate,coalesce(sm.fee_note,'') feeNote,coalesce(lk.locked,0) locked
 from offers o join shops s on s.id=o.shop left join watch w on w.offer=o.id
 left join shop_links sl on sl.shop=o.shop left join offer_links ol on ol.offer=o.id
 left join shop_meta sm on sm.shop=o.shop left join offer_locks lk on lk.offer=o.id
 where s.status='已通过' and (w.offer is null or (w.state='有货' and w.checked>unixepoch()*1000-86400000))`
function clientIp(req){
 if(process.env.TRUST_PROXY==='1'){
  const forwarded=req.headers['cf-connecting-ip']||String(req.headers['x-forwarded-for']||'').split(',')[0].trim()
  if(forwarded)return forwarded
 }
 return req.socket.remoteAddress||'unknown'
}
function buildCatalogJSON(){
 const dv=all('pragma data_version')[0].data_version
 const minute=Math.floor(Date.now()/60000)
 if(catalogCache&&catalogCache.dataVersion===dv&&catalogCache.revision===catalogRev&&catalogCache.minute===minute)return catalogCache.json
 const rows=all(publicSQL+" order by o.kind='成品号' desc,o.id")
 const byId=new Map(rows.map(r=>[r.id,r]))
 for(const x of all('select * from assurance'))if(byId.has(x.offer))byId.get(x.offer).warranty=x.info
 for(const {offer,...info} of all('select offer,source,description,image is not null as photo from content')){
 if(byId.has(offer))Object.assign(byId.get(offer),{...info,source:publicLink(info.source)})
 }
 for(const c of all('select offer,sum(count) total from clicks where day>=? group by offer',day()-6)){
 if(byId.has(c.offer))byId.get(c.offer).clicks=c.total
 }
 for(const r of rows){
 r.clicks=r.clicks||0
 r.productUrl=r.demo?'':publicLink(r.productUrl??r.source)
 r.shopUrl=r.demo?'':publicLink(r.shopUrl??storeLink(r.store))
 delete r.store
 }
 for(const p of all('select * from daily where day>=? order by day',day()-89)){
 const r=byId.get(p.offer)
 if(r)(r.series??=[]).push([p.day,p.price/1e6])
 }
 const json=JSON.stringify({categories,units,kinds,today:day(),rows})
 catalogCache={json,dataVersion:dv,revision:catalogRev,minute}
 return json
}
createServer({maxHeaderSize:8192,requestTimeout:10000},async(req,res)=>{
 const send=(x,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(x))}
 const ip=clientIp(req)
 const key=ip+req.method
 quota.set(key,(quota.get(key)||0)+1)
 const getLimit=Math.max(10,Number(process.env.GET_LIMIT)||180)
 const postLimit=Math.max(10,Number(process.env.POST_LIMIT)||40)
 if(quota.get(key)>(req.method==='GET'?getLimit:postLimit))return send({error:'操作频繁，请稍后重试'},429)
 try{
 const path=new URL(req.url,'http://127.0.0.1').pathname
 if(req.method==='GET'&&path==='/api/health'){
 const fx=all('select day from exchange order by day desc limit 1')[0]
 const counts=all('select count(*) offers,count(distinct shop) shops from ('+publicSQL+')')[0]
 return send({ok:true,offers:counts.offers,shops:counts.shops,cached:!!catalogCache,fxDay:fx?.day||null})
 }
 if(req.method==='GET'&&path==='/api/rates'){
 const fx=all('select * from exchange order by day desc limit 1')[0]
 return send(fx?{day:fx.day,rates:JSON.parse(fx.rates)}:{})
 }
 if(req.method==='GET'&&path==='/api/official'){
 const fx=all('select * from exchange order by day desc limit 1')[0]
 const catalog=loadOfficialCatalog(dir)
 return send({...catalog,fx:fx?{day:fx.day,rates:JSON.parse(fx.rates)}:{}})
 }
 if(req.method==='GET'&&/^\/api\/image\/\d+$/.test(path)){
 const b=all("select image from content where offer=? and offer in (select id from ("+publicSQL+"))",Number(path.split('/').pop()))[0]?.image
 if(!b)return send({},404)
 res.writeHead(200,{'Content-Type':imageType(Buffer.from(b)),'X-Content-Type-Options':'nosniff'})
 return res.end(b)
 }
 if(req.method==='GET'&&path==='/api/catalog'){
 res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
 return res.end(buildCatalogJSON())
 }
 if(req.method==='GET'&&/^\/api\/history\/\d+$/.test(path))return send(all("select price/1000000.0 price,time from history where offer=? and offer in (select id from ("+publicSQL+")) order by rowid desc limit 30",Number(path.split('/').pop())))
 const ctype=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()
 check(req.method==='POST'&&(ctype==='application/json'||(path==='/api/click'&&ctype==='text/plain')))
 let raw=''
 req.setEncoding('utf8')
 for await(const chunk of req){raw+=chunk;check(raw.length<=8192)}
 const b=JSON.parse(raw)
 if(path==='/api/click'){
 check(Number.isSafeInteger(b.id)&&all('select id from ('+publicSQL+') where id=?',b.id).length)
 const today=day()
 if(today!==clickDay){clickDay=today;clickDedup.clear()}
 const fp=hash(ip+'|'+today+'|'+b.id)
 if(!clickDedup.has(fp)){
  if(clickDedup.size>=50000)clickDedup.clear()
  clickDedup.add(fp)
  run('insert into clicks(offer,day,count) values(?,?,1) on conflict(offer,day) do update set count=count+1',b.id,today)
  run('delete from clicks where day<?',today-30)
  invalidateCatalog()
 }
 return send({ok:true})
 }
 if(path==='/api/report'){
 check(Number.isSafeInteger(b.id)&&all('select id from ('+publicSQL+') where id=?',b.id).length)
 check(all('select count(*) n from reports')[0].n<500)
 run('insert into reports(offer,reason,created) values(?,?,?)',b.id,field(b.reason,300),Date.now())
 return send({ok:true})
 }
 if(path==='/api/apply'){
 const token=secret(),shopUrl=b.shopUrl===undefined?'':enteredLink(b.shopUrl)
 if(all("select count(*) n from shops where status='待审核'")[0].n>=500)return send({error:'申请队列已满'},429)
 const shop=run("insert into shops(name,contact,token,status) values(?,?,?,'待审核')",field(b.name,30),field(b.contact,100),hash(token)).lastInsertRowid
 ensureShopMeta(Number(shop),0)
 if(shopUrl)setShopLink(shop,shopUrl)
 return send({token})
 }
 const t=hash(req.headers.authorization||'')
 const root=t===admin
 const me=all("select s.id,s.status,s.name,coalesce(l.url,'') shopUrl,coalesce(m.created_at,0) createdAt,coalesce(m.fee_rate,0) feeRate,coalesce(m.fee_note,'') feeNote from shops s left join shop_links l on l.shop=s.id left join shop_meta m on m.shop=s.id where s.token=?",t)[0]
 if(!root&&!me)return send({error:'密钥无效'},403)
 const shops=()=>all("select s.id,s.name,s.status,s.contact,coalesce(l.url,'') shopUrl,coalesce(m.created_at,0) createdAt,coalesce(m.fee_rate,0) feeRate,coalesce(m.fee_note,'') feeNote from shops s left join shop_links l on l.shop=s.id left join shop_meta m on m.shop=s.id where s.demo=0 and s.id>1 order by s.id desc")
 if(path==='/api/account'){
 const rootMeta=all("select coalesce(m.fee_rate,0) feeRate,coalesce(m.fee_note,'') feeNote from shop_meta m where m.shop=1")[0]||{feeRate:0,feeNote:''}
 return send(root?{root,shopUrl:all('select url from shop_links where shop=1')[0]?.url||'',feeRate:rootMeta.feeRate,feeNote:rootMeta.feeNote,logs:all('select * from tasks order by id desc limit 100'),watches:all('select w.*,o.model from watch w join offers o on o.id=w.offer'),shops:shops(),reports:all('select r.*,s.name from reports r left join offers o on r.offer=o.id left join shops s on s.id=o.shop order by r.id desc')}:me)
 }
 if(root&&path==='/api/reviews'){
 check(Array.isArray(b.ids)&&b.ids.length>0&&b.ids.length<=500&&b.ids.every(id=>Number.isSafeInteger(id)&&id>1)&&['已通过','已拒绝'].includes(b.status))
 run("update shops set status=? where demo=0 and status='待审核' and id in (select value from json_each(?))",b.status,JSON.stringify(b.ids))
 invalidateCatalog()
 return send({ok:true})
 }
 if(root&&path==='/api/recheck'){
 if(quota.has('poll'))return send({error:'请稍后再复查'},429)
 quota.set('poll',1)
 await poll()
 invalidateCatalog()
 return send({ok:true})
 }
 if(root&&path==='/api/offer-lock'){
 check(Number.isSafeInteger(b.id)&&typeof b.locked==='boolean')
 check(all('select id from offers where id=?',b.id).length)
 if(b.locked)run('insert or replace into offer_locks(offer,locked,updated) values(?,1,?)',b.id,Date.now())
 else run('delete from offer_locks where offer=?',b.id)
 invalidateCatalog()
 return send({ok:true})
 }
 if(root&&path==='/api/resolve'){
 run('delete from reports where id=?',b.id)
 return send({ok:true})
 }
 if(root&&path==='/api/preview'){
 try{
 const url=link(b.url)
 if(/^https:\/\/www\.16688\.com\.cn\/shop\/S\d+\/?$/.test(url)){
 const result=await shopPreview(url.replace(/\/$/,''))
 log(result.shopId+' 预览','成功')
 previews.clear()
 for(const item of result.products)previews.set(item.source,{...item,store:result.shopId,at:Date.now()})
 return send(result)
 }
 const page=await fetchPublic(url)
 const result=extract(page.toString('utf8'),url)
 log('网页预览',result.products.length?'成功':'未识别商品')
 return send(result)
 }catch(e){log('网页预览',e.name==='AbortError'?'请求超时':'网页不可读或格式变化');return send({error:'无法读取。请使用公开 HTTPS 最终地址，或手动补录。'},422)}
 }
 if(root&&path==='/api/publish'){
 const source=enteredLink(b.source),description=b.description?field(b.description,600):''
 check(source&&b.rights==='on')
 const shopUrl=b.shopUrl===undefined?undefined:enteredLink(b.shopUrl)
 const hint=new URL(source).hostname==='www.16688.com.cn'?storeLink(b.shopId):''
 let image=null
 if(b.image){
 try{image=await fetchPublic(b.image);check(imageType(image))}
 catch{return send({error:'图片读取失败，请改用 2 MB 内的 PNG、JPEG、WebP 直链，或清空图片地址。'},422)}
 }
 db.exec('begin immediate')
 try{
 if(b.shop===0){
 const name='来源 · '+new URL(source).hostname+(new URL(source).hostname==='www.16688.com.cn'&&/^S\d+$/.test(b.shopId)?' / '+b.shopId:'')
 run("insert or ignore into shops(name,contact,status) values(?,'站长收录','已通过')",name)
 b.shop=all('select id from shops where name=? and token is null',name)[0].id
 ensureShopMeta(b.shop,0)
 if(hint)run('insert or ignore into shop_links(shop,url) values(?,?)',b.shop,hint)
 }
 check(all("select id from shops where id=? and status='已通过' and demo=0",b.shop).length)
 if(shopUrl!==undefined)setShopLink(b.shop,shopUrl)
 const id=save(b.shop,b)
 // Reimporting a product replaces the navigation target, never the reverse.
 run('insert or replace into offer_links(offer,url,shopHint) values(?,?,?)',id,b.productUrl===undefined?null:enteredLink(b.productUrl),hint||null)
 run('insert or replace into assurance values(?,?)',id,b.warranty?field(b.warranty,120):'')
 run('insert or replace into content values(?,?,?,?)',id,source,description,image)
 run('delete from watch where offer=?',id)
 if(b.track==='on'){
 const item=previews.get(source)
 check(item&&item.store===b.shopId&&Date.now()-item.at<1800000&&item.price===b.price)
 run("insert into watch values(?,?,?,'有货',?)",id,item.store,item.model,item.at)
 }
 db.exec('commit')
 invalidateCatalog()
 }catch(e){db.exec('rollback');throw e}
 return send({ok:true})
 }
 if(root&&path==='/api/review'){
 check(['已通过','已拒绝'].includes(b.status)&&Number.isSafeInteger(b.id))
 run('update shops set status=? where id=? and id>1 and demo=0',b.status,b.id)
 invalidateCatalog()
 return send({shops:shops()})
 }
 if(!root&&me.status!=='已通过')return send({error:'商家尚未通过审核'},403)
 if(path==='/api/shop-link'){
 const shop=b.shop??me?.id
 check(Number.isSafeInteger(shop))
 if((!root&&me.id!==shop)||!all('select id from shops where id=? and demo=0',shop).length)return send({error:'无权修改此店铺'},403)
 setShopLink(shop,enteredLink(b.shopUrl))
 return send({ok:true})
 }
 if(path==='/api/shop-fee'){
 const shop=b.shop??me?.id
 check(Number.isSafeInteger(shop))
 if((!root&&me.id!==shop)||!all('select id from shops where id=? and demo=0',shop).length)return send({error:'无权修改此店铺'},403)
 const rate=Number(b.feeRate||0)
 check(Number.isFinite(rate)&&rate>=0&&rate<=0.5)
 const note=b.feeNote?field(b.feeNote,80):''
 setShopFee(shop,Math.round(rate*10000)/10000,note)
 return send({ok:true})
 }
 if(path==='/api/product-link'){
 check(Number.isSafeInteger(b.id))
 const row=all('select shop from offers join shops on offers.shop=shops.id where offers.id=? and shops.demo=0',b.id)[0]
 if(!row||(!root&&me.id!==row.shop))return send({error:'无权修改此报价'},403)
 setProductLink(b.id,enteredLink(b.productUrl))
 return send({ok:true})
 }
 if(path==='/api/offer'){
 const id=root?b.shop:me.id
 check(all("select id from shops where id=? and status='已通过' and demo=0",id).length)
 const guarantee=b.warranty?field(b.warranty,120):''
 const updated=save(id,b)
 if(b.warranty!==undefined)run('insert or replace into assurance values(?,?)',updated,guarantee)
 run("update watch set state='手动修改待复查',checked=? where offer=?",Date.now(),updated)
 invalidateCatalog()
 }else if(path==='/api/remove'){
 check(Number.isSafeInteger(b.id))
 run('delete from daily where offer in (select id from offers where id=? and (? or shop=?))',b.id,+root,me?.id||0)
 run('delete from history where offer in (select id from offers where id=? and (? or shop=?))',b.id,+root,me?.id||0)
 run('delete from clicks where offer in (select id from offers where id=? and (? or shop=?))',b.id,+root,me?.id||0)
 run('delete from offers where id=? and (? or shop=?)',b.id,+root,me?.id||0)
 invalidateCatalog()
 }else return send({},404)
 send({ok:true})
 }catch(e){send({error:e.message.startsWith('请填写公开 HTTPS')?e.message:e.message.includes('UNIQUE')?'店名已存在':'请检查提交内容'},400)}
}).listen(Number(process.env.PORT||8787),'127.0.0.1')
syncFeeds(dir,all,save,log)
