const $=s=>document.querySelector(s)
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const modal=$('#mainModal')||$('dialog'),riskModal=$('#riskModal'),panel=$('#panel'),search=$('#search'),unit=$('#unit'),sort=$('#sort')
let data,officialData,groups=[],flatRows=[],cat='',favorites=false,key='',account,viewMode='group',dashTab='entry',adminSearch=''
const stars=new Set(JSON.parse(localStorage.stars||'[]'))
let compareIds=[]
const money=p=>'¥'+p.toLocaleString('zh-CN',{maximumFractionDigits:6})
const date=t=>new Date(t).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
function relTime(t){
 const diff=Date.now()-t
 if(diff<60000)return '刚刚'
 if(diff<3600000)return Math.floor(diff/60000)+' 分钟前'
 if(diff<86400000)return Math.floor(diff/3600000)+' 小时前'
 if(diff<7*86400000)return Math.floor(diff/86400000)+' 天前'
 return date(t)
}
const includedDays=t=>Math.max(1,Math.floor((Date.now()-(t||Date.now()))/86400000))
const options=a=>a.map(v=>`<option>${esc(v)}</option>`).join('')

let toastTimer=0
function toast(msg){
 const el=$('#toast')
 if(!el)return
 el.textContent=msg
 el.hidden=false
 clearTimeout(toastTimer)
 toastTimer=setTimeout(()=>{el.hidden=true},2400)
}
async function copyText(text,label='已复制到剪贴板'){
 try{
  if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);toast(label);return}
 }catch{}
 const ta=document.createElement('textarea')
 ta.value=text;ta.setAttribute('readonly','')
 document.body.append(ta);ta.select()
 try{document.execCommand('copy');toast(label)}catch{toast('复制失败，请手动复制')}
 ta.remove()
}

// Theme management (light / dark)
function applyTheme(theme){
 document.documentElement.dataset.theme=theme
 const btn=$('#themeToggle')
 if(!btn)return
 const isDark=theme==='dark'
 btn.title=isDark?'切换为浅色模式':'切换为深色模式'
 btn.setAttribute('aria-label',btn.title)
 btn.innerHTML=isDark
  ?'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>'
  :'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
}
applyTheme(localStorage.theme||(window.matchMedia?.('(prefers-color-scheme: dark)').matches?'dark':'light'))
$('#themeToggle').onclick=()=>{
 const next=document.documentElement.dataset.theme==='dark'?'light':'dark'
 localStorage.theme=next
 applyTheme(next)
 toast(next==='dark'?'已切换深色模式':'已切换浅色模式')
}

async function api(path,body){
 const response=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json',Authorization:key},body:JSON.stringify(body)}:{})
 const result=await response.json()
 if(!response.ok)throw Error(result.error)
 return result
}
function show(html,{wide=false}={}){
 modal.classList.toggle('wide',wide)
 panel.innerHTML=html
 const title=panel.querySelector('h2')
 $('#dialog-title').textContent=title?.textContent||'详情'
 title?.remove()
 $('#error').textContent=''
 if(!modal.open)modal.showModal()
 $('.dialog-body').scrollTop=0
}
window.addEventListener('unhandledrejection',e=>{
 if(!modal.open)show('<h2>操作未完成</h2>')
 $('#error').textContent=e.reason.message
})
function bindBackdrop(dlg){
 if(!dlg)return
 const onBackdrop=e=>{
  if(e.target!==dlg)return false
  const {left,right,top,bottom}=dlg.getBoundingClientRect()
  return e.clientX<left||e.clientX>=right||e.clientY<top||e.clientY>=bottom
 }
 let pressedOutside=false
 dlg.addEventListener('pointerdown',e=>{pressedOutside=e.button===0&&onBackdrop(e)})
 dlg.addEventListener('pointercancel',()=>{pressedOutside=false})
 dlg.addEventListener('click',e=>{
  if(pressedOutside&&onBackdrop(e))dlg.close()
  pressedOutside=false
 })
 dlg.addEventListener('close',()=>{pressedOutside=false})
}
$('#close').onclick=()=>modal.close()
bindBackdrop(modal)
modal.addEventListener('close',()=>{
 if(!modal.open){modal.classList.remove('wide');panel.replaceChildren()}
})
if(riskModal){
 $('#riskClose').onclick=()=>riskModal.close()
 bindBackdrop(riskModal)
 riskModal.addEventListener('close',()=>{if(!riskModal.open)$('#riskBody').replaceChildren()})
}

