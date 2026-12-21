const root = document.querySelector('#root'), notice = document.querySelector('#notice')
const paths = {
 arrow:'M4 12h16m-6-6 6 6-6 6', back:'M20 12H4m6-6-6 6 6 6',
 dashboard:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 customers:'M15 21v-2a6 6 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4q6 3 0 7m1 4q4 1 4 6',
 audit:'M4 3h16v18H4zM8 8h8m-8 4h8m-8 4h4',
 card:'M2 5h20v14H2zM2 10h20M6 15h3',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
 shield:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
 activity:'M2 12h5l3-8 4 16 3-8h5',
 logout:'M10 4H4v16h6m-1-8h13m-5-5 5 5-5 5',
 menu:'M3 6h18M3 12h18M3 18h18', down:'M6 9l6 6 6-6',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6'
}
const icon = name=>`<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`
Object.assign(paths,{
 eye:'M2 12Q12 -3 22 12Q12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 hidden:'M3 3l18 18M4 8l-2 4q6 9 13 6M9 5q7-2 13 7l-2 3',
 mail:'M2 5h20v14H2zM2 6l10 7 10-7',plus:'M12 4v16M4 12h16',
 refresh:'M20 11a8 8 0 1 0-2 7M20 5v6h-6', calendar:'M3 5h18v16H3zM3 10h18M7 3v4m10-4v4',
 check:'M4 12l5 5L20 6', store:'M4 10v11h16V10M2 10l3-7h14l3 7q-2 4-5 0-2 4-5 0-2 4-5 0-3 4-5 0M9 21v-6h6v6'
})
const mark=`<svg viewBox="0 0 42 36" aria-hidden="true"><path d="M0 33 11 3h9L9 33zm12 0 6-16 5 12-1.5 4zM14 3h9l6 15L34 3h8L31 33h-8z" fill-rule="nonzero"/></svg>`
const logo=`<a class="logo" href="#home">${mark}NovaCredit</a>`
const disclosure=`<small class="simulation">${icon('shield')} Simulation only · Synthetic data</small>`
const products=[
 ['One','1.5% cash back','On everyday purchases, with no annual fee.','ice','1273'],
 ['Plus','3% cash back','On dining, groceries and entertainment.','blue','4829'],
 ['Reserve','2× travel points','With airport lounge access on your travels.','onyx','8056']
]
function card(i,digits=products[i][4]){
 const [name,,,kind]=products[i]
 return `<div class="plastic ${kind}" role="img" aria-label="Nova ${name} ending ${digits}">
 <div class="facet"></div><div class="sheen"></div> <div class="brand">${mark}NovaCredit</div><span class="tier">${name}</span>
 <svg class="chip" viewBox="0 0 48 36"><path d="M0 12h13l6-6V0m10 0v6l6 6h13M0 24h13l6 6v6m10 0v-6l6-6h13M13 12v12m22-12v12M19 6h10M19 30h10"/></svg>
 <svg class="tap" viewBox="0 0 30 32">${[0,1,2,3].map(j=>`<path d="M${4+j*5} ${11-j*3}q${4+j*2} ${5+j*3} 0 ${10+j*6}"/>`).join('')}</svg>
 <span class="digits">•••• &nbsp;${digits}</span><b class="circles"></b></div>`
}
const floating=i=>`<div class="float"><div class="tilt">${card(i)}</div></div>`
function header(){
 return `<header class="wrap">${logo}<nav><a href="#cards">Cards</a><a href="#services">Services</a><a href="#about">About</a></nav><a class="btn glass" href="#login">${icon('lock')}Log in</a><button class="mobile" aria-label="Toggle navigation" aria-expanded="false" id="menu">${icon('menu')}</button></header>`
}
const services=[
 ['activity','Spending insights','See how daily purchases add up and how much credit remains.'],
 ['shield','Card protection','Freeze a misplaced card with our team and reactivate it when it’s back in your hands.'],
 ['globe','Travel support','Get help with card issues while you’re away from home.']
]
Object.assign(paths,{
 bolt:'M14 2 4 14h7l-1 8 10-12h-7z',
 gift:'M3 10h18v11H3zM2 6h20v4H2zM12 6v15M12 6Q6-3 5 4q0 2 7 2Q18-3 19 4q0 2-7 2',
 support:'M3 15v-4a9 9 0 0 1 18 0v6M3 12h4v6H3zM17 12h4v6h-4zM20 18q0 4-8 4',
 transfer:'M2 7h18l-4-4M22 17H4l4 4'
})
function deck(i){
 return `<div class="orbit"></div><div class="rear">${card((i+1)%3)}</div><div class="middle">${card((i+2)%3)}</div><div id="display">${floating(i)}</div>`
}
function home(section){
 root.innerHTML=`<div class="public"><div class="sky">${header()}<section class="hero wrap">
 <div class="pitch"><h1>Credit cards<br>for a <em>smarter life</em></h1>
 <p>Flexible cards, smart control, and<br>secure transactions — all in one place.</p>
 <div class="actions"><a class="btn" href="#cards">Explore Cards ${icon('arrow')}</a><a class="btn glass" href="#services">Our Services</a></div></div>
 <div class="stage">${deck(1)}</div></section>
 <div class="benefits wrap">${[['shield','Secure Payments'],['bolt','Flexible Limits'],['gift','Rewards & Benefits'],['support','24/7 Support']].map(([id,label])=>`<span>${icon(id)}${label}</span>`).join('')}</div></div>
 <section class="wrap block" id="cards"><div class="title"><h2>Choose your card</h2>${disclosure}</div>
 <div class="collection">${products.map(([name,label,desc,kind],i)=>`<article class="reveal ${kind}bg"><div class="sample"><div class="tilt">${card(i)}</div></div><div class="copy"><h3>Nova ${name}</h3><b>${label}</b><p>${desc}</p><button class="preview" data-finish="${i}">Preview Nova ${name} ${icon("card")}</button></div></article>`).join('')}</div></section>
 <section class="wrap services reveal" id="services"><div><h2>Card services</h2>${services.map(([id,title,d],i)=>`<details name="features" ${i?'':'open'}><summary>${icon(id)}${title}${icon('plus')}</summary><p>${d}</p></details>`).join('')}</div>
 <div class="scene"><div id="example"></div></div></section>
 <section id="about" class="wrap reveal"><h2>About NovaCredit</h2><p>NovaCredit is a fictional card issuer built for HoneyNet-in-a-Box. This security simulation uses synthetic accounts and purchases. No real cards are issued or payments processed.</p></section>
 <footer><div class="wrap"><div>${logo}<nav><a href="#cards">Cards</a><a href="#services">Services</a><a href="#about">About</a><a href="#login">Log in</a></nav></div><div><small>© 2026 NovaCredit</small>${disclosure}</div></div></footer></div>`
 const show=i=>{
  document.querySelector('#example').innerHTML=[
   `<small>Weekly spending</small><strong>$428.60</strong><svg viewBox="0 0 280 106">${[28,63,49,89,38,70,50].map((v,j)=>`<rect x="${j*40+6}" y="${90-v}" width="24" height="${v}" rx="5"/><text x="${j*40+13}" y="105">${'MTWTFSS'[j]}</text>`).join('')}</svg>`,
   `${icon('lock')}<strong>Card frozen</strong>Nova Plus · •••• 4829`,
   `${icon('globe')}<strong>Travel support</strong>Nova Reserve · •••• 8056`
  ][i]
 }
 show(0)
 document.querySelectorAll('details').forEach((el,i)=>el.ontoggle=()=>{if(el.open)show(i)})
 if(section!=='home')document.getElementById(section)?.scrollIntoView({behavior:'instant'})
}
function lightWave(){
 return `<svg class="ribbon" viewBox="0 0 800 600" preserveAspectRatio="none" aria-hidden="true"><defs>
 <linearGradient id="ray"><stop stop-color="#1247cb"/><stop offset=".35" stop-color="#6edbff"/><stop offset=".52" stop-color="#fff"/><stop offset=".69" stop-color="#51aeff"/><stop offset="1" stop-color="#114cce"/></linearGradient></defs>
 ${Array.from({length:50},(_,i)=>`<path d="M-40 ${35+i*4} C290 ${-30+i*4} 440 ${500-i*1.7} 850 ${350-i*6}" stroke="url(#ray)" opacity="${.1+.65*(1-i/50)**5}" stroke-width="${i<2?3:1.2}" fill="none"/>`).join('')}</svg>`
}
function login(){
 root.innerHTML=`<section class="signin"><div class="login-side">${logo}
 <form id="loginForm"><h1>Log in</h1>
 <div class="field">${icon('mail')}<input id="email" type="email" aria-label="Email address" placeholder="Email address" name="email" required autocomplete="username"></div>
 <div class="field">${icon('lock')}<input id="password" aria-label="Password" placeholder="Password" name="password" type="password" maxlength="150" required autocomplete="current-password"><button type="button" id="show" aria-label="Show password">${icon('eye')}</button></div>
 <p role="alert"></p><button type="submit" class="btn">Log in</button></form>${disclosure}</div>
 <div class="immersive" aria-hidden="true"><div class="lights"></div>${lightWave()}<div class="studio"><div class="pedestal"><div></div></div>${floating(1)}</div></div></section>`
}
let timeout
function toast(message){
 notice.textContent=message
 clearTimeout(timeout)
 timeout=setTimeout(()=>notice.textContent='',3800)
}
async function api(path,data,method='POST'){
 const response=await fetch('/api/'+path,data?{method,headers:{'Content-Type':'application/json','X-Nova':'1'},body:JSON.stringify(data)}:{})
 const body=await response.json()
 if(!response.ok){
  if(response.status===401 && path!=='login')location.hash='login'
  throw Error(response.status===401 && path!=='login'?'Please sign in to continue.':body.error)
 }
 return body
}
const money=n=>(n/100).toLocaleString('en-US',{style:'currency',currency:'USD'})
const date=(d,seconds=false)=>new Date(d).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',second:seconds?'2-digit':undefined})
const statuses=['Active','Pending','Frozen']
const badge=s=>`<span class="badge ${s}">${s}</span>`
const initials=name=>`<span class="avatar" aria-hidden="true">${name.split(' ').map(a=>a[0]).join('')}</span>`
const person=(name,id)=>`<a class="person" href="#profile/${id}">${initials(name)}<span>${name}<small>${id}</small></span></a>`
const table=(heads,body,type)=>`<div class="scroll"><table class="${type}"><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td class="empty" colspan="${heads.length}">No matching records.</td></tr>`}</tbody></table></div>`
function historyTable(items,show){
 return table(['Merchant',...(show?['Customer']:[]),'Date and time','Amount'],items.map(t=>`<tr><td><div class="merchant">${icon('store')}${t.merchant}</div></td>${show?`<td>${person(t.name,t.customer)}</td>`:''}<td>${date(t.posted)}</td><td>${money(t.amount)}</td></tr>`).join(''),'history')
}
const options=list=>list.map(s=>`<option>${s}</option>`).join('')
function search(){
 return `<form id="search"><div class="field">${icon('search')}<input type="search" aria-label="Find customers" name="q" placeholder="Search by name, email or ID" maxlength="80"></div><select aria-label="Account status" name="status"><option value="">All statuses</option>${options(statuses)}</select><button class="btn">Search</button></form>`
}
function chart(days){
 const max=Math.ceil(Math.max(...days.map(d=>d.volume),1)/200000)*200000
 const w=window.innerWidth<640?350:630,x=i=>50+(w-72)*i/Math.max(days.length-1,1)
 const y=d=>184-d.volume*166/max
 const coords=days.map((d,i)=>`${x(i)},${y(d)}`).join(' ')
 const label=d=>new Date(d.day+'T12:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})
 const ticks=Math.min(days.length,w<400?3:5)
 return `<div class="plot"><svg viewBox="0 0 ${w} 220" aria-label="Daily purchase volume in US dollars">
 <defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#47e8ef" stop-opacity=".4"/><stop offset="1" stop-color="#2877df" stop-opacity=".02"/></linearGradient></defs>
 ${Array.from({length:5},(_,i)=>`<path d="M50 ${184-i*41.5}H${w-22}" stroke="#29374a" stroke-dasharray="4 4"/><text y="${188-i*41.5}" x="0">$${i?max*i/400000+'k':'0'}</text>`).join('')}
 <polygon points="50,184 ${coords} ${x(days.length-1)},184" fill="url(#fade)"/><polyline points="${coords}" fill="none" stroke="#57e2ed" stroke-width="2.6" stroke-linejoin="round"/>
 ${Array.from({length:ticks},(_,i)=>Math.round(i*(days.length-1)/Math.max(1,ticks-1))).map(i=>`<text y="212" text-anchor="middle" x="${x(i)}">${label(days[i])}</text>`).join('')}
 ${days.map((d,i)=>`<g tabindex="0" role="img" aria-label="${label(d)}, ${d.day.slice(0,4)} UTC · ${money(d.volume)} · ${d.purchases} purchases"><circle cx="${x(i)}" cy="${y(d)}" r="5"/><rect x="${x(i)-(w-72)/Math.max(1,days.length-1)/2}" y="0" width="${(w-72)/Math.max(1,days.length-1)}" height="190" fill="transparent"/></g>`).join('')}</svg><output></output></div>`
}
let series=[]
function dashboard({stats:s,daily,recent}){
 series=daily
 let offset=0
 const count=daily.reduce((n,d)=>n+d.purchases,0)
 const total=daily.reduce((n,d)=>n+d.volume,0)
 return `<div class="metrics">${[['customers','Total customers',s.customers],['card','Active cards',s.active],['transfer','Transactions',count],['activity','Total volume',total]].map(([id,label,num],i)=>`<section class="panel"><span class="tile">${icon(id)}</span><div><strong data-count="${num}" data-money="${i===3}">${i===3?money(num):num.toLocaleString()}</strong>${label}</div></section>`).join('')}</div>
 <div class="charts"><section class="panel volume"><div class="title"><h3>Transaction volume</h3><select aria-label="Chart range" id="range"><option value="0">Full period</option><option value="14">Last 14 days</option><option value="7">Last 7 days</option></select></div><div id="graph"></div></section>
 <section class="panel distribution"><h3>Cards by status</h3><div class="ring"><svg viewBox="0 0 120 120">${statuses.map((status,i)=>{
 const fraction=s[status.toLowerCase()]/s.customers*100
 const circle=`<circle tabindex="0" role="img" aria-label="${status} · ${s[status.toLowerCase()]} cards · ${fraction.toFixed(1)}%" class="${status}" cx="60" cy="60" r="51" fill="none" stroke-width="11" pathLength="100" stroke-dasharray="${Math.max(0,fraction-1.3)} 100" stroke-dashoffset="${-offset}"/>`
 offset+=fraction;return circle
 }).join('')}</svg><div><strong>${s.customers}</strong><small>Cards</small></div><output></output></div>
 ${statuses.map(status=>`<a class="legend" href="#customers?status=${status}">${badge(status)}<b>${s[status.toLowerCase()]}</b><small>${(s[status.toLowerCase()]*100/s.customers).toFixed(1)}%</small></a>`).join('')}</section></div>
 <section class="panel records"><h3>Recent transactions</h3>${historyTable(recent,true)}</section>`
}
function ringDetails(view){
 const output=view.querySelector('.ring output')
 for(const item of view.querySelectorAll('.ring circle')){
  item.onpointerenter=item.onfocus=item.onclick=()=>output.textContent=item.getAttribute('aria-label')
  item.onpointerleave=item.onblur=()=>output.textContent=''
  item.onkeydown=e=>{if(e.key==='Escape')output.textContent=''}
 }
}
function draw(){
 const graph=document.querySelector('#graph')
 if(!graph)return
 const days=series.slice(-Number(document.querySelector('#range').value))
 if(!days.length){graph.textContent='No transactions in this period.';return}
 graph.innerHTML=`<strong>${money(days.reduce((n,d)=>n+d.volume,0))}</strong>${chart(days)}`
 const out=graph.querySelector('output')
 graph.querySelectorAll('g').forEach((g,i)=>{
  g.onpointerenter=g.onfocus=g.onclick=()=>{
   out.textContent=g.getAttribute('aria-label')
   out.style.left=`${Math.max(33,Math.min(67,100*i/Math.max(1,days.length-1)))}%`
  }
  g.onpointerleave=g.onblur=()=>out.textContent=''
  g.onkeydown=e=>{if(e.key==='Escape')out.textContent=''}
 })
}
const productIndex=c=>products.findIndex(a=>'Nova '+a[0]===c.product)
const eventType=r=>/failed|denied/i.test(r.action)?'Denied':/Signed/.test(r.action)?'Session':r.action.startsWith('Status')?'Change':'Access'
function list(result,params,audit){
 const n=Number(params.get('page')||1)
 const body=audit?table(['Activity','Type','Operator','Source IP','Local time'],result.items.map(r=>`<tr><td><div class="event ${eventType(r)}">${icon(({Session:'lock',Access:'audit',Denied:'shield',Change:'card'})[eventType(r)])}<span>${r.action}${r.target?`<small>${r.target}</small>`:''}</span></div></td><td>${badge(eventType(r))}</td><td>${r.email||'Anonymous'}</td><td>${r.ip}</td><td>${date(r.time,true)}</td></tr>`).join(''),'audit'):
 table(['Customer','Status','Card','Available credit','Profile'],result.items.map(r=>`<tr><td>${person(r.name,r.id)}</td><td>${badge(r.status)}</td><td><div class="mini"><i class="${products[productIndex(r)][3]}"></i>${r.product} · ${r.masked.slice(-4)}</div></td><td>${money(r.available)}</td><td><a class="view" aria-label="View ${r.name}" href="#profile/${r.id}">View</a></td></tr>`).join(''),'customers')
 return `<section class="panel records">${body}<div class="pager"><small role="status">${result.total} records · Page ${n} of ${Math.max(1,Math.ceil(result.total/10))}</small><button data-page="${n-1}" ${n===1?'disabled':''}>Previous</button><button data-page="${n+1}" ${n*10>=result.total?'disabled':''}>Next</button></div></section>`
}
function details(rows){
 return `<dl>${rows.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`
}
function profile({customer:c,transactions}){
 const used=c.credit_limit-c.available
 const here=document.querySelector('aside')
 here.insertAdjacentHTML('afterbegin',`<div class="owner">${initials(c.name)}<h3>${c.name}</h3><small>${c.id}</small>${badge(c.status)}</div>`)
 return `<div class="person mobile-owner">${initials(c.name)}<div><h3>${c.name}</h3><small>${c.id}</small></div>${badge(c.status)}</div>
 <div class="balances">${[['card','Credit limit',c.credit_limit],['activity','Available balance',c.available],['card','Current balance',used]].map(([id,title,val])=>`<div class="panel"><div class="tile">${icon(id)}</div><div><small>${title}</small><strong>${money(val)}</strong></div></div>`).join('')}</div>
 <div class="profile-grid"><section class="panel identity"><h3>Personal details</h3>
 ${details([['National ID',c.national_id],['Date of birth',c.dob],['Phone',c.phone],['Email',c.email],['Address',c.address],['Account',c.number]])}</section>
 <section class="panel credit"><h3>Card details</h3><div class="card-info"><div class="tilt">${card(productIndex(c),c.masked.slice(-4))}</div>
 ${details([['Card type',c.product],['Card number','•••• '+c.masked.slice(-4)],['Expiry date',c.expiry]])}</div>
 <progress aria-label="Credit used" value="${used}" max="${c.credit_limit}"></progress>
 <form id="status"><select aria-label="New account status" name="status">${statuses.map(s=>`<option ${s===c.status?'selected':''}>${s}</option>`).join('')}</select><button class="btn">Update status</button></form></section></div>
 <section class="panel records"><h3>Transaction history</h3>${historyTable(transactions,false)}</section>`
}
function animateStats(view){
 if(reduced.matches)return
 const targets=[...view.querySelectorAll('[data-count]')]
 if(!targets.length)return
 for(const el of targets){
  el.setAttribute('aria-label',el.textContent)
  el.textContent=el.dataset.money==='true'?money(0):'0'
 }
 const start=performance.now()
 function tick(now){
  const t=Math.min(1,Math.max(0,(now-start)/460))
  for(const el of targets){
   const v=Math.round(Number(el.dataset.count)*(1-(1-t)**3))
   el.textContent=el.dataset.money==='true'?money(v):v.toLocaleString()
  }
  if(t<1&&view.isConnected)requestAnimationFrame(tick)
 }
 requestAnimationFrame(tick)
}
let version=0,searchTimer
const skeleton='<div class="skeleton" role="status" aria-label="Loading"><i></i><i></i><i></i><i></i></div>'
function searchCustomers(form,live=false){
 clearTimeout(searchTimer)
 const params=new URLSearchParams(new FormData(form))
 const next='#customers?'+params
 const input=form.elements.q
 const keepFocus=document.activeElement===input
 const selection=[input.selectionStart,input.selectionEnd]
 if(location.hash===next && document.querySelector('table.customers'))return
 const replace=live && route()[0]==='customers'
 history[replace?'replaceState':'pushState'](null,'',next)
 if(replace){
  // Keep the original field mounted so the mobile keyboard stays open.
  loadCustomerResults(params,++version)
  return
 }
 render()
 if(keepFocus){
  const field=document.querySelector('#search input')
  field.focus({preventScroll:true})
  field.setSelectionRange(...selection)
 }
}
async function loadCustomerResults(params,current){
 const view=document.querySelector('#view')
 view.innerHTML=skeleton
 try{
  const result=await api('customers?'+params)
  if(current===version)view.innerHTML=list(result,params,false)
 }catch(e){
  if(current!==version)return
  view.textContent=e.message
  view.insertAdjacentHTML('beforeend',' <button id="retry">Retry</button>')
 }
}
root.oninput=e=>{
 const field=e.target
 if(field.form?.id!=='search'||field.name!=='q')return
 clearTimeout(searchTimer)
 if(e.isComposing)return
 searchTimer=setTimeout(()=>{
  if(field.isConnected)searchCustomers(field.form,true)
 },300)
}

const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const route=()=>{const [path,q]=location.hash.slice(1).split('?');return [path||'home',new URLSearchParams(q)]}
const pages={dashboard:'Dashboard',customers:'Customers',audit:'Audit log',profile:'Customer profile'}
async function auditPage(params,current){
 const type=params.get('type'),query=(params.get('q')||'').trim().toLowerCase()
 if(!type&&!query)return api('audit?'+params)
 const first=await api('audit')
 const all=first.items
 for(let page=2;page<=Math.ceil(first.total/10);page++){
  if(version!==current)return
  all.push(...(await api('audit?page='+page)).items)
 }
 const filtered=all.filter(r=>(!type||eventType(r)===type)&&[r.action,r.target,r.email||'Anonymous',r.ip].join(' ').toLowerCase().includes(query)),start=(Number(params.get('page')||1)-1)*10
 return {total:filtered.length,items:filtered.slice(start,start+10)}
}
async function render(){
 clearTimeout(searchTimer)
 const current=++version,[path,params]=route(),section=path.split('/')[0]
 const isPublic=!Object.hasOwn(pages,section)&&path!=='login'
 document.title=(pages[section]|| (isPublic?'Cards':'Log in'))+' · NovaCredit'
 if(isPublic&&document.querySelector('.public')){
  document.querySelector('nav').classList.remove('open')
  document.querySelector('#menu').setAttribute('aria-expanded','false')
  const target=document.getElementById(section)||root
  target.scrollIntoView({behavior:reduced.matches?'instant':'smooth'})
  return
 }
 window.scrollTo(0,0)
 if(path==='login')return login()
 if(isPublic)return home(section)
 const audit=section==='audit'
 root.innerHTML=`<div class="workspace"><aside>${logo}<small class="demo">Simulation</small><nav aria-label="Workspace" class="links">${Object.entries(pages).slice(0,3).map(([key,label])=>`<a href="#${key}" ${key===section||key==='customers'&&section==='profile'?'aria-current="page"':''}>${icon(key)}${label}</a>`).join('')}</nav>${disclosure}<button id="logout">${icon('logout')} Sign out</button></aside>
 <div class="content"><div class="heading"><div><h1>${pages[section]}</h1>${section==='dashboard'?'<small>Overview of card operations and customer activity</small>':''}</div>${section==='profile'?'<a class="view" href="#customers">All customers</a>':audit?`<form id="audit-search" class="filters"><div class="field"><input type="search" aria-label="Search events" placeholder="Search events" name="q" maxlength="80"><button aria-label="Search">${icon("search")}</button></div><select name="type" id="eventType" aria-label="Event type"><option value="">All events</option>${options(['Access','Session','Change','Denied'])}</select><button type="button" id="retry">${icon('refresh')}Refresh</button></form>`:search()}</div><div id="view">${skeleton}</div></div></div>`
 const view=document.querySelector('#view')
 if(audit)document.querySelector('#audit-search input').value=params.get('q')||''
 if(audit)document.querySelector('#eventType').value=params.get('type')||''
 if(section==='customers'){
  for(const key of ['q','status'])document.querySelector('#search').elements[key].value=params.get(key)||''
  return loadCustomerResults(params,current)
 }
 try{
  const result=await (audit?auditPage(params,current):api(section==='profile'?'customers/'+encodeURIComponent(path.split('/')[1]):section+'?'+params))
  if(current!==version)return
  view.innerHTML=section==='dashboard'?dashboard(result):section==='profile'?profile(result):list(result,params,audit)
  draw()
  ringDetails(view)
  animateStats(view)
 }catch(e){view.setAttribute('role','alert');view.textContent=e.message;if(!audit)view.insertAdjacentHTML('beforeend',' <button id="retry">Retry</button>')}
}
root.onchange=e=>{
 if(e.target.id==='range')draw()
 if(e.target.id==='eventType')e.target.form.requestSubmit()
 if(e.target.name==='status'&&e.target.form.id==='search')e.target.form.requestSubmit()
}
root.onclick=async e=>{
 const button=e.target.closest('button')
 if(!button)return
 const [path,params]=route()
 if(button.id==='menu')button.setAttribute('aria-expanded',document.querySelector('nav').classList.toggle('open'))
 if(button.id==='show'){
  const input=document.querySelector('#password'),visible=input.type==='text'
  input.type=visible?'password':'text'
  button.innerHTML=icon(visible?'eye':'hidden')
  button.setAttribute('aria-label',visible?'Show password':'Hide password')
 }
 if(button.dataset.finish){
  const i=Number(button.dataset.finish)
  document.querySelector('.stage').innerHTML=deck(i)
  if(location.hash==='#home')root.scrollIntoView({behavior:reduced.matches?'instant':'smooth'})
  else location.hash='home'
  document.querySelector('.pitch a').focus({preventScroll:true})
 }
 if(button.id==='retry')render()
 if(button.dataset.page){params.set('page',button.dataset.page);location.hash=path+'?'+params}
 if(button.id==='logout'){
  try{await api('logout',{});location.hash='home';toast('Signed out')}catch(e){toast(e.message)}
 }
}
root.onsubmit=async e=>{
 e.preventDefault()
 const form=e.target,data=Object.fromEntries(new FormData(form)),button=form.querySelector('.btn')
 if(form.id==='audit-search'){location.hash='audit?'+new URLSearchParams(data);return}
 if(form.id==='search'){searchCustomers(form);return}
 button.disabled=true
 button.setAttribute('aria-busy','true')
 try{
  if(form.id==='loginForm'){
   form.querySelector('[role=alert]').textContent=''
   await api('login',data)
   location.hash='dashboard'
  }else{
   await api('customers/'+encodeURIComponent(route()[0].split('/')[1]),data,'PATCH')
   toast('Account status updated')
   render()
  }
 }catch(e){
  if(form.id==='loginForm')form.querySelector('[role=alert]').textContent=e.message
  else toast(e.message)
 }finally{button.disabled=false;button.removeAttribute('aria-busy')}
}
root.onpointermove=e=>{
 if(reduced.matches||e.pointerType!=='mouse')return
 const tilt=e.target.closest('.tilt')
 if(!tilt)return
 const b=tilt.getBoundingClientRect(),x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height
 tilt.style.transform=`perspective(900px) rotateX(${(0.5-y)*19}deg) rotateY(${(x-.5)*22}deg)`
 tilt.style.setProperty('--shine',`${x*100}%`)
 tilt.onpointerleave=()=>{tilt.style.transform='';tilt.style.removeProperty('--shine')}
}
window.onresize=draw
window.onhashchange=render
render()
