const path=require('path');
const {chromium}=require('playwright');
const RACINE=path.resolve(process.env.BENCH_ROOT||path.resolve(__dirname,'../../..'));
const H=require(path.join(RACINE,'tools','bench_common.js'));
const HTML='file:///'+path.join(RACINE,'THEOLOGICUS.html').replace(/\\/g,'/');
(async()=>{
  const b=await chromium.launch({args:['--no-sandbox']});
  const page=await b.newPage({viewport:{width:1280,height:900}});
  await page.addInitScript(()=>{try{localStorage.setItem('theologicus_wizard_skipped','1');localStorage.setItem('theo_sync_on_v1','0')}catch(e){}});
  await page.goto(HTML,{waitUntil:'domcontentloaded',timeout:180000});
  await H.adminLogin(page); await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
  await page.evaluate(()=>{const w=document.getElementById('chat-container');const d=document.createElement('div');
    d.className='message assistant';d.dataset.msgId=String(Date.now());
    const l=document.createElement('div');l.className='msg-label';l.textContent='▸ THEOLOGICUS';
    const c=document.createElement('div');c.className='message-content';c.id='mc-'+d.dataset.msgId;
    const p=document.createElement('p');p.textContent='La grâce sola gratia éclaire tout ce passage.';
    c.appendChild(p);d.appendChild(l);d.appendChild(c);w.appendChild(d);d.scrollIntoView({block:'center'});
    const r=document.createRange();r.setStart(p.firstChild,9);r.setEnd(p.firstChild,20);
    const s=getSelection();s.removeAllRanges();s.addRange(r);});
  await page.waitForTimeout(800);
  const box=await page.evaluate(()=>{const b=document.getElementById('atc-bubble');if(!b||b.style.display==='none')return null;const r=b.getBoundingClientRect();return {x:r.left-14,y:r.top-14,width:r.width+28,height:r.height+28};});
  if(!box){console.log('BULLE FERMEE');await b.close();return;}
  await page.screenshot({path:path.join(__dirname,'bulle.png'),clip:box});
  console.log('OK',JSON.stringify(box));
  await b.close();
})();