let kind='',period=30,detail,featured
const pick=$('#pick')
const avg=a=>a.reduce((v,x)=>v+x,0)/a.length
const price=p=>money(+p.toFixed(p<1?6:2))
const stamp=d=>new Date(d*86400000).toISOString().slice(5,10).replace('-','/')
function aggregate(g){
 g.rows.sort((a,b)=>a.price-b.price)
 g.mean=avg(g.rows.map(x=>x.price))
 g.latest=Math.max(...g.rows.map(x=>x.checked||x.updated))
 g.clicks=g.rows.reduce((sum,x)=>sum+(x.clicks||0),0)
 const days=new Map()
 for(const r of g.rows)for(const [day,p] of r.series||[]){
  if(!days.has(day))days.set(day,[])
  days.get(day).push(p)
 }
 g.points=[...days].sort(([a],[b])=>a-b).map(([d,a])=>({d,v:avg(a),n:a.length}))
 const p30=g.points.filter(p=>p.d>data.today-30)
 g.pct30=p30.length>=2?(p30.at(-1).v/p30[0].v-1)*100:null
}
function chart(g,days,mini=false){
 const a=g.points.filter(p=>p.d>data.today-days)
 if(a.length<2)return '<small>历史数据不足</small>'
 const first=a[0],last=a.at(-1),values=a.map(x=>x.v)
 const min=Math.min(...values),max=Math.max(...values)
 const pct=(last.v/first.v-1)*100
 const color=pct>0?'#e66577':'#0aa981'
 const ink=mini?color:'#7c63ff'
 const x=p=>6+(p.d-first.d)/(last.d-first.d)*(mini?96:438)
 const y=p=>6+(max===min?.5:(max-p.v)/(max-min))*(mini?22:72)
 const coords=a.map(p=>x(p)+','+y(p)).join(' ')
 const uid='grad'+g.rows[0].id+(mini?'m':days)
 const delta=`<span class="${pct>0?'up':'down'}">${pct>0?'+':''}${pct.toFixed(1)}%</span>`
 const svg=`<svg viewBox="0 0 ${mini?'108 34':'450 92'}" aria-label="${stamp(first.d)} 至 ${stamp(last.d)} 均价走势" role="img">
 <defs><linearGradient id="${uid}" x2="0" y2="1"><stop stop-color="${ink}" stop-opacity=".24"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></linearGradient></defs>
 ${mini?'':'<path d="M6 6H444 M6 42H444 M6 78H444" stroke="var(--chart-grid)" stroke-dasharray="4 4"/>'}
 <polygon points="6,90 ${coords} 444,90" fill="url(#${uid})" ${mini?'visibility="hidden"':''}/>
 <polyline points="${coords}" stroke="${ink}" stroke-width="${mini?1.9:2.8}" stroke-linejoin="round" stroke-linecap="round" fill="none"/>
 <circle cx="${x(last)}" cy="${y(last)}" r="${mini?2:4}" fill="${ink}"/>
 ${mini?'':a.map(p=>`<rect x="${x(p)-219/(last.d-first.d)}" width="${438/(last.d-first.d)}" height="90" fill="transparent" data-tip="${stamp(p.d)} · ${price(p.v)} · ${p.n} 家"/>`).join('')}
 </svg>`
 if(mini)return `<div class="mini">${svg}${delta}</div>`
 return `<div class="chart"><div class="summary"><b>${price(last.v)}</b> ${delta}<small>${days} 天内 · ${a.length} 个报价日</small></div>${svg}<div class="axis"><span>${stamp(first.d)}</span><output>${price(min)} – ${price(max)}</output><span>${stamp(last.d)}</span></div></div>`
}
document.addEventListener('pointerover',e=>{
 if(e.target.dataset.tip)e.target.closest('.chart').querySelector('output').textContent=e.target.dataset.tip
})
function preview(){
 featured=groups[pick.selectedIndex]
 $('#preview').innerHTML=featured?chart(featured,30):'<small>暂无匹配行情</small>'
}
pick.onchange=preview
function drawDetail(){
 $('#periods').innerHTML=[7,30,90].map(n=>`<button class="${period===n?'on':''}" data-days="${n}">${n} 天</button>`).join('')
 $('#curve').innerHTML=chart(detail,period)
}
function toCny(amount,cc,rates){
 if(!rates?.CNY||!rates?.[cc])return null
 return amount*rates.CNY/rates[cc]
}
function officialRef(r){
 if(!officialData?.items?.length)return null
 const name=r.model.toLowerCase()
 const item=officialData.items.find(it=>it.unit===r.unit&&it.match.some(m=>name.includes(m)))
 if(!item)return null
 const rates=officialData.fx?.rates
 const priced=item.regions.map(rg=>({...rg,cny:toCny(rg.price,rg.cc,rates)})).filter(x=>x.cny>0)
 if(!priced.length)return {item,base:item.regions[0],baseCny:null,min:null}
 const base=priced[0]
 const min=[...priced].sort((a,b)=>a.cny-b.cny)[0]
 return {item,base,baseCny:base.cny,min,minCny:min.cny}
}
function publicAddress(raw){
 if(!raw)return ''
 try{
  const u=new URL(raw)
  if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port)return u.href
 }catch{}
 return ''
}
function destinations(r){
 if(r.demo)return {shop:'#demo/shop/'+r.shop,product:'#demo/product/'+r.id}
 const shop=publicAddress(r.shopUrl)
 const product=publicAddress(r.productUrl??r.source)
 return {shop,product:product===shop?'':product}
}
function visit(url,text,style='',meta=null){
 const attrs=meta?` data-offer="${meta.id}" data-risk="${meta.risk?1:0}" data-title="${esc(meta.title||'')}" data-fee="${esc(meta.fee||'')}"`:''
 return `<a class="visit ${style}" href="${esc(url)}"${attrs} target="_blank" rel="noopener noreferrer nofollow" referrerpolicy="no-referrer" title="${esc(url.startsWith('#demo/')?'打开站内演示页':url)}">${esc(text)} <span aria-hidden="true">↗</span></a>`
}
function riskDay(){
 const d=new Date()
 return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')
}
const isRiskDismissed=()=>localStorage.riskDismissedDay===riskDay()
function trackClick(id){
 if(!id)return
 const payload=JSON.stringify({id:Number(id)})
 try{
  if(navigator.sendBeacon){navigator.sendBeacon('/api/click',payload);return}
 }catch{}
 fetch('/api/click',{method:'POST',headers:{'Content-Type':'application/json'},body:payload,keepalive:true}).catch(()=>{})
}
function openRiskDialog(a){
 const href=a.href
 let host=href
 try{host=new URL(href).hostname}catch{}
 const fee=a.dataset.fee
 $('#riskBody').innerHTML=`<p>即将打开第三方页面（${esc(a.dataset.title||'商家链接')}）：</p>
 <div class="risk-domain">${esc(host)}</div>
 ${fee?`<p class="notice">通道费提示：${esc(fee)}</p>`:''}
 <ul class="risk-list">
  <li>请核对目标域名、规格、有效期限与实际成交价（含通道手续费）。</li>
  <li>成品号、合租、代充存在封禁或找回风险，请勿向任何人提供密码或验证码。</li>
  <li>价栈 AI 仅提供比价与信息分享，不参与交易，不提供担保或售后。</li>
 </ul>
 <label class="risk-check"><input type="checkbox" id="skipRiskToday"> 今日不再提示</label>
 <div class="risk-actions">
  <button type="button" id="cancelRisk">取消</button>
  <a id="confirmRiskLink" class="visit primary" href="${esc(href)}" target="_blank" rel="noopener noreferrer nofollow" referrerpolicy="no-referrer">已知晓，继续前往 ↗</a>
 </div>`
 $('#cancelRisk').onclick=()=>riskModal.close()
 $('#confirmRiskLink').onclick=()=>{
  if($('#skipRiskToday')?.checked)localStorage.riskDismissedDay=riskDay()
  trackClick(a.dataset.offer)
  setTimeout(()=>riskModal.close(),0)
 }
 riskModal.showModal()
}
function effectivePrice(r){return r.price*(1+(r.feeRate||0))}
function feeSummary(r){
 if(!r.feeRate&&!r.feeNote)return ''
 const parts=[]
 if(r.feeRate>0)parts.push(`含通道费约 ${price(effectivePrice(r))}（+${+(r.feeRate*100).toFixed(2)}%）`)
 if(r.feeNote)parts.push(r.feeNote)
 return parts.join(' · ')
}
function quoteRow(r){
 const {shop,product}=destinations(r)
 const links=[shop,product].filter(Boolean)
 const domains=r.demo?'站内演示':[...new Set(links.map(url=>new URL(url).hostname))].join(' · ')
 const risky=!r.demo&&(['成品号','合租','代充'].includes(r.kind)||r.price>=30)
 const fee=feeSummary(r)
 const meta=r.demo?null:{id:r.id,risk:risky,title:r.name+' · '+r.model,fee}
 const actions=[
  shop?visit(shop,'进入店铺',product?'secondary':'primary',meta):'',
  product?visit(product,'查看商品','primary',meta):''
 ].join('')
 const ts=r.checked||r.updated
 const shopHref=r.demo?'#demo/shop/'+r.shop:'#shop/'+r.shop
 return `<div class="quote">
  <div class="seller">
   <div class="seller-head"><b>${shop?visit(shop,r.name,'storeName',meta):esc(r.name)}</b><span class="shop-badge">收录 ${includedDays(r.shopCreated)} 天</span><a class="shop-profile" href="${shopHref}">店内报价</a></div>
   <small>${sourceType(r)}${r.state?' · 有货':''} · <time title="${date(ts)}">${relTime(ts)}</time>${r.clicks?` · 近7日 ${r.clicks} 次访问`:''}</small>
   <small>质保 · ${esc(r.warranty||'商家未注明')}</small>
   ${fee?`<small class="fee-tag">${esc(fee)}</small>`:''}
  </div>
  <div class="quote-price"><em>${money(r.price)}</em><button data-hist="${r.id}">历史</button><button data-report="${r.id}">纠错</button></div>
  <small class="domain">${esc(domains)}</small>
  <div class="destinations">${actions||'<small>商家暂未提供链接</small>'}</div>
 </div>${listing(r)}`
}
function openDetail(g,page=false){
 detail=g
 const rows=g.rows,r=rows[0]
 const ref=officialRef(r)
 let officialHtml=''
 if(ref){
  const diff=ref.baseCny&&r.price<ref.baseCny?` · 当前最低较${ref.base.name}官价省 ${price(ref.baseCny-r.price)}（约 ${(r.price/ref.baseCny*10).toFixed(1)} 折）`:''
  const minText=ref.min&&ref.min.code!==ref.base.code?` · 官价最低区（${ref.min.name}）约 ${price(ref.minCny)}`:''
  officialHtml=`<div class="official-bar"><span>${ref.baseCny?`官方参考价（${ref.base.name}）约 <b>${price(ref.baseCny)}</b>/${r.unit}${minText}${diff}`:`官方标价参考：${ref.base.cc} ${ref.base.price}/${r.unit}`}</span><button type="button" data-open-official="${esc(ref.item.id)}">查看各区官价 ›</button></div>`
 }
 const shareUrl=location.origin+location.pathname+'#product/'+encodeURIComponent(g.id)
 const picked=compareIds.includes(g.id)
 const content=`<h2>${esc(r.model)}</h2><p>${r.demo?'演示数据 · ':''}${r.category} · ${r.kind} · 每${r.unit}</p>
 <div class="actions">
  <button class="view" id="targetPrice">设置到价提醒</button>
  <button type="button" class="cmp-btn ${picked?'picked':''}" id="detailCmp">${picked?'已加入对比':'+ 加入横向对比'}</button>
  <button type="button" id="copyLink">复制分享链接</button>
  ${page?'':`<a href="#product/${encodeURIComponent(g.id)}">打开完整详情 ↗</a>`}
 </div>
 ${officialHtml}
 <div class="metrics">${[['最低价',r.price],['市场均价',g.mean],['最高价',rows.at(-1).price]].map(([t,p])=>`<div>${t}<b>${price(p)}</b></div>`).join('')}</div>
 <div class="top"><b>均价走势</b><div id="periods"></div></div><div id="curve"></div>
 <small>各报价日取每店最后一次报价求均值，缺报日跳过。涨跌幅按区间首末报价日计算。</small>
 ${['成品号','合租','代充'].includes(r.kind)?'<p class="notice">请先核对平台条款、账号归属、使用期限与售后保障。请勿向商家提供密码或验证码。</p>':''}
 <p class="notice">本站独立比价，不参与交易。收录不代表推荐或担保，商品可用性和售后请自行核实。<button class="legal">免责声明</button></p>
 <h3 class="quote-title">店铺报价 · ${rows.length} 家</h3>
 <small class="jump-note">${r.demo?'以下为虚构店铺，链接仅打开站内演示页。':'点击链接将在新标签页打开第三方网站，请核对域名和成交价。'}</small>
 ${rows.length>1?`<div class="detail-filters">
  <label><input type="checkbox" id="dfWarranty"> 仅看有质保</label>
  <label><input type="checkbox" id="dfLinked"> 仅看有链接</label>
  <input type="number" id="dfMin" min="0" step="any" placeholder="最低价" aria-label="最低价">
  <input type="number" id="dfMax" min="0" step="any" placeholder="最高价" aria-label="最高价">
  <select id="dfSort" aria-label="报价排序"><option value="price">标价升序</option><option value="total">含费到手价</option><option value="fresh">最近更新</option></select>
  <span class="df-count" id="dfCount">显示 ${rows.length} / ${rows.length} 家</span>
 </div>`:''}
 <div id="quoteList"></div><div id="hist"></div>`
 if(page){$('#productPage').innerHTML='<button id="returnHome">‹ 返回行情</button>'+content;$('#returnHome').onclick=leavePage}else show(content)
 const container=page?$('#productPage'):panel
 const renderQuotes=()=>{
  const onlyW=container.querySelector('#dfWarranty')?.checked
  const onlyL=container.querySelector('#dfLinked')?.checked
  const minP=Number(container.querySelector('#dfMin')?.value||'')
  const maxP=Number(container.querySelector('#dfMax')?.value||'')
  const mode=container.querySelector('#dfSort')?.value||'price'
  let list=rows.filter(x=>{
   if(onlyW&&!x.warranty)return false
   if(onlyL){const d=destinations(x);if(!d.shop&&!d.product)return false}
   if(container.querySelector('#dfMin')?.value&&x.price<minP)return false
   if(container.querySelector('#dfMax')?.value&&x.price>maxP)return false
   return true
  })
  if(mode==='total')list=[...list].sort((a,b)=>effectivePrice(a)-effectivePrice(b))
  else if(mode==='fresh')list=[...list].sort((a,b)=>(b.checked||b.updated)-(a.checked||a.updated))
  else list=[...list].sort((a,b)=>a.price-b.price)
  const cnt=container.querySelector('#dfCount')
  if(cnt)cnt.textContent=`显示 ${list.length} / ${rows.length} 家`
  container.querySelector('#quoteList').innerHTML=list.map(quoteRow).join('')||'<p class="notice">当前筛选条件下暂无匹配店铺报价，请放宽条件重试。</p>'
 }
 for(const id of ['#dfWarranty','#dfLinked','#dfMin','#dfMax','#dfSort']){
  const el=container.querySelector(id)
  if(el)el.oninput=el.onchange=renderQuotes
 }
 renderQuotes()
 drawDetail()
 container.querySelector('#targetPrice').onclick=()=>setTarget(g)
 container.querySelector('#copyLink').onclick=()=>copyText(shareUrl,'已复制商品比价链接')
 container.querySelector('#detailCmp').onclick=e=>{
  toggleCompare(g.id)
  const on=compareIds.includes(g.id)
  e.target.classList.toggle('picked',on)
  e.target.textContent=on?'已加入对比':'+ 加入横向对比'
 }
}

// Compare tray & matrix
function buildAllGroups(){
 const map=new Map()
 for(const r of data.rows){
  const id=rowKey(r)
  if(!map.has(id))map.set(id,{id,rows:[],time:0})
  const g=map.get(id)
  g.rows.push(r)
  g.time=Math.max(g.time,r.checked||r.updated)
 }
 const list=[...map.values()]
 list.forEach(aggregate)
 return list
}
function toggleCompare(id){
 const idx=compareIds.indexOf(id)
 if(idx>=0){
  compareIds.splice(idx,1)
  toast('已移出对比栏')
 }else{
  if(compareIds.length>=4){toast('最多同时对比 4 款规格');return}
  compareIds.push(id)
  toast(`已加入对比（${compareIds.length}/4）`)
 }
 renderCompareTray()
 render()
}
function renderCompareTray(){
 const tray=$('#compareTray')
 if(!tray||!data)return
 const all=new Map(buildAllGroups().map(g=>[g.id,g]))
 compareIds=compareIds.filter(id=>all.has(id))
 if(!compareIds.length){tray.hidden=true;tray.replaceChildren();return}
 tray.hidden=false
 tray.innerHTML=`<div class="compare-items">${compareIds.map(id=>{
  const r=all.get(id).rows[0]
  return `<span class="compare-pill">${esc(r.model)} · ${esc(r.kind)}<button type="button" data-uncompare="${esc(id)}" aria-label="移除对比">×</button></span>`
 }).join('')}</div>
 <button type="button" id="clearCompare">清空</button>
 <button type="button" class="primary" id="runCompare">开始对比 (${compareIds.length})</button>`
 $('#clearCompare').onclick=()=>{compareIds=[];renderCompareTray();render()}
 $('#runCompare').onclick=openCompare
}
function openCompare(){
 const all=new Map(buildAllGroups().map(g=>[g.id,g]))
 const items=compareIds.map(id=>all.get(id)).filter(Boolean)
 if(!items.length)return
 const bestMin=Math.min(...items.map(g=>g.rows[0].price))
 const bestMean=Math.min(...items.map(g=>g.mean))
 const maxShops=Math.max(...items.map(g=>g.rows.length))
 const cols=items.map(g=>{
  const r=g.rows[0]
  const wRow=g.rows.find(x=>x.warranty)
  const ref=officialRef(r)
  return {g,r,wRow,ref}
 })
 show(`<h2>跨规格横向对比（${items.length} 款）</h2>
 <div class="scroll"><table class="cmp-table">
 <thead><tr><th>对比维度</th>${cols.map(({r})=>`<th>${esc(r.model)}<small>${esc(r.category)} · 每${esc(r.unit)}</small></th>`).join('')}</tr></thead>
 <tbody>
  <tr><th>购买方式</th>${cols.map(({r})=>`<td><span class="badge k${data.kinds.indexOf(r.kind)}">${esc(r.kind)}</span></td>`).join('')}</tr>
  <tr><th>最低价</th>${cols.map(({r})=>`<td class="${r.price===bestMin?'cmp-best':''}">${money(r.price)} / ${esc(r.unit)}${r.price===bestMin&&items.length>1?' · 最优':''}</td>`).join('')}</tr>
  <tr><th>质保最低价</th>${cols.map(({wRow})=>`<td>${wRow?money(wRow.price)+' <small>'+esc(wRow.warranty)+'</small>':'<small>暂无标注</small>'}</td>`).join('')}</tr>
  <tr><th>市场均价</th>${cols.map(({g})=>`<td class="${g.mean===bestMean?'cmp-best':''}">${price(g.mean)}</td>`).join('')}</tr>
  <tr><th>最高价</th>${cols.map(({g})=>`<td>${price(g.rows.at(-1).price)}</td>`).join('')}</tr>
  <tr><th>近 30 天涨跌</th>${cols.map(({g})=>`<td>${g.pct30==null?'<small>数据不足</small>':`<span class="${g.pct30>0?'up':'down'}">${g.pct30>0?'+':''}${g.pct30.toFixed(1)}%</span>`}</td>`).join('')}</tr>
  <tr><th>官方参考价</th>${cols.map(({r,ref})=>`<td>${ref?.baseCny?`${price(ref.baseCny)}<small>${r.price<ref.baseCny?`省 ${price(ref.baseCny-r.price)}（${(r.price/ref.baseCny*10).toFixed(1)} 折）`:'高于官价'}</small>`:'<small>暂无对照</small>'}</td>`).join('')}</tr>
  <tr><th>在售店铺</th>${cols.map(({g})=>`<td class="${g.rows.length===maxShops&&items.length>1?'cmp-best':''}">${g.rows.length} 家</td>`).join('')}</tr>
  <tr><th>最近更新</th>${cols.map(({g})=>`<td>${relTime(g.latest)}</td>`).join('')}</tr>
  <tr><th>操作</th>${cols.map(({g})=>`<td><button type="button" class="view" data-cmp-open="${esc(g.id)}">查看详情 ›</button></td>`).join('')}</tr>
 </tbody></table></div>`,{wide:true})
 panel.querySelectorAll('[data-cmp-open]').forEach(btn=>btn.onclick=()=>{
  const g=all.get(btn.dataset.cmpOpen)
  if(g)openDetail(g)
 })
}

