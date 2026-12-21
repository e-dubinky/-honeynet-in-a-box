const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const fs=require('node:fs')
const base=process.env.NOVA_URL||'http://127.0.0.1:5088/'
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+\/$/)
async function test(browser,device,width,height){
 const p=await browser.newPage({viewport:{width,height},hasTouch:width<600})
 const errors=[]
 const searches=[]
 p.on('request',r=>{if(r.url().includes('/api/customers?'))searches.push(r.url())})
 if(process.env.NOVA_AXE)await p.addInitScript({path:process.env.NOVA_AXE})
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==="error"&&!m.text().includes("401"))errors.push(m.text())})
 p.setDefaultTimeout(5000)
 const click=s=>p.locator(s).first().click()
 const wait=s=>p.waitForSelector(s)
 const shot=async name=>{
  await p.evaluate(()=>document.fonts.ready)
  await p.mouse.move(1,1)
  await p.waitForTimeout(780)
  const overflow=await p.evaluate(()=>Array.from(document.querySelectorAll('html,.scroll,.panel,article')).filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>[x.className,x.scrollWidth,x.clientWidth]))
  console.log(device,name,overflow)
  if(process.env.NOVA_PREVIEW){
   const dir=process.env.NOVA_PREVIEW+'/'+device
   fs.mkdirSync(dir,{recursive:true})
   await p.screenshot({path:dir+'/'+name+'.png',fullPage:true})
  }
  assert.deepEqual(overflow,[])
  if(process.env.NOVA_AXE){
   const violations=await p.evaluate(async()=> (await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>n.target.join(' '))]))
   assert.deepEqual(violations,[],name+' accessibility '+JSON.stringify(violations))
  }
 }
 await p.goto(base)
 await wait('.hero')
 console.log('load ms',await p.evaluate(()=>Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd)))
 await shot('landing')
 assert.ok(await p.evaluate(()=>document.getAnimations().some(a=>a.animationName==='drift')))
 const box=await p.locator('#display .tilt').boundingBox()
 await p.mouse.move(box.x+box.width*.35,box.y+box.height*.5)
 assert.ok(await p.locator('#display .tilt').evaluate(el=>el.style.transform.includes('rotateX')))
 await click('[data-finish="1"]')
 await wait('#display .blue')
 await p.emulateMedia({reducedMotion:'reduce'})
 assert.equal(await p.evaluate(()=>document.getAnimations().filter(a=>a.animationName==='drift').length),0)
 await click('.pitch a')
 await p.waitForURL('**/#cards')
 await click('details:nth-of-type(2) summary')
 await wait('text=Card frozen')
 await click('footer a[href="#about"]')
 await p.waitForURL('**/#about')
 await p.emulateMedia({reducedMotion:'no-preference'})
 await click('header .btn')
 await wait('#password')
 assert.ok(await p.locator('.login-side .logo').evaluate(el=>{const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.left+10,b.top+10))}))
 await shot('login')
 if(device==='desktop'||device==='mobile'){
  const motion=await p.evaluate(async()=>{
   const card=document.querySelector('.studio .float')
   const form=document.querySelector('#loginForm')
   const start=performance.now(), top=form.getBoundingClientRect().top
   const original=getComputedStyle(card).transform
   let frames=0
   await new Promise(done=>{
    function sample(t){frames++;if(t-start<1800)requestAnimationFrame(sample);else done()}
    requestAnimationFrame(sample)
   })
   return {fps:Math.round(frames*1000/(performance.now()-start)),
    moving:original!==getComputedStyle(card).transform,
    stable:top===form.getBoundingClientRect().top}
  })
  console.log(device,'login',motion)
  assert.ok(motion.moving&&motion.stable)
  await p.emulateMedia({reducedMotion:'reduce'})
  assert.equal(await p.locator('.immersive').evaluate(el=>el.getAnimations({subtree:true}).length),0)
  await p.emulateMedia({reducedMotion:'no-preference'})
 }
 await p.fill('#email','team@nova.test')
 await click('#show')
 assert.equal(await p.getAttribute('#password','type'),'text')
 await click('#show')
 await p.fill('#password','incorrect-demo')
 await click('#loginForm .btn')
 await wait('[role=alert]:not(:empty)')
 let releaseDashboard
 const gate=new Promise(resolve=>{releaseDashboard=resolve})
 await p.route(url=>url.pathname==='/api/dashboard',async route=>{
  await gate
  await route.continue()
 },{times:1})
 await p.fill('#password',process.env.NOVA_PASS)
 await click('#loginForm .btn')
 await wait('.skeleton')
 releaseDashboard()
 await wait('.plot')
 await shot('dashboard')
 const stats=await (await p.request.get(base+'api/dashboard')).json()
 const usd=n=>(n/100).toLocaleString('en-US',{style:'currency',currency:'USD'})
 const count=stats.daily.reduce((s,d)=>s+d.purchases,0)
 const volume=stats.daily.reduce((s,d)=>s+d.volume,0)
 assert.deepEqual(await p.locator('.metrics strong').allTextContents(),[String(stats.stats.customers),String(stats.stats.active),count.toLocaleString('en-US'),usd(volume)])
 await p.locator('.ring .Active').focus()
 await wait('.ring output:not(:empty)')
 assert.match(await p.locator('.ring output').innerText(),new RegExp(stats.stats.active+' cards'))
 await p.selectOption('#range','7')
 assert.equal(await p.locator('.plot g').count(),7)
 await p.locator('.plot g').first().focus()
 await wait('.plot output:not(:empty)')
 const day=stats.daily.at(-7)
 const date=new Date(day.day+'T12:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})
 assert.equal(await p.locator('.plot output').innerText(),date+' UTC · '+usd(day.volume)+' · '+day.purchases+' purchases')
 await p.keyboard.press('Escape')
 await p.fill('#search input','Avery')
 if(device!=='mobile')await p.keyboard.press('Enter')
 await wait('text=10 records')
 await click('.links a[href="#customers"]')
 await p.waitForURL('**/#customers')
 await wait('text=160 records')
 await shot('customers')
 await click('[data-page="2"]')
 await wait('text=Page 2 of 16')
 await p.selectOption('#search select','Frozen')
 await wait('.customers .Frozen')
 await p.selectOption('#search select','')
 await wait('.customers .Active')
 const before=searches.length
 await p.locator('#search input').pressSequentially('Avery',{delay:35})
 await wait('text=10 records')
 assert.equal(searches.length,before+1)
 assert.ok(await p.locator('#search input').evaluate(el=>el===document.activeElement))
 await p.fill('#search input','no-match-example')
 await p.keyboard.press('Enter')
 await wait('.empty')
 await p.fill('#search input','Avery')
 await click('#search button')
 await wait('text=10 records')
 assert.equal(await p.locator('.person').count(),10)
 await click('.person')
 await wait('#status')
 await shot('profile')
 const profile=await (await p.request.get(base+'api/customers/'+p.url().split('/').at(-1))).json()
 assert.equal(await p.locator('#status select').inputValue(),profile.customer.status)
 assert.equal(await p.locator('.history tbody tr').count(),profile.transactions.length)
 assert.equal(await p.locator('.balances strong').nth(1).innerText(),usd(profile.customer.available))
 if(process.env.NOVA_TEST_COPY==='1'){
  for(const status of ['Frozen',profile.customer.status]){
   await p.selectOption('#status select',status)
   await Promise.all([p.waitForResponse(r=>r.request().method()==='PATCH'&&r.status()===200),click('#status button')])
   await p.reload()
   await wait('#status')
   assert.equal(await p.locator('#status select').inputValue(),status)
  }
 }
 await click('.links a[href="#audit"]')
 await wait('text=Profile opened')
 await shot('audit')
 const originalTable=await p.locator('table.audit').elementHandle()
 await p.fill('#audit-search input','Profile opened')
 await p.keyboard.press('Enter')
 await p.waitForURL('**/#audit?q=Profile+opened&type=')
 await originalTable.waitForElementState('hidden')
 await wait('.event')
 assert.ok((await p.locator('.event').allTextContents()).every(t=>t.includes('Profile opened')))
 await p.fill('#audit-search input','')
 await p.selectOption('#eventType','Denied')
 await wait('.audit .Denied')
 await click('#retry')
 await wait('.audit .Denied')
 await click('#logout')
 await wait('.hero')
 assert.equal((await p.request.get(base+'api/customers')).status(),401)
 assert.deepEqual(errors,[])
 await p.close()
 console.log(device,'flow passed')
}
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const sizes=[['desktop',1440,960],['mobile',390,844]]
  if(process.env.NOVA_EXTENDED)sizes.push(['tablet',768,1024],['laptop',1280,800])
  for(const size of sizes)await test(browser,...size)
 }
 finally{await browser.close()}
})()
