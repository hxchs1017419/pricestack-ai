import {spawn} from 'node:child_process'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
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
 await send('Page.enable')
 await send('Network.enable')
 await send('Page.navigate',{url})

 const evaluate=async expression=>{
 const r=await send('Runtime.evaluate',{expression,returnByValue:true})
 if(r.exceptionDetails)throw Error(r.result.description)
 return r.result.value
 }
 const clickAt=async (x,y)=>{
 for(const type of ['mousePressed','mouseReleased']){
 await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1})
 }
 await wait(100)
 }
 const checkDialog=async width=>{
 await evaluate("el('[data-view]').click()")
 const geometry=`(()=>{
   const box=el('dialog').getBoundingClientRect()
   const close=el('#close').getBoundingClientRect()
   const body=el('.dialog-body')
   const content=body.getBoundingClientRect()
   return {x:close.left+close.width/2,y:close.top+close.height/2,
     top:close.top-box.top,right:box.right-close.right,scroll:body.scrollTop,
     inside:[content.left+4,content.top+content.height/2],
     outside:[box.left+box.width/2,box.top/2]}
 })()`
 const before=await evaluate(geometry)
 assert.ok(before.top>=0&&before.top<40&&before.right>=0&&before.right<40,`关闭按钮不在弹窗右上角 (${width}px)`)
 await clickAt(...before.inside)
 assert.equal(await evaluate("el('dialog').open"),true,'点击弹窗内侧不应关闭')
 await evaluate("el('.dialog-body').scrollTop=el('.dialog-body').scrollHeight")
 await wait(150)
 const after=await evaluate(geometry)
 assert.ok(after.scroll>before.scroll,'长内容应可滚动')
 assert.deepEqual([after.x,after.y],[before.x,before.y],'滚动不应移动关闭按钮')
 await clickAt(after.x,after.y)
 assert.equal(await evaluate("el('dialog').open"),false,'点击关闭按钮应关闭弹窗')
 await evaluate("el('[data-view]').click()")
 await clickAt(...(await evaluate(geometry)).outside)
 assert.equal(await evaluate("el('dialog').open"),false,'点击遮罩应关闭弹窗')
 }
 await evaluate("window.el=s=>document.querySelector(s)")
 for(let i=0;i<60;i++){
  await wait(200)
  if(await evaluate("!!document.querySelector('[data-view]')"))break
 }
 for(const width of [1246,390]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:false})
 assert.equal(await evaluate("document.querySelector('.scope').scrollWidth<=document.querySelector('.scope').clientWidth"),true)
 assert.equal(await evaluate("document.querySelector('#category').value='图像生成';document.querySelector('#category').dispatchEvent(new Event('change'));[...document.querySelectorAll('tbody tr')].every(r=>r.textContent.includes('图像生成'))"),true)
 await evaluate("document.querySelector('#home').click()")
 await checkDialog(width)
 }
 await evaluate("el('#official').click()")
 for(let i=0;i<30;i++){
  await wait(150)
  if(await evaluate("document.querySelectorAll('#regions .line').length >= 3"))break
 }
 assert.ok(await evaluate("document.querySelectorAll('#regions .line').length >= 3"))
 await evaluate("el('#close').click()")
 await wait(150)
 // Test theme switcher (light <-> dark) regardless of OS default
 const initialTheme=await evaluate("document.documentElement.dataset.theme")
 await evaluate("el('#themeToggle').click()")
 await wait(120)
 const toggledTheme=await evaluate("document.documentElement.dataset.theme")
 assert.notEqual(toggledTheme,initialTheme)
 const ensureTheme=async target=>{
  if(await evaluate("document.documentElement.dataset.theme")!==target){
   await evaluate("el('#themeToggle').click()");await wait(120)
  }
  assert.equal(await evaluate("document.documentElement.dataset.theme"),target)
 }
 await ensureTheme('dark')
 if(process.env.CAPTURE_DIR){
  const {writeFile}=await import('node:fs/promises')
  await send('Emulation.setDeviceMetricsOverride',{width:1360,height:900,deviceScaleFactor:1,mobile:false})
  await wait(150)
  const darkShot=await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(process.env.CAPTURE_DIR,'preview-dark-1360.png'),Buffer.from(darkShot.data,'base64'))
 }
 await ensureTheme('light')
 if(process.env.CAPTURE_DIR){
  const {writeFile}=await import('node:fs/promises')
  await send('Emulation.setDeviceMetricsOverride',{width:1360,height:900,deviceScaleFactor:1,mobile:false})
  await wait(150)
  const lightShot=await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(process.env.CAPTURE_DIR,'preview-light-1360.png'),Buffer.from(lightShot.data,'base64'))
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:850,deviceScaleFactor:1,mobile:false})
  await wait(150)
  const mobShot=await send('Page.captureScreenshot',{format:'png'})
  await writeFile(join(process.env.CAPTURE_DIR,'preview-light-390.png'),Buffer.from(mobShot.data,'base64'))
  await send('Emulation.setDeviceMetricsOverride',{width:1246,height:850,deviceScaleFactor:1,mobile:false})
 }
 // Test market pulse strip
 assert.ok(await evaluate("document.querySelectorAll('#pulse .pulse-card').length >= 2"))
 // Test search exclusion syntax, URL sync & active filter chips
 await evaluate("el('#search').value='ChatGPT -合租';el('#search').dispatchEvent(new Event('input'))")
 await wait(150)
 assert.equal(await evaluate("[...document.querySelectorAll('tbody tr')].length > 0 && [...document.querySelectorAll('tbody tr')].every(r=>!r.textContent.includes('合租'))"),true)
 assert.equal(await evaluate("new URLSearchParams(location.search).get('q')"),'ChatGPT -合租')
 assert.equal(await evaluate("document.querySelectorAll('#activeFilters .filter-chip').length >= 1"),true)
 await evaluate("el('#activeFilters .filter-chip').click()")
 await wait(150)
 assert.equal(await evaluate("el('#search').value === '' && location.search === ''"),true)
 // Test dual view mode (group <-> flat offers)
 await evaluate("el('#modeFlat').click()")
 await wait(150)
 assert.equal(await evaluate("document.querySelectorAll('tbody tr.flat-row').length > 10 && new URLSearchParams(location.search).get('mode') === 'flat'"),true)
 await evaluate("el('#modeGroup').click()")
 await wait(150)
 assert.equal(await evaluate("document.querySelectorAll('tbody tr.group-row').length > 0"),true)
 // Test cross-spec comparison tray & matrix
 await evaluate("document.querySelectorAll('[data-compare]')[0].click();document.querySelectorAll('[data-compare]')[1].click()")
 await wait(150)
 assert.equal(await evaluate("!el('#compareTray').hidden && document.querySelectorAll('.compare-pill').length === 2"),true)
 await evaluate("el('#runCompare').click()")
 await wait(150)
 assert.equal(await evaluate("!!el('.cmp-table') && el('.cmp-table thead').querySelectorAll('th').length === 3"),true)
 await evaluate("el('#close').click();el('#clearCompare').click()")
 await wait(150)
 assert.equal(await evaluate("el('#compareTray').hidden"),true)
 // Test built-in cost calculator (API Token + FX)
 await evaluate("el('#calc').click()")
 await wait(150)
 assert.equal(await evaluate("el('#apiResult').textContent.includes('¥')"),true)
 await evaluate("el('[data-calc-tab=\"fx\"]').click()")
 await wait(150)
 assert.equal(await evaluate("!!el('#fxResult')"),true)
 await evaluate("el('#close').click()")
 await wait(150)
 // Test merchant guide modal
 await evaluate("el('.guide-btn').click()")
 await wait(150)
 assert.equal(await evaluate("!!el('.guide-code') && !!el('#copyJsonLd')"),true)
 await evaluate("el('#close').click()")
 await wait(150)
 await evaluate("el('#ranking').click()")
 assert.equal(await evaluate("document.querySelectorAll('#ranks .line').length"),5)
 await evaluate("el('#close').click()")
 await wait(150)
 await evaluate("el('.view').click()")
 assert.equal(await evaluate("el('.quote a.primary').hash.startsWith('#demo/product/')"),true)
 assert.equal(await evaluate("el('.quote a.secondary').hash.startsWith('#demo/shop/')"),true)
 await evaluate("el('.actions a').click()")
 await wait(500)
 assert.equal(await evaluate("el('main').hidden"),true)
 assert.equal(await evaluate("el('#productPage .quote a.primary').target"),'_blank')
 await evaluate("el('#targetPrice').click();el('form').requestSubmit()")
 await wait(300)
 assert.equal(await evaluate("el('#alerts').innerText.includes('(1)')"),true)
 await evaluate("el('#close').click();el('#returnHome').click()")
 await wait(400)
 assert.equal(await evaluate("el('main').hidden"),false)
 await evaluate("location.hash='#demo/shop/2'")
 await wait(250)
 assert.equal(await evaluate("el('#productPage .line a').hash.startsWith('#demo/product/')"),true)
 await evaluate("el('#productPage .line a').click()")
 await wait(250)
 assert.equal(await evaluate("el('#productPage .line a').hash.startsWith('#product/')"),true)
 // Exercise all link combinations in this temporary browser only. Never write to the live store.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`
 window.el=s=>document.querySelector(s)
 const request=window.fetch
 window.fetch=async (...args)=>{
  const r=await request(...args)
  if(args[0]!=='/api/catalog')return r
  const catalog=await r.json()
  const shopUrl='https://example.org/shop/S123'
  const productUrl='https://example.org/products/1?color=red&size=large'
  const item=catalog.rows[0]
  catalog.rows=[{shopUrl,productUrl,warranty:'首登 1 小时',feeRate:0.03,feeNote:'通道 3%'},{productUrl},{shopUrl},{},{shopUrl,productUrl:shopUrl}].map((links,i)=>({
    ...item,id:i+1,name:'测试商家 '+(i+1),demo:0,price:98+i,shop:i+1,...links
  }))
  return Response.json(catalog)
 }
 `})
 await evaluate("history.replaceState(null,'','/')")
 await send('Page.reload',{ignoreCache:true})
 for(let i=0;i<40;i++){
 await wait(200)
 if(await evaluate("!!document.querySelector('[data-view]')&&document.querySelector('#stats').innerText.includes('5 条报价')"))break
 }
 assert.equal(await evaluate("typeof window.el"),'function')
 await evaluate("el('.view').click()")
 assert.deepEqual(await evaluate("[...document.querySelectorAll('.quote')].map(r=>r.querySelectorAll('.destinations a').length)"),[2,1,1,0,1])
 assert.equal(await evaluate("el('.quote .primary').href"),'https://example.org/products/1?color=red&size=large')
 assert.equal(await evaluate("el('.quote .secondary').href"),'https://example.org/shop/S123')
 assert.equal(await evaluate("el('.quote .storeName').href===el('.quote .secondary').href"),true)
 assert.equal(await evaluate("[...document.querySelectorAll('.quote a')].every(a=>a.classList.contains('shop-profile')||(a.target==='_blank'&&a.relList.contains('noopener')&&a.relList.contains('noreferrer')))"),true)
 // Test detail quick filter (only warranty)
 assert.equal(await evaluate("el('#dfWarranty').checked=true;el('#dfWarranty').dispatchEvent(new Event('change'));document.querySelectorAll('.quote').length"),1)
 assert.equal(await evaluate("el('#dfWarranty').checked=false;el('#dfWarranty').dispatchEvent(new Event('change'));document.querySelectorAll('.quote').length"),5)
 // Test risk confirmation modal on first click, then direct navigation after 'skip today'
 await evaluate("localStorage.removeItem('riskDismissedDay')")
 await evaluate("el('.quote .primary').click()")
 await wait(150)
 assert.equal(await evaluate("el('#riskModal').open"),true)
 assert.equal(await evaluate("el('#riskBody').textContent.includes('example.org')"),true)
 await evaluate("window.addEventListener('click',e=>{if(e.target.closest('#confirmRiskLink'))e.preventDefault()},{once:true});el('#skipRiskToday').checked=true;el('#confirmRiskLink').click()")
 await wait(150)
 assert.equal(await evaluate("el('#riskModal').open"),false)
 // Cancel test navigation at the window boundary after application handlers have run.
 assert.deepEqual(await evaluate(`window.results=[];window.confirm=()=>{results.push('confirm');return false}
 window.addEventListener('click',e=>{if(e.target.closest('.quote a.visit')){results.push(e.defaultPrevented);e.preventDefault()}})
 el('.quote .secondary').click();el('.quote .primary').click();results`),[false,false])
 // Test real shop landing page
 await evaluate("el('#close').click();location.hash='#shop/1'")
 await wait(250)
 assert.equal(await evaluate("el('#productPage .shop-stats').textContent.includes('在列报价') && el('#shopOffers').textContent.includes('ChatGPT')"),true)
 await evaluate("el('#returnHome').click()")
 await wait(200)
 await evaluate("el('.view').click()")
 await wait(150)
 for(const width of [390,1246]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:false})
 await evaluate("el('.quote-title').scrollIntoView()")
 assert.equal(await evaluate("el('dialog').scrollWidth<=el('dialog').clientWidth"),true)
 if(process.env.CAPTURE_LINKS){
 const {writeFile}=await import('node:fs/promises')
 const shot=await send('Page.captureScreenshot',{format:'png'})
 await writeFile('data/link-test-'+width+'.png',Buffer.from(shot.data,'base64'))
 }
 }
 await evaluate("el('[data-hist]').click()")
 await wait(400)
 assert.equal(await evaluate("el('#hist').textContent.includes('测试商家 1')"),true)
 console.log('UI OK')
 }finally{
 if(ws?.readyState===1)ws.send(JSON.stringify({id:++seq,method:'Browser.close'}))
 ws?.close()
 await wait(1200)
 if(edge.exitCode===null)edge.kill()
 await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(()=>{})
 }
}

await render('http://127.0.0.1:5173')