// Market pulse strip (auto-computed insights)
function renderPulse(){
 const el=$('#pulse')
 if(!el||!data?.rows?.length){if(el)el.innerHTML='';return}
 const all=buildAllGroups()
 const cards=[]
 const drops=all.filter(g=>g.pct30!=null&&g.pct30<0).sort((a,b)=>a.pct30-b.pct30)
 if(drops[0]){
  const g=drops[0],r=g.rows[0]
  cards.push({kicker:'📉 近 30 天最大跌幅',title:`${r.model} · ${r.kind}`,badge:`${g.pct30.toFixed(1)}%`,good:true,sub:`最低 ${money(r.price)}/${r.unit}`,id:g.id})
 }
 const savings=all.map(g=>{
  const r=g.rows[0],ref=officialRef(r)
  if(!ref?.baseCny||r.kind==='合租'||r.price>=ref.baseCny)return null
  return {g,r,savePct:(1-r.price/ref.baseCny)*100,saveAmt:ref.baseCny-r.price}
 }).filter(Boolean).sort((a,b)=>b.savePct-a.savePct)
 if(savings[0]){
  const {g,r,savePct,saveAmt}=savings[0]
  cards.push({kicker:'🏷️ 较官价最省参考',title:`${r.model} · ${r.kind}`,badge:`省 ${Math.round(savePct)}%`,good:true,sub:`省 ${price(saveAmt)} · 最低 ${money(r.price)}`,id:g.id})
 }
 const hot=[...all].sort((a,b)=>(b.clicks-a.clicks)||(b.rows.length-a.rows.length))[0]
 if(hot){
  const r=hot.rows[0]
  cards.push({kicker:hot.clicks>0?'🔥 近 7 日最受关注':'🏪 最多店铺比价',title:`${r.model} · ${r.kind}`,badge:hot.clicks>0?`${hot.clicks} 次访问`:`${hot.rows.length} 家比价`,good:false,sub:`最低 ${money(r.price)}/${r.unit}`,id:hot.id})
 }
 el.innerHTML=cards.map(c=>`<button type="button" class="pulse-card" data-pulse-id="${esc(c.id)}"><div class="pc-meta"><div class="pc-kicker">${c.kicker}</div><div class="pc-title">${esc(c.title)}</div></div><div class="pc-val"><span class="pc-badge ${c.good?'good':''}">${esc(c.badge)}</span><div class="pc-sub">${esc(c.sub)}</div></div></button>`).join('')
}

// Cost calculator (API Token estimator + Multi-currency Subscription FX converter)
let calcTab='api'
function openCalculator(tab=calcTab){
 calcTab=tab
 const apiOffers=(data?.rows||[]).filter(r=>r.category==='API 模型'||r.kind==='API 计费'||r.unit.includes('Token'))
 const fx=officialData?.fx||{}
 const currencies=['USD','GBP','JPY','EUR','TRY','BRL','INR','HKD','SGD','KRW','CAD','AUD'].filter(c=>!fx.rates||fx.rates[c])
 show(`<h2>AI 成本计算器</h2>
 <div class="tabs">
  <button type="button" class="${calcTab==='api'?'on':''}" data-calc-tab="api">API Token 费用估算</button>
  <button type="button" class="${calcTab==='fx'?'on':''}" data-calc-tab="fx">外币订阅汇率折算</button>
 </div>
 <div id="calcBody"></div>`,{wide:true})
 panel.querySelectorAll('[data-calc-tab]').forEach(btn=>btn.onclick=()=>openCalculator(btn.dataset.calcTab))
 const body=$('#calcBody')
 if(calcTab==='api'){
  body.innerHTML=`<p><small>按每百万 Token 人民币单价估算单次与月度 API 花费，并自动对比站内已收录的 API 模型报价。</small></p>
  <div class="calc-grid">
   <label class="calc-field">输入单价（元 / 百万 Token）<input type="number" id="cInPrice" min="0" step="0.01" value="2"></label>
   <label class="calc-field">输出单价（元 / 百万 Token）<input type="number" id="cOutPrice" min="0" step="0.01" value="8"></label>
   <label class="calc-field">单次平均输入（千 Token）<input type="number" id="cInK" min="0" step="0.5" value="2"></label>
   <label class="calc-field">单次平均输出（千 Token）<input type="number" id="cOutK" min="0" step="0.5" value="1"></label>
   <label class="calc-field">每月调用次数<input type="number" id="cCalls" min="1" step="100" value="3000"></label>
   <label class="calc-field">快速套用站内模型单价<select id="cPreset"><option value="">自定义输入/输出单价</option>${apiOffers.map((r,i)=>`<option value="${i}">${esc(r.model)} · ${money(r.price)}/${esc(r.unit)}</option>`).join('')}</select></label>
  </div>
  <div class="calc-result" id="apiResult"></div>
  ${apiOffers.length?'<h3>同用量下站内已收录 API 报价参考</h3><div class="calc-bars" id="apiBars"></div>':''}`
  const compute=()=>{
   const inP=Math.max(0,Number($('#cInPrice').value)||0)
   const outP=Math.max(0,Number($('#cOutPrice').value)||0)
   const inK=Math.max(0,Number($('#cInK').value)||0)
   const outK=Math.max(0,Number($('#cOutK').value)||0)
   const calls=Math.max(1,Number($('#cCalls').value)||1)
   const perCall=(inK*inP+outK*outP)/1000
   const monthly=perCall*calls
   const per1k=perCall*1000
   $('#apiResult').innerHTML=`<div>单次调用成本<b>${price(perCall)}</b></div><div>每千次调用<b>${price(per1k)}</b></div><div>月度预估总费<b>${price(monthly)}</b></div>`
   const bars=$('#apiBars')
   if(bars){
    const grouped=new Map()
    for(const r of apiOffers){
     const cur=grouped.get(r.model)||{model:r.model,inP:null,outP:null}
     if(r.unit.includes('输入'))cur.inP=cur.inP==null?r.price:Math.min(cur.inP,r.price)
     else if(r.unit.includes('输出'))cur.outP=cur.outP==null?r.price:Math.min(cur.outP,r.price)
     else cur.inP=cur.inP==null?r.price:Math.min(cur.inP,r.price)
     grouped.set(r.model,cur)
    }
    const list=[...grouped.values()].map(m=>{
     const ip=m.inP??(m.outP*0.25),op=m.outP??(m.inP*3)
     const est=((inK*ip+outK*op)/1000)*calls
     return {model:m.model,est,note:`参考输入 ${price(ip)} / 输出 ${price(op)}`}
    }).sort((a,b)=>a.est-b.est)
    const maxEst=Math.max(...list.map(x=>x.est),0.01)
    bars.innerHTML=list.map(x=>`<div class="calc-bar-row"><span><b>${esc(x.model)}</b><small>${x.note}</small></span><meter class="calc-meter" min="0" max="100" value="${Math.max(4,Math.round(x.est/maxEst*100))}"></meter><em>${price(x.est)}/月</em></div>`).join('')
   }
  }
  $('#cPreset').onchange=e=>{
   const r=apiOffers[Number(e.target.value)]
   if(!r)return
   if(r.unit.includes('输入'))$('#cInPrice').value=r.price
   else if(r.unit.includes('输出'))$('#cOutPrice').value=r.price
   else $('#cInPrice').value=r.price
   compute()
  }
  for(const id of ['#cInPrice','#cOutPrice','#cInK','#cOutK','#cCalls'])$(id).oninput=compute
  compute()
 }else{
  body.innerHTML=`<p><small>结合欧洲央行（ECB）实时参考汇率，快速把各区外币订阅换算为月均人民币成本。</small></p>
  <div class="calc-grid">
   <label class="calc-field">原币标价<input type="number" id="fxAmt" min="0.01" step="0.01" value="19.99"></label>
   <label class="calc-field">币种<select id="fxCc">${currencies.map(c=>`<option>${c}</option>`).join('')}</select></label>
   <label class="calc-field">计费周期<select id="fxCycle"><option value="1">月付（1 个月）</option><option value="3">季付（3 个月）</option><option value="12">年付（12 个月）</option></select></label>
   <label class="calc-field">银行卡/支付汇损 %<input type="number" id="fxFee" min="0" max="20" step="0.1" value="1.5"></label>
  </div>
  <div class="calc-result" id="fxResult"></div>
  <small>${fx.day?'参考汇率来源：欧洲央行 '+esc(fx.day):'当前暂无实时汇率缓存，请稍后刷新重试'}</small>`
  const compute=()=>{
   const amt=Math.max(0,Number($('#fxAmt').value)||0)
   const cc=$('#fxCc').value
   const months=Number($('#fxCycle').value)||1
   const fee=Math.max(0,Number($('#fxFee').value)||0)/100
   const raw=toCny(amt,cc,fx.rates)
   if(!raw){$('#fxResult').innerHTML='<div>折合人民币<b>暂无汇率</b></div>';return}
   const total=raw*(1+fee)
   $('#fxResult').innerHTML=`<div>汇率直算总额<b>${price(raw)}</b></div><div>含汇损实付估算<b>${price(total)}</b></div><div>折合每月成本<b>${price(total/months)}/月</b></div>`
  }
  for(const id of ['#fxAmt','#fxCc','#fxCycle','#fxFee'])$(id).oninput=$(id).onchange=compute
  compute()
 }
}

const fresh=$('#fresh'),originFilter=$('#origin')
const sectors=['全部行情','账号与合租','订阅与代充','API 计费','其他服务']
const segment=r=>r.category==='API 模型'||r.kind==='API 计费'?3:['成品号','合租'].includes(r.kind)?1:['独享订阅','代充','兑换码'].includes(r.kind)?2:4
const sourceType=r=>r.demo?'演示':r.state?'定时复查':r.source?'链接收录':'其他报价'
let sector=0,hydrated=false
function parseQuery(raw){
 const include=[],exclude=[]
 for(const token of raw.trim().toLowerCase().split(/\s+/).filter(Boolean)){
  if(token.startsWith('-')&&token.length>1)exclude.push(token.slice(1))
  else include.push(token)
 }
 return {include,exclude}
}
function matchRow(r,{include,exclude}){
 if(!include.length&&!exclude.length)return true
 const hay=(r.model+' '+(r.original||'')+' '+r.kind+' '+r.category+' '+r.name+' '+(r.warranty||'')).toLowerCase()
 return include.every(t=>hay.includes(t))&&!exclude.some(t=>hay.includes(t))
}
function readUrlState(){
 const p=new URLSearchParams(location.search)
 if(p.has('fav'))favorites=p.get('fav')==='1'
 if(p.has('mode')&&['group','flat'].includes(p.get('mode')))viewMode=p.get('mode')
 if(p.has('sector')){const s=Number(p.get('sector'));if(s>=0&&s<sectors.length)sector=s}
 if(p.has('cat')&&data.categories.includes(p.get('cat')))cat=p.get('cat')
 if(p.has('kind')&&data.kinds.includes(p.get('kind')))kind=p.get('kind')
 if(p.has('q'))search.value=p.get('q')
 if(p.has('unit')){const i=[...unit.options].findIndex(o=>o.value===p.get('unit'));if(i>0)unit.selectedIndex=i}
 if(p.has('fresh')){const i=[...fresh.options].findIndex(o=>o.value===p.get('fresh'));if(i>=0)fresh.selectedIndex=i}
 if(p.has('origin')){const i=[...originFilter.options].findIndex(o=>o.value===p.get('origin'));if(i>=0)originFilter.selectedIndex=i}
 if(p.has('sort')){const i=Number(p.get('sort'));if(i>=0&&i<sort.options.length)sort.selectedIndex=i}
}
function syncUrlState(){
 if(!hydrated)return
 const p=new URLSearchParams()
 if(favorites)p.set('fav','1')
 if(viewMode==='flat')p.set('mode','flat')
 if(sector)p.set('sector',String(sector))
 if(cat)p.set('cat',cat)
 if(kind)p.set('kind',kind)
 if(search.value.trim())p.set('q',search.value.trim())
 if(unit.selectedIndex>0)p.set('unit',unit.value)
 if(fresh.selectedIndex>0)p.set('fresh',fresh.value)
 if(originFilter.selectedIndex>0)p.set('origin',originFilter.value)
 if(sort.selectedIndex>0)p.set('sort',String(sort.selectedIndex))
 const qs=p.toString()
 const next=location.pathname+(qs?'?'+qs:'')+location.hash
 if(next!==location.pathname+location.search+location.hash)history.replaceState(null,'',next)
}
function renderFilterChips(){
 const box=$('#activeFilters')
 if(!box)return
 const chips=[]
 if(favorites)chips.push({k:'fav',label:'仅看我的收藏'})
 if(sector)chips.push({k:'sector',label:'专区：'+sectors[sector]})
 if(cat)chips.push({k:'cat',label:'类型：'+cat})
 if(kind)chips.push({k:'kind',label:'方式：'+kind})
 if(unit.selectedIndex>0)chips.push({k:'unit',label:'单位：'+unit.value})
 if(fresh.selectedIndex>0)chips.push({k:'fresh',label:fresh.options[fresh.selectedIndex].text})
 if(originFilter.selectedIndex>0)chips.push({k:'origin',label:'来源：'+originFilter.value})
 if(search.value.trim())chips.push({k:'q',label:'搜索：'+search.value.trim()})
 if(sort.selectedIndex>0)chips.push({k:'sort',label:'排序：'+sort.options[sort.selectedIndex].text})
 if(!chips.length){box.hidden=true;box.replaceChildren();return}
 box.hidden=false
 box.innerHTML=chips.map(c=>`<button type="button" class="filter-chip" data-clear-filter="${c.k}">${esc(c.label)} <span aria-hidden="true">×</span></button>`).join('')+'<button type="button" class="filter-reset" id="resetAllFilters">重置全部</button>'
 $('#resetAllFilters').onclick=()=>reset()
}
$('#category').onchange=e=>{cat=e.target.value;render()}
fresh.onchange=originFilter.onchange=render
function render(){
 $('#clearSearch').hidden=!search.value.trim()
 $('#modeGroup').classList.toggle('on',viewMode==='group')
 $('#modeFlat').classList.toggle('on',viewMode==='flat')
 $('#segments').innerHTML=sectors.map((name,i)=>`<button data-sector="${i}" class="${sector===i?'active':''}"><span>${['◈','◎','◇','⌘','✦'][i]}</span>${name}<b>${data.rows.filter(r=>!i||segment(r)===i).length}</b></button>`).join('')
 $('#scopeName').textContent=favorites?'我的收藏':sectors[sector]

 $('#home').classList.toggle('on',!favorites)
 $('#fav').classList.toggle('on',favorites)
 const category=$('#category')
 if(!category.options.length)category.innerHTML='<option value="">全部类型</option>'+options(data.categories)
 category.value=cat
 $('#kinds').innerHTML=['',...data.kinds.filter(k=>k!=='未分类'||data.rows.some(r=>r.kind===k))].map(k=>`<button class="${k===kind?'on':''}" data-kind="${k}">${k||'全部方式'}</button>`).join('')
 const parsed=parseQuery(search.value)
 const map=new Map()
 for(const r of data.rows){
  const id=JSON.stringify([r.model,r.category,r.unit,r.demo,r.kind])
  if(sector&&segment(r)!==sector||+fresh.value&&Date.now()-(r.checked||r.updated)>+fresh.value*3600000||originFilter.value&&sourceType(r)!==originFilter.value)continue
  if(cat&&r.category!==cat||kind&&r.kind!==kind||unit.selectedIndex>0&&unit.value!==r.unit||favorites&&!stars.has(id))continue
  if(!map.has(id))map.set(id,{id,rows:[],time:0})
  const g=map.get(id)
  g.rows.push(r)
  g.time=Math.max(g.time,r.checked||r.updated)
 }
 groups=[...map.values()].filter(g=>g.rows.some(r=>matchRow(r,parsed)))
 groups.forEach(aggregate)
 flatRows=groups.flatMap(g=>g.rows.filter(r=>matchRow(r,parsed)).map(r=>({r,g})))
 const visible=groups.flatMap(g=>g.rows)
 $('#summary').textContent=visible.length+' 条报价 · '+new Set(visible.map(r=>r.shop)).size+' 家店铺'
 const sorts=[null,(a,b)=>a.rows[0].price-b.rows[0].price,(a,b)=>b.rows[0].price-a.rows[0].price,(a,b)=>b.time-a.time,(a,b)=>a.mean-b.mean,(a,b)=>b.rows.length-a.rows.length,(a,b)=>b.clicks-a.clicks]
 if(sort.selectedIndex)groups.sort(sorts[sort.selectedIndex])
 pick.innerHTML=options(groups.map(({rows:[r]})=>escLabel(r)))
 pick.selectedIndex=Math.max(0,groups.findIndex(g=>g.id===featured?.id))
 preview()
 renderFilterChips()
 const head=$('#tableHead')
 if(viewMode==='group'){
  head.innerHTML=`<tr><th id="title">${favorites?'我的收藏':'产品 / 模型'} (${groups.length})</th><th>购买方式</th><th>最低价</th><th>市场均价 <button type="button" class="info-dot" data-info="mean" aria-label="市场均价说明">?</button></th><th>近 30 天均价走势 <button type="button" class="info-dot" data-info="trend" aria-label="均价走势说明">?</button></th><th>店铺数</th><th>操作</th></tr>`
  $('tbody').innerHTML=groups.map(({id,rows,mean,latest},i)=>{
   const r=rows[0],symbol=['ChatGPT','Claude','Gemini','Cursor','Midjourney'].findIndex(s=>r.model.startsWith(s))
   const wRow=!r.warranty?rows.find(x=>x.warranty):null
   const ref=officialRef(r)
   const refTag=ref?.baseCny&&r.kind!=='合租'?`<small class="save-tag">官价约 ${price(ref.baseCny)}</small>`:''
   const wTag=wRow?`<small class="w-min">质保最低 ${money(wRow.price)}</small>`:''
   const picked=compareIds.includes(id)
   return `<tr class="group-row clickable" data-row-view="${i}"><td><div class="product"><div class="logo c${symbol}">${['✺','✳','✦','⬢','◈'][symbol]||esc(r.model.slice(0,1))}</div><div>${esc(r.model)}<small>${r.category} · ${sourceType(r)}</small></div></div></td>
   <td><span class="badge k${data.kinds.indexOf(r.kind)}">${r.kind}</span></td>
   <td><em>${money(r.price)}</em><small> / ${r.unit}</small>${wTag}${refTag}</td><td>${price(mean)}</td><td>${chart(groups[i],30,true)}</td><td>${rows.length} 家<small title="${date(latest)}">${relTime(latest)} 更新</small></td>
   <td><button class="star ${stars.has(id)?'chosen':''}" aria-label="收藏" data-star="${i}">${stars.has(id)?'★':'☆'}</button><button type="button" class="cmp-btn ${picked?'picked':''}" data-compare="${i}">${picked?'已选':'对比'}</button><button class="view" data-view="${i}">比价 ›</button></td></tr>`
  }).join('')||`<tr><td colspan="7" class="empty-state"><p>${favorites?'你还没有收藏任何产品规格，点击列表中的 ☆ 即可快速收藏。':'当前筛选条件下暂无匹配报价。'}</p><button type="button" class="view" id="emptyReset">${favorites?'去逛价格总览':'重置筛选条件'}</button></td></tr>`
 }else{
  const flatSorts=[null,(a,b)=>a.r.price-b.r.price,(a,b)=>b.r.price-a.r.price,(a,b)=>(b.r.checked||b.r.updated)-(a.r.checked||a.r.updated),(a,b)=>effectivePrice(a.r)-effectivePrice(b.r),(a,b)=>b.g.rows.length-a.g.rows.length,(a,b)=>(b.r.clicks||0)-(a.r.clicks||0)]
  if(sort.selectedIndex)flatRows.sort(flatSorts[sort.selectedIndex])
  head.innerHTML=`<tr><th id="title">全部报价明细 (${flatRows.length})</th><th>店铺与收录</th><th>质保与渠道费</th><th>标价 / 到手价</th><th>更新时间</th><th>操作</th></tr>`
  $('tbody').innerHTML=flatRows.map(({r,g})=>{
   const {shop,product}=destinations(r)
   const fee=feeSummary(r)
   const risky=!r.demo&&(['成品号','合租','代充'].includes(r.kind)||r.price>=30)
   const meta=r.demo?null:{id:r.id,risk:risky,title:r.name+' · '+r.model,fee}
   const ts=r.checked||r.updated
   const shopHref=r.demo?'#demo/shop/'+r.shop:'#shop/'+r.shop
   const dest=product?visit(product,'查看商品','primary',meta):shop?visit(shop,'进入店铺','secondary',meta):''
   return `<tr class="flat-row">
    <td><div class="product"><div>${esc(r.model)} <span class="badge k${data.kinds.indexOf(r.kind)}">${esc(r.kind)}</span><small>${esc(r.category)} · ${sourceType(r)}</small></div></div></td>
    <td><b>${esc(r.name)}</b> <span class="shop-badge">收录 ${includedDays(r.shopCreated)} 天</span><small><a class="shop-profile" href="${shopHref}">店内报价</a></small></td>
    <td>${esc(r.warranty||'商家未注明')}${fee?`<small class="fee-tag">${esc(fee)}</small>`:''}</td>
    <td><em>${money(r.price)}</em><small> / ${esc(r.unit)}</small></td>
    <td><time title="${date(ts)}">${relTime(ts)}</time>${r.clicks?`<small>7日 ${r.clicks} 访问</small>`:''}</td>
    <td class="destinations">${dest}<button type="button" class="view" data-open-group="${esc(g.id)}">同款比价</button></td>
   </tr>`
  }).join('')||`<tr><td colspan="6" class="empty-state"><p>当前筛选条件下暂无匹配的单条报价。</p><button type="button" class="view" id="emptyReset">重置筛选条件</button></td></tr>`
 }
 const emptyBtn=$('#emptyReset')
 if(emptyBtn)emptyBtn.onclick=()=>reset()
 syncUrlState()
}
function escLabel(r){return r.model+' · '+r.kind+' / '+r.unit+(r.demo?' (演示)':'')}

async function refresh(){
 const [catRes,offRes]=await Promise.all([api('catalog'),api('official').catch(()=>null)])
 data=catRes
 if(offRes)officialData=offRes
 for(const r of data.rows){
  const prev=[r.model,r.category,r.unit,r.demo]
  if(stars.has(JSON.stringify(prev)))stars.add(JSON.stringify([...prev,r.kind]))
 }
 for(const id of stars)if(JSON.parse(id).length===4)stars.delete(id)
 localStorage.stars=JSON.stringify([...stars])
 if(!unit.options.length)unit.innerHTML='<option>全部单位</option>'+options(data.units)
 if(!$('#category').options.length)$('#category').innerHTML='<option value="">全部类型</option>'+options(data.categories)
 if(!hydrated){readUrlState();hydrated=true}
 $('#stats').textContent=`${new Set(data.rows.map(r=>r.shop)).size} 家店铺　 ·　${data.rows.length} 条报价　 ·　${data.rows.some(r=>r.demo)?'含演示数据，仅供体验':'人民币计价'}`
 $('#hot').innerHTML='热门搜索 '+[...new Set(data.rows.map(r=>r.model.split(' ')[0]))].slice(0,4).map(m=>`<button data-q="${esc(m)}">${esc(m)}</button>`).join('')+'<span class="search-tip">支持空格多词与 -排除词，如 ChatGPT -合租</span>'
 renderPulse()
 renderCompareTray()
 render()
}
function reset(f=false){favorites=f;sector=fresh.selectedIndex=originFilter.selectedIndex=0;kind=cat='';search.value='';unit.selectedIndex=sort.selectedIndex=0;render()}
$('#brand').onclick=()=>{leavePage();reset();window.scrollTo({top:0,behavior:'smooth'})}
$('#home').onclick=()=>{leavePage();reset()}
$('#fav').onclick=()=>{leavePage();reset(true)}
$('#calc').onclick=()=>openCalculator()
$('#clearSearch').onclick=()=>{search.value='';render();search.focus()}
search.oninput=unit.onchange=sort.onchange=render
$('#go').onclick=()=>{$('article').scrollIntoView({behavior:'smooth'});render()}
$('#modeGroup').onclick=()=>{viewMode='group';render()}
$('#modeFlat').onclick=()=>{viewMode='flat';render()}

// Keyboard shortcuts & Back to top
document.addEventListener('keydown',e=>{
 if(e.key==='/'&&!modal.open&&!riskModal?.open&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)){
  e.preventDefault();search.focus();search.select()
 }
 if(e.key==='Escape'&&document.activeElement===search&&search.value){
  search.value='';render();search.blur()
 }
})
window.addEventListener('scroll',()=>{
 const btn=$('#backTop')
 if(btn)btn.hidden=window.scrollY<450
},{passive:true})
$('#backTop').onclick=()=>window.scrollTo({top:0,behavior:'smooth'})

document.addEventListener('click',async e=>{
 const outbound=e.target.closest('a.visit[data-offer]')
 if(outbound){
  const href=outbound.getAttribute('href')||''
  if(!href.startsWith('#demo/')){
   if(outbound.dataset.risk==='1'&&!isRiskDismissed()){
    e.preventDefault()
    openRiskDialog(outbound)
    return
   }
   trackClick(outbound.dataset.offer)
  }
 }
 const d=e.target.dataset
 if(d.info==='mean')toast('市场均价：同规格各在列店铺最新标价的算术平均数')
 if(d.info==='trend')toast('近 30 天均价走势：北京时间自然日每店末笔报价均值，缺报日跳过')
 if(e.target.matches('.legal'))disclaimer()
 if(e.target.matches('.guide-btn'))merchantGuide()
 if(d.openOfficial)official(d.openOfficial)
 if(d.uncompare){toggleCompare(d.uncompare);return}
 const pulseBtn=e.target.closest('[data-pulse-id]')
 if(pulseBtn){
  const g=buildAllGroups().find(x=>x.id===pulseBtn.dataset.pulseId)
  if(g)openDetail(g)
  return
 }
 const clearChip=e.target.closest('[data-clear-filter]')
 if(clearChip){
  const k=clearChip.dataset.clearFilter
  if(k==='fav')favorites=false
  if(k==='sector')sector=0
  if(k==='cat')cat=''
  if(k==='kind')kind=''
  if(k==='unit')unit.selectedIndex=0
  if(k==='fresh')fresh.selectedIndex=0
  if(k==='origin')originFilter.selectedIndex=0
  if(k==='q')search.value=''
  if(k==='sort')sort.selectedIndex=0
  render()
  return
 }
 if(d.openGroup){
  const g=buildAllGroups().find(x=>x.id===d.openGroup)
  if(g)openDetail(g)
  return
 }
 if(d.report)form('<h2>纠错与投诉</h2><p>报价 #'+d.report+' · 请说明价格、商品或图文权属问题，请勿填写敏感信息。</p><textarea name="reason" required maxlength="300"></textarea>','提交站长处理',async b=>{
  await api('report',{...b,id:+d.report});show('<h2>已收到反馈</h2>站长可在管理中心查看。');toast('反馈已提交')
 })
 if(d.resolve){await api('resolve',{id:+d.resolve});toast('已标记处理');await dashboard()}
 const tab=e.target.closest('[data-sector]')
 if(tab){sector=+tab.dataset.sector;kind=cat='';unit.selectedIndex=0;render()}

 if('q'in d){reset();search.value=d.q;render()}
 if('star'in d){
  const id=groups[d.star].id
  if(stars.has(id)){stars.delete(id);toast('已取消收藏')}
  else{stars.add(id);toast('已加入收藏')}
  localStorage.stars=JSON.stringify([...stars]);render()
  return
 }
 if('compare'in d){
  toggleCompare(groups[d.compare].id)
  return
 }
 if('view'in d){openDetail(groups[d.view]);return}
 const rowClick=e.target.closest('tr[data-row-view]')
 if(rowClick&&!e.target.closest('button,a,input,select')){
  openDetail(groups[Number(rowClick.dataset.rowView)])
  return
 }
 if('kind'in d){kind=d.kind;render()}
 if(d.days){period=+d.days;drawDetail()}
 if(d.hist){
  const el=$('#hist')
  const row=detail.rows.find(r=>r.id===Number(d.hist))
  el.innerHTML='<h3>'+esc(row.name)+' · 近期报价</h3>'+(await api('history/'+d.hist)).map(r=>`<p>${date(r.time)}　${money(r.price)}</p>`).join('')
  el.scrollIntoView({block:'nearest'})
 }
 if(d.review){
  await api('review',{id:+d.review,status:d.status})
  toast('审核状态已更新')
  await refresh();await dashboard()
 }
 if(d.lock){
  const id=+d.lock,next=d.locked!=='1'
  await api('offer-lock',{id,locked:next})
  toast(next?'已锁定报价，防自动覆盖':'已解除报价锁定')
  await refresh();await dashboard()
 }
 if(d.remove&&confirm('确定下架此报价并删除历史记录？')){
  await api('remove',{id:+d.remove});toast('报价已下架');await refresh();await dashboard()
 }
})

function form(html,submit,fn,opts){
 show(`<form>${html}<button class="primary">${submit}</button></form>`,opts)
 $('form').onsubmit=async e=>{
  e.preventDefault()
  const b=Object.fromEntries(new FormData(e.target))
  await fn(b)
 }
}
function urlInput(field,placeholder,value=''){
 return `<input type="url" name="${field}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" value="${esc(value)}" maxlength="1500" pattern="https://.+" title="请填写公开的 https:// 地址，不要包含密钥或登录信息">`
}
function manageLink(record,shop){
 const field=shop?'shopUrl':'productUrl'
 const label=shop?'店铺主页':'商品详情页'
 const current=publicAddress(record[field])
 form(`<h2>设置${label}</h2><b>${esc(record.name)}${shop?'':' · '+esc(record.model)}</b>
 ${urlInput(field,'https://…',current)}
 <small>${shop?'用于该店铺所有报价。':'仅修改此商品的跳转链接，保留原始采集来源。'}请填写可公开访问的 HTTPS 链接，清空后保存可移除入口。</small>
 ${current?visit(current,'核对当前链接'):''}`,'保存链接',async b=>{
  await api(shop?'shop-link':'product-link',shop?{shop:record.id,...b}:{id:record.id,...b})
  await refresh()
  if(location.hash.startsWith('#product/')&&detail){
   const rows=data.rows.filter(r=>rowKey(r)===detail.id)
   if(rows.length){
    const g={rows,id:detail.id}
    aggregate(g);openDetail(g,true)
   }
  }
  toast('链接已更新')
  await dashboard()
 })
 panel.insertAdjacentHTML('beforeend','<button id="back">返回管理中心</button>')
 $('#back').onclick=dashboard
}
function manageFee(record){
 const pct=record.feeRate?+(record.feeRate*100).toFixed(2):''
 form(`<h2>设置通道手续费</h2><b>${esc(record.name)}</b>
 <input type="number" name="feePct" min="0" max="50" step="0.01" placeholder="通道费率 %（如 3 表示 3%，留空或 0 表示无额外手续费）" value="${pct}">
 <input name="feeNote" maxlength="80" placeholder="说明（如：支付宝通道约 3% / 微信免手续费）" value="${esc(record.feeNote||'')}">
 <small>设置后，详情页将向用户展示预估含手续费到手价，减少跳出后的价差误解。</small>`,'保存手续费设置',async b=>{
  const rate=b.feePct?Number(b.feePct)/100:0
  await api('shop-fee',{shop:record.id,feeRate:rate,feeNote:b.feeNote||''})
  await refresh()
  toast('手续费设置已保存')
  await dashboard()
 })
 panel.insertAdjacentHTML('beforeend','<button id="back">返回管理中心</button>')
 $('#back').onclick=dashboard
}
$('#join').onclick=()=>{
 form(`<h2>商家入驻</h2><input required name="name" maxlength="30" placeholder="店铺名称">${urlInput('shopUrl','店铺主页 https://…（选填，审核后公开）')}<input required name="contact" maxlength="100" placeholder="审核联系方式，仅站长可见">`,'提交审核',async b=>{
  const prevKey=key;key=''
  try{
   const {token}=await api('apply',b)
   show(`<h2>已提交审核</h2><p>请立即保存商家密钥，仅显示一次。凭此密钥进入管理中心查看审核结果和维护报价。</p><code>${token}</code><div class="actions"><button type="button" class="view" id="copyToken">复制商家密钥</button></div>`)
   $('#copyToken').onclick=()=>copyText(token,'已复制商家密钥')
  }finally{key=prevKey}
 })
 panel.insertAdjacentHTML('beforeend','<p><small>支持后台维护、JSON 定时采价或标准 Product JSON-LD 自动接入。<button type="button" class="guide-btn">查看商家接入指南 ›</button></small></p>')
}
$('#manage').onclick=()=>{
 if(key){dashboard().catch(()=>{key='';openManageLogin()});return}
 openManageLogin()
}
function openManageLogin(){
 form('<h2>管理中心</h2><input name="key" required type="password" placeholder="站长或商家密钥"><small>本次会话期间将暂存密钥于内存，点击「退出管理」或刷新页面后自动清除。</small>','进入管理中心',async b=>{key=b.key.trim();await dashboard()})
}
async function dashboard(){
 account=await api('account',{})
 const {root,shops,status,name,id}=account
 if(!root&&status!=='已通过')return show(`<h2>${esc(name)}</h2><div class="dash-bar"><span>审核状态 · <b>${esc(status)}</b></span><button type="button" id="logoutManage">退出管理</button></div>`,{wide:false})
 const select=root?`<select name="shop"><option value="1">站长自录</option>${shops.filter(s=>s.status==='已通过').map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>`:''
 const myOffers=data.rows.filter(r=>root||r.shop===id)
 const pending=root?shops.filter(x=>x.status==='待审核'):[]
 const logs=root?account.logs:[]
 const ok=logs.filter(x=>x.result==='成功').length
 const tabsHtml=root?`<div class="tabs">
  <button type="button" class="${dashTab==='entry'?'on':''}" data-dash-tab="entry">录入与导入</button>
  <button type="button" class="${dashTab==='offers'?'on':''}" data-dash-tab="offers">报价管理 (${myOffers.length})</button>
  <button type="button" class="${dashTab==='shops'?'on':''}" data-dash-tab="shops">商家审核${pending.length?' ('+pending.length+' 待审)':''}</button>
  <button type="button" class="${dashTab==='ops'?'on':''}" data-dash-tab="ops">纠错与监控 (${account.reports.length})</button>
 </div>`:`<div class="tabs">
  <button type="button" class="${dashTab==='entry'?'on':''}" data-dash-tab="entry">录入报价</button>
  <button type="button" class="${dashTab==='offers'?'on':''}" data-dash-tab="offers">店内报价 (${myOffers.length})</button>
 </div>`
 if(!root&&!['entry','offers'].includes(dashTab))dashTab='entry'
 show(`<h2>${root?'站长中心':esc(name)}</h2>
 <div class="dash-bar"><small>${root?'站长权限 · 共 '+myOffers.length+' 条报价':'已通过审核商家 · 共 '+myOffers.length+' 条报价'}</small><button type="button" id="logoutManage">退出管理</button></div>
 ${tabsHtml}
 <div id="dashBody"></div>`,{wide:true})
 $('#logoutManage').onclick=()=>{key='';modal.close();toast('已退出管理会话')}
 panel.querySelectorAll('[data-dash-tab]').forEach(btn=>btn.onclick=()=>{dashTab=btn.dataset.dashTab;dashboard()})
 const body=$('#dashBody')

 if(dashTab==='entry'){
  body.innerHTML=`${root?'<div class="actions"><button type="button" class="primary" id="importShop">＋ 从店铺链接导入</button></div>':''}
  <form id="offerForm">${select}<div class="actions"><button type="button" class="view" id="shopLink">设置店铺主页</button><button type="button" class="view" id="shopFee">设置通道手续费</button></div>
  <input name="model" required maxlength="240" placeholder="产品及规格，如 ChatGPT Plus"><select name="category">${options(data.categories)}</select><select name="kind" aria-label="购买方式">${options(data.kinds)}</select><select name="unit">${options(data.units)}</select><input required name="price" type="number" min="0.000001" step="0.000001" placeholder="人民币单价">
  ${urlInput('productUrl','商品详情页 https://…（留空保留已有链接）')}
  <input name="warranty" maxlength="120" placeholder="质保条款，如首登 1 小时">
  <button class="primary">新增或更新同规格报价</button></form>`
  $('#offerForm').onsubmit=async e=>{
   e.preventDefault()
   const b=Object.fromEntries(new FormData(e.target))
   if(!b.productUrl)delete b.productUrl
   await api('offer',{...b,shop:+b.shop,price:+b.price})
   await refresh();toast('报价已保存');await dashboard()
  }
  const currentShopRecord=()=>{
   const shop=root?Number($('select[name="shop"]').value):id
   return root?(shop===1?{id:1,name:'站长自录',shopUrl:account.shopUrl,feeRate:account.feeRate,feeNote:account.feeNote}:shops.find(s=>s.id===shop)):account
  }
  $('#shopLink').onclick=()=>manageLink(currentShopRecord(),true)
  $('#shopFee').onclick=()=>manageFee(currentShopRecord())
  if(root)$('#importShop').onclick=()=>importShop(select)
 }else if(dashTab==='offers'){
  body.innerHTML=`<input class="dash-search" id="adminOfferSearch" placeholder="按产品名、店铺名、购买方式或编号筛选报价…" value="${esc(adminSearch)}"><div id="adminOfferList"></div>`
  const renderOfferList=()=>{
   adminSearch=$('#adminOfferSearch').value
   const q=parseQuery(adminSearch)
   const list=myOffers.filter(r=>matchRow(r,q)||('#'+r.id).includes(adminSearch.trim()))
   $('#adminOfferList').innerHTML=list.map(r=>`<div class="line"><span>#${r.id} ${esc(r.model)} · ${r.kind} · ${money(r.price)}/${r.unit}<small>${esc(r.name)}${r.locked?' · 已人工锁定（防自动覆盖）':''}</small></span>${root&&!r.demo?`<button class="lock-btn ${r.locked?'locked':''}" data-lock="${r.id}" data-locked="${r.locked?1:0}">${r.locked?'已锁定':'锁定'}</button>`:''}${r.demo?'':`<button class="view" data-edit-product="${r.id}">${r.productUrl?'修改':'补充'}商品链接</button>`}<button data-remove="${r.id}">下架</button></div>`).join('')||'<p><small>暂无匹配报价</small></p>'
   body.querySelectorAll('[data-edit-product]').forEach(btn=>btn.onclick=()=>manageLink(data.rows.find(r=>r.id===Number(btn.dataset.editProduct)),false))
  }
  $('#adminOfferSearch').oninput=renderOfferList
  renderOfferList()
 }else if(dashTab==='shops'&&root){
  body.innerHTML=`${pending.length?`<details open><summary>批量审核 · ${pending.length} 家待审</summary>${pending.map(x=>`<p><input class="audit" type="checkbox" value="${x.id}"> ${esc(x.name)} · ${esc(x.contact)}</p>`).join('')}<div class="actions"><button type="button" class="primary" data-bulk="已通过">通过所选</button><button type="button" data-bulk="已拒绝">拒绝所选</button></div></details>`:'<p><small>暂无待审核商家</small></p>'}
  <h3>全部入驻商家 (${shops.length})</h3>
  ${shops.map(s=>`<div class="line"><span>#${s.id} ${esc(s.name)} · ${s.status}<small>${esc(s.contact)}${s.feeRate?` · 通道费 ${(s.feeRate*100).toFixed(1)}%`:''}</small>${publicAddress(s.shopUrl)?`<small>${visit(s.shopUrl,new URL(s.shopUrl).hostname)}</small>`:''}</span>${['已通过','已拒绝'].map((st,i)=>`<button data-review="${s.id}" data-status="${st}">${i?'拒绝':'通过'}</button>`).join('')}</div>`).join('')||'<p><small>暂无商家记录</small></p>'}`
  body.querySelectorAll('[data-bulk]').forEach(btn=>btn.onclick=async()=>{
   const ids=[...body.querySelectorAll('.audit:checked')].map(x=>+x.value)
   if(ids.length&&confirm('将 '+ids.length+' 家商家设为'+btn.dataset.bulk+'？')){
    await api('reviews',{ids,status:btn.dataset.bulk});toast('批量审核完成');await refresh();await dashboard()
   }
  })
 }else if(dashTab==='ops'&&root){
  body.innerHTML=`<h3>纠错反馈 (${account.reports.length})</h3>
  ${account.reports.map(r=>`<div class="line"><span>报价 #${r.offer} · ${esc(r.name||'已下架')} · ${esc(r.reason)}<small>${date(r.created)}</small></span><button data-resolve="${r.id}">已处理</button></div>`).join('')||'<p><small>暂无未处理纠错</small></p>'}
  <h3>定时复查 (${account.watches.length})</h3>
  ${account.watches.length?`<div class="actions"><button type="button" class="view" id="recheck">立即复查</button></div>${account.watches.map(w=>`<div class="line"><span>#${w.offer} ${esc(w.model)}<small>${esc(w.store)} · ${Date.now()-w.checked>86400000?'已过期':esc(w.state)} · ${date(w.checked)}</small></span><button data-remove="${w.offer}">下架</button></div>`).join('')}`:'<p><small>暂无定时复查任务</small></p>'}
  <details open><summary>采集日志 · ${logs.length?'最近 '+logs.length+' 条成功率 '+Math.round(100*ok/logs.length)+'%':'暂无记录'}</summary>
  <small>按记录统计，含预览、汇率、JSON 任务及逐商品复查。缺货和待核实计入未成功。</small>
  ${logs.map(x=>`<div class="line"><span>${esc(x.source)}<small>${date(x.at)}</small></span>${esc(x.result)}</div>`).join('')}</details>`
  if($('#recheck'))$('#recheck').onclick=async e=>{e.target.disabled=true;e.target.textContent='复查中…';try{await api('recheck',{});toast('复查已完成');await refresh();await dashboard()}finally{e.target.disabled=false;e.target.textContent='立即复查'}}
 }
}

await refresh()
initExtras()

const SKU_RULES=[
 {family:'ChatGPT Plus',category:'对话助手',include:[['chatgpt','gpt','鸡批踢'],['plus']],exclude:['api']},
 {family:'ChatGPT Pro',category:'对话助手',include:[['chatgpt','gpt','鸡批踢'],['pro']],exclude:['api']},
 {family:'ChatGPT Team',category:'对话助手',include:[['chatgpt','gpt','鸡批踢'],['team','business','团队']],exclude:['api']},
 {family:'ChatGPT Go',category:'对话助手',include:[['chatgpt','gpt','鸡批踢'],['go']],exclude:['api']},
 {family:'ChatGPT 免费版',category:'对话助手',include:[['chatgpt','gpt','鸡批踢'],['免费','普号','白号']],exclude:['plus','pro','team','api']},
 {family:'Claude Max',category:'对话助手',include:[['claude','克劳德'],['max','5x','20x']],exclude:['api']},
 {family:'Claude Pro',category:'对话助手',include:[['claude','克劳德'],['pro']],exclude:['api']},
 {family:'Gemini Advanced',category:'对话助手',include:[['gemini','双子座','googleai'],['advanced','pro','ultra','one']],exclude:['api']},
 {family:'Cursor Pro',category:'编程工具',include:[['cursor'],['pro','会员','订阅']]},
 {family:'GitHub Copilot',category:'编程工具',include:[['copilot']]},
 {family:'Midjourney Basic',category:'图像生成',include:[['midjourney','mj'],['basic','基础']]},
 {family:'Midjourney Standard',category:'图像生成',include:[['midjourney','mj'],['standard','标准']]},
 {family:'Midjourney Pro',category:'图像生成',include:[['midjourney','mj'],['pro','专业']]},
 {family:'Grok SuperGrok',category:'对话助手',include:[['grok','格洛克'],['super','plus','pro','会员']]},
 {family:'Perplexity Pro',category:'搜索研究',include:[['perplexity','pplx'],['pro']]},
 {family:'Notion AI',category:'办公写作',include:[['notion'],['ai']]},
 {family:'Canva Pro',category:'设计工具',include:[['canva','可画'],['pro']]},
 {family:'DeepSeek API',category:'API 模型',include:[['deepseek'],['api','token','中转','key']]}
]
function suggest(text){
 const raw=text.normalize('NFKC').toLowerCase()
 const compact=raw.replace(/[^a-z0-9一-龥]/g,'')
 const hit=SKU_RULES.find(r=>r.include.every(grp=>grp.some(w=>compact.includes(w)))&&!(r.exclude||[]).some(w=>compact.includes(w)))
 const brand=hit?hit.family:[[/chatgpt|鸡批踢|gpt/,'ChatGPT'],[/claude|克劳德/,'Claude'],[/gemini|双子座/,'Gemini'],[/cursor/,'Cursor'],[/grok|格洛克/,'Grok'],[/midjourney/,'Midjourney']].find(([re])=>re.test(compact))?.[1]||''
 const matches=[[/合租|共享|拼车|车位/,'合租'],[/成品|独享号|独享账号|普号|白号/,'成品号'],[/代充|直充|官充/,'代充'],[/独享订阅|官方订阅/,'独享订阅'],[/兑换码|cdk|卡密/,'兑换码'],[/api计费|中转|apikey|token/,'API 计费']].filter(([re])=>re.test(compact))
 const k=matches.length===1?matches[0][1]:''
 const unitHint=[[/年付|包年|1年|12个月/,'年'],[/季付|3个月|季度/,'季'],[/月付|包月|1个月|30天/,'月'],[/周卡|7天|1周/,'周'],[/天卡|日抛|1天|24小时/,'天'],[/百万.*token/,'百万输入 Token'],[/普号|白号|成品号/,'个']].find(([re])=>re.test(compact))?.[1]||''
 const category=k==='API 计费'?'API 模型':hit?.category||(brand==='Cursor'?'编程工具':brand==='Midjourney'?'图像生成':brand?'对话助手':'')
 return {family:brand,k,category,unit:unitHint,label:[brand,k,unitHint?'每'+unitHint:''].filter(Boolean).join(' · ')||'需手动分类'}
}
function suggestForm(p){
 const form=$('#panel form'),hint=suggest(p.model||'')
 if(!hint.family&&!hint.k&&!hint.unit)return
 if(hint.category)form.elements.category.value=hint.category
 if(hint.k)form.elements.kind.value=hint.k
 if(hint.unit&&[...form.elements.unit.options].some(o=>o.value===hint.unit))form.elements.unit.value=hint.unit
 const button=document.createElement('button')
 button.type='button'
 button.textContent='建议归类 · '+hint.label+(hint.family?'（点击采用名称）':'')
 button.onclick=()=>{if(hint.family)form.elements.model.value=hint.family}
 form.elements.model.after(button)
 button.after(document.createTextNode('请保留版本、期限与权益差异，避免覆盖同店已有规格。'))
}
function rowKey(r){return JSON.stringify([r.model,r.category,r.unit,r.demo,r.kind])}
function leavePage(){
 if(/^#(product|demo|shop)\//.test(location.hash))history.replaceState(null,'',location.pathname+location.search)
 $('#productPage').hidden=true;$('#productPage').replaceChildren();$('main').hidden=false
 document.title='价栈 AI · AI 价格行情'
}
function shopPage(shopId){
 const rows=data.rows.filter(r=>!r.demo&&r.shop===shopId)
 const page=$('#productPage')
 $('main').hidden=true
 page.hidden=false
 if(!rows.length){page.innerHTML='<button id="returnHome">‹ 返回行情</button><h2>该店铺暂无在列报价</h2>';$('#returnHome').onclick=leavePage;return}
 const first=rows[0]
 const shopUrl=publicAddress(first.shopUrl)
 const fresh24=rows.filter(r=>Date.now()-(r.checked||r.updated)<86400000).length
 const withWarranty=rows.filter(r=>r.warranty).length
 const feeText=first.feeRate>0?`${+(first.feeRate*100).toFixed(2)}%${first.feeNote?' · '+first.feeNote:''}`:(first.feeNote||'无额外标注')
 document.title=first.name+' · 店铺报价 · 价栈 AI'
 page.innerHTML=`<button id="returnHome">‹ 返回行情</button>
 <div class="shop-hero">
  <div><h2>${esc(first.name)}</h2><small><span class="shop-badge">收录 ${includedDays(first.shopCreated)} 天</span>${shopUrl?' · '+esc(new URL(shopUrl).hostname):''}</small></div>
  ${shopUrl?visit(shopUrl,'进入店铺主页','primary',{id:first.id,risk:true,title:first.name,fee:feeSummary(first)}):''}
 </div>
 <div class="shop-stats">
  <div>在列报价<b>${rows.length} 条</b></div>
  <div>24h 更新<b>${fresh24} 条</b></div>
  <div>含质保说明<b>${withWarranty} 条</b></div>
  <div>通道手续费<b>${esc(feeText)}</b></div>
 </div>
 <p class="notice">店铺主页仅聚合该店在列报价，不代表认证或担保。请前往原站核对最新价格与售后条款。</p>
 <input class="shop-search" id="shopFilter" placeholder="搜索店内商品名称、购买方式或质保…">
 <div id="shopOffers"></div>`
 $('#returnHome').onclick=leavePage
 const renderShopOffers=()=>{
  const q=parseQuery($('#shopFilter').value)
  const list=rows.filter(r=>matchRow(r,q)).sort((a,b)=>a.price-b.price)
  $('#shopOffers').innerHTML=list.map(x=>{
   const prod=publicAddress(x.productUrl??x.source)
   const fee=feeSummary(x)
   return `<div class="line"><span><b>${esc(x.model)}</b><small>${x.kind} · ${x.category} · 每${x.unit} · <time title="${date(x.checked||x.updated)}">${relTime(x.checked||x.updated)}</time></small><small>质保 · ${esc(x.warranty||'商家未注明')}${fee?' · '+esc(fee):''}</small></span><em>${money(x.price)}</em><a href="#product/${encodeURIComponent(rowKey(x))}">同款比价 ›</a>${prod?visit(prod,'查看商品','secondary',{id:x.id,risk:['成品号','合租','代充'].includes(x.kind)||x.price>=30,title:x.name+' · '+x.model,fee}):''}</div>`
  }).join('')||'<p>暂无匹配的店内商品</p>'
 }
 $('#shopFilter').oninput=renderShopOffers
 renderShopOffers()
 window.scrollTo(0,0)
}
function demoDestination(type,id){
 const rows=data.rows.filter(r=>r.demo&&(type==='shop'?r.shop:r.id)===id)
 const page=$('#productPage')
 $('main').hidden=true
 page.hidden=false
 if(!rows.length){page.innerHTML='<h2>演示已结束</h2><a href="#">返回行情</a>';return}
 const r=rows[0]
 document.title=r.name+' · 站内演示'
 page.innerHTML=`<a href="#">‹ 返回行情</a><p class="notice">站内演示 · 店铺和报价均为虚构，不能下单。</p>
 <h2>${esc(r.name)}</h2>
 ${type==='product'?'<a href="#demo/shop/'+r.shop+'">查看店内全部商品 ›</a>':'<p>全部商品 · '+rows.length+' 件 · 收录 '+includedDays(r.shopCreated)+' 天</p>'}
 ${rows.map(x=>`<div class="line"><span><b>${esc(x.model)}</b><small>${x.kind} · ${x.category} · 每${x.unit}</small></span>
 <em>${money(x.price)}</em>${type==='shop'?`<a href="#demo/product/${x.id}">查看商品 ›</a>`:`<a href="#product/${encodeURIComponent(rowKey(x))}">同款比价 ›</a>`}</div>`).join('')}`
 window.scrollTo(0,0)
}
function route(){
 if(modal.open)modal.close()
 if(riskModal?.open)riskModal.close()
 leaveContent()
 function leaveContent(){
  const demo=location.hash.match(/^#demo\/(shop|product)\/(\d+)$/)
  if(demo)return demoDestination(demo[1],Number(demo[2]))
  const shop=location.hash.match(/^#shop\/(\d+)$/)
  if(shop)return shopPage(Number(shop[1]))
  if(!location.hash.startsWith('#product/'))return leavePage()
  const page=$('#productPage')
  $('main').hidden=true;page.hidden=false
  let id
  try{id=decodeURIComponent(location.hash.slice(9))}catch{}
  const rows=data.rows.filter(r=>rowKey(r)===id)
  if(!rows.length){page.innerHTML='<h2>该规格暂无有效报价</h2><a href="#">返回行情</a>';return}
  const g={rows,id}
  aggregate(g)
  openDetail(g,true)
  document.title=rows[0].model+' · 价栈 AI'
  window.scrollTo(0,0)
 }
}
async function official(selectedId=''){
 show('<h2>官方价格参考</h2><p>正在读取多产品官价与参考汇率…</p>')
 const root=panel.querySelector('p')
 const payload=await api('official')
 officialData=payload
 if(!root.isConnected)return
 const items=payload.items||[]
 const fx=payload.fx||{}
 show(`<h2>官方价格参考</h2>
 <p>覆盖主流 AI 订阅官方标价　<small>核对于 ${esc(payload.updated||'近期')} · 实际扣款以官方结算页为准</small></p>
 <select id="plan">${items.map(it=>`<option value="${esc(it.id)}">${esc(it.label)} · 每${esc(it.unit)}（${esc(it.channel)}）</option>`).join('')}</select>
 <div id="planMatch"></div>
 <div id="regions"></div>
 <p id="planNote"></p>
 <small>${fx.day?'人民币估值使用 <a target="_blank" rel="noreferrer" href="https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml">欧洲央行</a> '+esc(fx.day)+' 参考汇率':'暂无汇率，仅显示原币'}</small>`)
 if(selectedId&&items.some(it=>it.id===selectedId))$('#plan').value=selectedId
 const update=()=>{
  const item=items.find(it=>it.id===$('#plan').value)||items[0]
  if(!item)return
  $('#planNote').textContent=item.note||''
  const baseRegion=item.regions[0]
  const baseCny=toCny(baseRegion.price,baseRegion.cc,fx.rates)
  const list=item.regions.map(rg=>({...rg,cny:toCny(rg.price,rg.cc,fx.rates)})).sort((a,b)=>(a.cny??Infinity)-(b.cny??Infinity))
  $('#regions').innerHTML=list.map(x=>{
   let diff=''
   if(baseCny&&x.cny&&x.code!==baseRegion.code){
    const pct=Math.round((x.cny/baseCny-1)*100)
    if(pct<0)diff=`<span class="diff-tag">较${esc(baseRegion.name)}低 ${Math.abs(pct)}%</span>`
    else if(pct>0)diff=`<span class="diff-tag high">较${esc(baseRegion.name)}高 ${pct}%</span>`
   }
   return `<div class="line"><span><a href="${esc(x.url)}" target="_blank" rel="noreferrer">${esc(x.name)} ↗</a>${diff}<small>${esc(x.cc)} ${x.price} / ${esc(item.unit)}</small></span>${x.cny?'<em>≈ '+price(x.cny)+'</em>':''}</div>`
  }).join('')
  const matched=data?.rows?.filter(r=>r.unit===item.unit&&item.match.some(m=>r.model.toLowerCase().includes(m))).sort((a,b)=>a.price-b.price)||[]
  $('#planMatch').innerHTML=matched.length?`<div class="official-bar"><span>本站第三方收录最低：<b>${money(matched[0].price)}</b>/${esc(item.unit)}（共 ${matched.length} 条报价）</span><a href="#product/${encodeURIComponent(rowKey(matched[0]))}">去比价 ›</a></div>`:''
 }
 $('#plan').onchange=update;update()
}
function ranking(){
 const shops=new Map(),goods=new Map()
 for(const r of data.rows){
  const id=rowKey(r)
  if(!goods.has(id))goods.set(id,[])
  goods.get(id).push(r.price)
 }
 for(const r of data.rows){
  const s=shops.get(r.shop)||{id:r.shop,name:r.name,demo:r.demo,url:destinations(r).shop,created:r.shopCreated,count:0,wins:0,fresh:0}
  const prices=goods.get(rowKey(r))
  s.count++
  if(prices.length>1&&r.price===Math.min(...prices))s.wins++
  if(Date.now()-(r.checked||r.updated)<86400000)s.fresh++
  shops.set(r.shop,s)
 }
 show(`<h2>店铺榜</h2><select id="rankBy"><option value="wins">同规格最低价数</option><option value="count">在列报价数</option><option value="fresh">24 小时更新数</option></select><p>至少两家同规格才统计最低价，并列均计入。排名不代表信用评级。</p><div id="ranks"></div>`)
 const update=()=>{
  const k=$('#rankBy').value
  $('#ranks').innerHTML=[0,1].map(d=>[...shops.values()].filter(s=>s.demo===d).sort((a,b)=>b[k]-a[k]).map((s,i)=>`<div class="line"><b>${i+1}</b><span>${s.url?visit(s.url,s.name):esc(s.name)}${d?' · 演示':''} <span class="shop-badge">收录 ${includedDays(s.created)} 天</span> <a class="shop-profile" href="${d?'#demo/shop/':'#shop/'}${s.id}">店内报价 ›</a><small>${s.count} 条报价 · ${s.fresh} 条近期更新 · ${s.wins} 条最低</small></span><em>${s[k]}</em></div>`).join('')).join('')||'暂无报价'
 }
 $('#rankBy').onchange=update;update()
}
function targets(){return JSON.parse(localStorage.targets||'{}')}
function setTarget(g){
 const r=g.rows[0]
 form(`<h2>到价提醒</h2>${esc(escLabel(r))}<input type="number" min="0.000001" step="0.000001" required name="amount" value="${Number(targets()[g.id]?.amount||r.price)}"><small>按此规格全部店铺最低价检查，保存在当前浏览器。网页开启期间每 5 分钟检查一次。</small>`,'保存提醒',async b=>{
  const all=targets()
  all[g.id]={amount:+b.amount,label:escLabel(r)}
  localStorage.targets=JSON.stringify(all)
  toast('已保存到价提醒')
  checkTargets();alerts()
 })
}
function checkTargets(){
 const all=targets()
 let reached=0
 for(const [id,t] of Object.entries(all)){
  const lowest=Math.min(...data.rows.filter(r=>rowKey(r)===id).map(r=>r.price))
  const hit=lowest<=t.amount
  if(hit){
   reached++
   if(!t.hit&&window.Notification?.permission==='granted')try{new Notification(t.label,{body:'当前最低 '+money(lowest)})}catch{}
  }
  t.hit=hit;t.current=Number.isFinite(lowest)?lowest:null
 }
 localStorage.targets=JSON.stringify(all)
 $('#alerts').textContent='到价提醒'+(reached?' ('+reached+')':'')
}
function alerts(){
 const all=targets(),ids=Object.keys(all)
 show(`<h2>到价提醒</h2><p>在商品详情设置目标价。仅当前浏览器有效，关闭网页后暂停检查。</p>${window.Notification&&Notification.permission==='default'?'<button class="view" id="notify">开启浏览器通知</button>':''}${ids.map((id,i)=>{const t=all[id];return `<div class="line"><span><a href="#product/${encodeURIComponent(id)}">${esc(t.label)}</a><small>目标 ${money(t.amount)} · ${t.current?'最低 '+money(t.current):'暂无报价'} ${t.hit?' · 已到价':''}</small></span><button data-delete="${i}">移除</button></div>`}).join('')||'<p>尚未设置提醒</p>'}`)
 if($('#notify'))$('#notify').onclick=async()=>{await Notification.requestPermission();alerts()}
 panel.querySelectorAll('[data-delete]').forEach(btn=>btn.onclick=()=>{delete all[ids[btn.dataset.delete]];localStorage.targets=JSON.stringify(all);toast('已移除提醒');checkTargets();alerts()})
}
function initExtras(){
 $('#official').onclick=()=>official()
 $('#ranking').onclick=ranking
 $('#alerts').onclick=alerts
 window.addEventListener('hashchange',route)
 window.addEventListener('click',e=>{if(e.target.tagName==='A'&&e.target.hash===location.hash&&/^#(product|shop|demo)\//.test(location.hash))modal.close()})
 route();checkTargets()
 setInterval(async()=>{
  if(!Object.keys(targets()).length)return
  try{await refresh();checkTargets();if(!modal.open&&/^#(product|shop)\//.test(location.hash))route()}catch{$('#alerts').textContent='提醒检查失败'}
 },300000)
}
function listing(x){
 const source=publicAddress(x.source)
 const {shop,product}=destinations(x)
 const original=source&&product&&source!==product&&source!==shop?visit(source,'核对采集来源 · '+new URL(source).hostname):''
 if(!x.photo&&!x.original&&!x.description&&!original)return ''
 return `<div class="listing">${x.photo?`<img loading="lazy" src="/api/image/${x.id}" alt="${esc(x.model)} 商品图">`:''}<div>${x.original?`<small>原商品 · ${esc(x.original)}</small>`:''}${esc(x.description||'')}${original?`<small>${original}</small>`:''}</div></div>`
}
function disclaimer(){
 show(`<h2>免责声明与信息来源</h2>
 <p>价栈 AI 是独立的价格对比与信息分享网站。本站与收录店铺无隶属、代理或联合经营关系。商家入驻、审核通过、排名及外链均不代表本站推荐、认证商品或为交易担保。</p>
 <h3>报价和商品风险</h3><p>信息来自公开页面、商家提交或人工整理，可能延迟、缺失或识别有误。均价仅反映收录样本。价格、库存、地区限制和售后以商家最新说明为准。</p>
 <p>本站无法保证商品真实、正常可用或持续有效。成品号、合租和代充可能存在账号找回、封禁或隐私泄露风险。请核对平台规则，勿提供密码或验证码。</p>
 <h3>交易与纠错</h3><p>本站不销售商品、不收款、不履约，不提供退款或售后服务。交易问题请联系卖方或交易平台。图片和文字归相应权利人所有。发现错误、侵权或异常，请在对应报价旁点“纠错”，提交依据或原始链接，供站长核查、修改或下架。本声明不排除依法应承担的责任。</p>`)
}
function merchantGuide(){
 const sample=`<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "ChatGPT Plus 独享月卡",
  "description": "首登质保，支持个人邮箱代充",
  "url": "https://example.com/products/chatgpt-plus",
  "offers": {
    "@type": "Offer",
    "priceCurrency": "CNY",
    "price": "118.00",
    "availability": "https://schema.org/InStock"
  }
}
</script>`
 show(`<h2>商家免费收录与接入指南</h2>
 <p>价栈 AI 坚持客观中立，按实际价格公开排序，不收取收录费。支持以下三种接入方式：</p>
 <h3>1. 商家入驻（推荐）</h3>
 <p>点击顶部「商家入驻」提交店铺名、主页链接与审核联系方式，通过后即可凭密钥随时维护报价、质保条款及通道手续费。</p>
 <div class="guide-head"><h3>2. 标准 JSON-LD 网页结构化接入</h3><button type="button" class="view" id="copyJsonLd">复制示例</button></div>
 <p>在您的商品详情页 <code>&lt;head&gt;</code> 中添加 Schema.org <code>Product</code> JSON-LD 标签，不仅可被本站快速识别收录，还能帮助 Google / Bing 展示富媒体价格摘要：</p>
 <pre class="guide-code">${esc(sample)}</pre>
 <h3>3. 授权 JSON 定时采价</h3>
 <p>如您的店铺提供公开 HTTPS JSON 价格接口，可在审核通过后联系站长接入定时采价，自动同步最新价格与库存。</p>`)
 $('#copyJsonLd').onclick=()=>copyText(sample,'已复制 JSON-LD 示例代码')
}
function importShop(select,url=''){
 form(`<h2>从店铺链接导入</h2><small>仅处理允许采集的公开 HTTPS 页面，不要粘贴含登录令牌的链接。可逐个选择商品，发布前请核对币种、规格与图文授权。</small><input name="url" type="url" required placeholder="https://…" value="${esc(url)}">`,'读取商品',async b=>{
  const el=$('form')
  $('#error').textContent='正在读取… 动态店铺需等待约 10–50 秒，请勿重复提交。'
  try{
   const result=await api('preview',b)
   if(el.isConnected)choose(result,b.url)
  }catch(e){if(el.isConnected)$('#error').textContent=e.message}
 })
 panel.insertAdjacentHTML('beforeend','<button id="manual">手动填写</button><button id="back">返回管理中心</button>')
 $('#back').onclick=dashboard
 $('#manual').onclick=()=>edit({source:$('form input').value})
 function choose(result,url){
  const {products,links,shopName,shopId}=result
  show(`<h2>识别结果 · ${esc(shopName||'')}</h2>${shopId?`<p>可核对发布 ${products.filter(p=>p.price).length} 件 · 缺货 ${products.filter(p=>p.sold).length} 件 · 其余待核实</p><input id="filterItems" placeholder="搜索商品或分类">`:''}<p>${products.length} 条商品或摘要 · ${links.length} 个候选链接</p>${products.map((p,i)=>`<div class="line candidate"><span>${esc(p.model)}<small>${esc(suggest(p.model).label)} · ${esc(p.hint)}</small></span><button data-item="${i}" ${p.sold?'disabled':''}>核对并编辑</button></div>`).join('')}${links.map((v,i)=>`<div class="line"><span>${esc(v)}</span><button data-link="${i}">选择链接</button></div>`).join('')}<button id="manual">手动补录</button><button id="back">更换链接</button>`)
  $('#manual').onclick=()=>edit({source:url})
  $('#back').onclick=()=>importShop(select,url)
  if(shopId)$('#filterItems').oninput=e=>panel.querySelectorAll('.candidate').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(e.target.value.toLowerCase().trim()))
  panel.querySelectorAll('[data-item]').forEach(btn=>btn.onclick=()=>edit({...products[btn.dataset.item],shopId},()=>choose(result,url)))
  panel.querySelectorAll('[data-link]').forEach(btn=>btn.onclick=()=>importShop(select,links[btn.dataset.link]))
 }
 function edit(p,back){
  form(`<h2>核对商品</h2><input type="hidden" name="shopId" value="${esc(p.shopId||'')}">${esc(p.hint||'')}${select.replace('<option','<option value="0">按来源域名独立收录</option><option')}
  商品原页（默认跳转地址）<input name="source" type="url" required value="${esc(p.source)}">
  ${urlInput('shopUrl',p.shopId?'店铺主页（留空自动识别 16688 店铺）':'店铺主页 https://…（选填，适用于全店）')}
  商品名称<input name="model" maxlength="240" required value="${esc(p.model||'')}">
  质保条款<input name="warranty" maxlength="120" placeholder="核对后填写">
  商品描述<textarea name="description" maxlength="600">${esc(p.description||'')}</textarea>
  图片直链（可清空）<input type="url" name="image" value="${esc(p.image||'')}">
  ${[['category','产品分类',data.categories],['kind','购买方式',data.kinds],['unit','计价单位',data.units]].map(([name,title,items])=>`<select required name="${name}"><option value="">选择${title}</option>${options(items)}</select>`).join('')}
  <input name="price" required type="number" min="0.000001" step="0.000001" placeholder="人民币单价" value="${p.price||''}">
  ${p.shopId&&p.price?'<div><input type="checkbox" name="track"> 定时复查价格与库存（请确认允许定期读取，保留原价和原链接，30 分钟内提交）</div>':''}
  <div><input name="rights" type="checkbox" required> 已核实价格及来源，有权展示所选图文。发布将更新同店同规格报价。</div>`,'确认发布',async b=>{
   if(!b.shopUrl)delete b.shopUrl
   await api('publish',{...b,price:+b.price,shop:+b.shop})
   await refresh()
   toast('商品已发布')
   if(back){back();$('#error').textContent='已发布，可继续选择其他商品'}
   else await dashboard()
  })
  panel.insertAdjacentHTML('beforeend','<button id="back">返回</button>')
  $('#back').onclick=back||dashboard
  suggestForm(p)
 }
}
