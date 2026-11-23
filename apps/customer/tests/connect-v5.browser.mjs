
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = resolve(process.env.HOWDI_BROWSER_DIST || 'apps/customer/dist');
if (!process.env.HOWDI_BROWSER_EVIDENCE) throw new Error('Set HOWDI_BROWSER_EVIDENCE to a test output directory.');
const output = resolve(process.env.HOWDI_BROWSER_EVIDENCE);
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.webm':'video/webm','.png':'image/png','.jpg':'image/jpeg'};
const media = await readFile('apps/customer/src/assets/intro/howdi-intro.webm');
await mkdir(output,{recursive:true});
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path === '/browser-test-media.webm') {
    res.writeHead(200,{'Content-Type':'video/webm','Content-Length':media.length});
    return res.end(media);
  }
  const target = resolve(root, path === '/' ? 'index.html' : '.' + path);
  if (!target.startsWith(root + sep)) return res.writeHead(404).end();
  try { const data=await readFile(target); res.writeHead(200,{'Content-Type':types[extname(target)]||'application/octet-stream'}).end(data); }
  catch { res.writeHead(404).end(); }
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
const results = [];
const user = {id:91,full_name:'Lina Review',public_username:'lina_review',username:'lina_review',account_status:'ACTIVE'};
const post = {id:101,full_name:'Mira Rao',public_username:'mira',content:'Review fixture: a new handwoven tote.',post_type:'POST',created_at:'2026-11-23T10:00:00Z',audience_scope:'EVERYONE',public_key:'PST-123456ABCDEF',allow_comments:true,visibility:'PUBLIC',comment_count:1};
const story = {id:501,full_name:'Mira Rao',public_username:'mira',content:'Review fixture: a studio afternoon.',audience:'Everyone',created_at:'2026-11-23T10:00:00Z'};
const conv = {id:11,full_name:'Mira Rao',public_username:'mira',last_message:'Hello Lina',last_message_at:'2026-11-23T10:00:00Z'};
const stamp = '2026-11-23T10:00:00Z';
async function open(width, mode) {
  const context = await browser.newContext({ viewport:{width,height:width>=1280?950:850}, colorScheme:mode, reducedMotion:'reduce',
    ...(width === 390 && mode === 'light' && process.env.HOWDI_RECORD !== '0' ? {recordVideo:{dir:output, size:{width:390,height:850}}}: {}) });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const pageErrors=[];
  page.on('pageerror',e=>pageErrors.push(e.message));
  await page.addInitScript(({user, mode})=>{
    localStorage.setItem('howdiWelcomeSeen','1');
    localStorage.setItem('howdiIntroSeen','1');
    localStorage.setItem('howdiUser',JSON.stringify(user));
    localStorage.setItem('howdiSessionToken','browser-fixture-session-not-a-secret');
    addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.theme=mode; }, {once:true});
  },{user,mode});
  let commentsFail = true, vibeFail=true;
  const seen = [];
  await page.route('**/*', async (route)=>{
    const req=route.request(), url=new URL(req.url()), p=url.pathname;
    if(p.startsWith('/api/')){
      seen.push(req.method()+' '+p);
      const json=(x={},status=200)=>route.fulfill({status,json:{status:status<400?'success':'error',...x},headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Allow-Methods':'GET, POST, PATCH, DELETE, OPTIONS'}});
      if(req.method()==='OPTIONS')return json();
      if(p==='/api/profile/me')return json({user,profile:user});
      if(p==='/api/connect/feed')return json({posts:[post],items:[post]});
      if(p==='/api/connect/stories')return json({stories:[story]});
      if(p==='/api/connect/posts/101/comments'){
        if(req.method()==='POST')return json({comment:{id:32,content:req.postDataJSON().content,public_username:'lina_review',is_mine:true,created_at:stamp},comment_count:2},201);
        if(commentsFail){commentsFail=false;return json({message:'Fixture outage: comments could not load.'},503);}
        return json({comments:[{id:31,content:'Review fixture: lovely colours.',public_username:'mira',full_name:'Mira Rao',created_at:stamp,reply_count:1}],total_count:1});
      }
      if(p==='/api/connect/public-profile/username/mira')return json({profile:{public_username:'mira',full_name:'Mira Rao'},posts:[]});
      if(p.endsWith('/username/mira/follow'))return json({following:true});
      if(p==='/api/connect/conversations')return json({conversations:[conv]});
      if(p==='/api/connect/conversations/11/messages')return json({messages:[{id:22,message_text:'Hello Lina',created_at:stamp,is_mine:false}]});
      if(p.startsWith('/api/v1/vibes/feed/')){
        if(vibeFail){vibeFail=false;return json({message:'Fixture outage: Vibes could not load.'},503);}
        return json({items:[{id:'browser-vibe',caption:'Review fixture: source video',creator:{name:'Mira Rao',username:'mira'},media:[{type:'video',url:base+'/browser-test-media.webm'}],stats:{comments:2},viewerState:{}}]});
      }
      if(p==='/api/v1/vibes/browser-vibe/comments') return json({comments:[{id:42,comment_text:'Review fixture: Vibe comment.',creator:{name:'Mira Rao',username:'mira'}}]});
      return json({items:[],posts:[],stories:[],conversations:[],messages:[],settings:{},sections:{},rooms:[],products:[]});
    }
    if(url.origin!==base) return route.abort();
    return route.continue();
  });
  try {
    await page.goto(base);
    const dock=page.locator('.howdi-dock-v2');
    const tabs=page.getByRole('navigation',{name:'Connect sections'});
    const check=async (name, work) => {
      try { await work(); results.push({width,mode,name,status:'PASS'}); }
      catch (error) { results.push({width,mode,name,status:'FAIL',details:error.message.split('\n').slice(0,14).join(' ')}); }
    };
    const capture=async(label)=>page.screenshot({path:resolve(output,width+'-'+mode+'-'+label+'.png'),animations:'disabled'});
    await check('Canonical dock and single Connect section strip',async()=>{
      await dock.getByRole('button',{name:'Open Connect'}).click();
      assert.deepEqual(await dock.locator('button').evaluateAll(nodes=>nodes.map(n=>n.dataset.destination)),['connect','shop','spark','move','work','learn']);
      await tabs.getByRole('button',{name:'Feed',exact:true}).waitFor();
      assert.equal(await tabs.count(),1);
      const box=await dock.boundingBox();
      assert.ok(width>=1024 ? box.x===0 && box.height>box.width : box.y>650 && box.width>box.height,JSON.stringify(box));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
      await capture('feed');
    });
    await check('Inline Feed comments, failure and retry',async()=>{
      const region=page.getByRole('region',{name:'Connect home'});
      const action=region.getByRole('button',{name:/^(comment|reply)/i}).first();
      await action.click();
      const thread=page.getByRole('region',{name:/comments/i}).first();
      await thread.getByRole('alert').waitFor();
      assert.equal(await page.getByRole('dialog',{name:/comments/i}).count(),0);
      const retry=thread.getByRole('button',{name:/retry/i});
      await retry.scrollIntoViewIfNeeded();
      await retry.click();
      await thread.getByText('Review fixture: lovely colours.').waitFor();
      await capture('feed-comments');
      await page.keyboard.press('Escape');
    });
    await check('Story view and inline editor',async()=>{
      await tabs.getByRole('button',{name:'Stories',exact:true}).click();
      await page.getByRole('button',{name:/Story by Mira Rao/}).click();
      await page.getByText('Review fixture: a studio afternoon.').first().waitFor();
      await capture('stories');
      const create=page.getByRole('button',{name:/^(add story|create story|new story|your story)/i}).first();
      await create.click();
      await page.getByRole('region',{name:'New story'}).waitFor();
      assert.equal(await page.getByRole('dialog',{name:/story/i}).count(),0);
      await capture('story-composer');
    });
    await check('Vibe retry and uncropped manual playback',async()=>{
      await tabs.getByRole('button',{name:'Vibe',exact:true}).click();
      const vibe=page.getByRole('region',{name:'Vibe',exact:true});
      await vibe.getByRole('button',{name:'Retry Vibes'}).click();
      const video=vibe.locator('video').first();
      await video.waitFor();
      assert.equal(await video.evaluate(el=>getComputedStyle(el).objectFit),'contain');
      await vibe.getByRole('button',{name:'Play',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('.vf2 video')?.currentTime>0,{},{timeout:6500});
      await capture('vibe');
      await vibe.getByRole('button',{name:/^Comment,/i}).click();
      await vibe.getByText('Review fixture: Vibe comment.').waitFor();
      assert.equal(await page.getByRole('dialog',{name:'Vibe comments'}).count(),0);
      await capture('vibe-comments');
      await vibe.getByRole('button',{name:'Close Vibe comments'}).click();
      await vibe.getByRole('button',{name:'Back to Connect'}).click();
    });
    await check('Named conversation and inline attachment/HPay tools',async()=>{
      await tabs.getByRole('button',{name:'Messages',exact:true}).click();
      await page.getByRole('button',{name:/Mira Rao/}).first().click();
      const chat=page.getByRole('region',{name:/chat with Mira Rao/i}).or(page.getByRole('complementary',{name:/chat with Mira Rao/i})).or(page.locator('[aria-label="Chat with Mira Rao"]')).first();
      await chat.getByRole('button',{name:'Voice call'}).waitFor();
      await chat.getByRole('button',{name:'Video call'}).waitFor();
      await chat.getByRole('button',{name:/open attachment and howdi tools/i}).click();
      for (const name of ['Photos','Camera','Video','Document','Location','Shop product','Order','Request money']) await chat.getByRole('button',{name,exact:true}).waitFor();
      for (const name of ['Send money','Recharge','Bills','Tickets','Gift card','QR Pay']) {
        assert.ok(await chat.getByRole('button',{name,exact:false}).first().isDisabled(), name+' should stay disabled');
      }
      await capture('messages');
    });
    await check('Logo returns to global Home and no uncaught React errors',async()=>{
      await page.getByRole('button',{name:'HOWDI Home',exact:true}).first().click();
      await page.locator('.howdi-app[data-active-pillar="howdihome"]').waitFor();
      await page.locator('[data-testid="G01"] .zk-page.zh-home').waitFor();
      await capture('home');
      assert.deepEqual(pageErrors,[]);
    });
  } finally {
    const recording=page.video();
    await context.close();
    if(recording) await recording.saveAs(resolve(output,'390-light-react-walkthrough.webm'));
    await writeFile(resolve(output,width+'-'+mode+'-requests.json'),JSON.stringify({seen,pageErrors},null,2));
  }
}
try {
  browser=await chromium.launch(process.env.HOWDI_CHROME?{executablePath:process.env.HOWDI_CHROME}:undefined);
  const widths=(process.env.HOWDI_WIDTHS||'360,390,768,820,1024,1280,1440,1920').split(',').map(Number);
  const modes=(process.env.HOWDI_MODES||'light,dark').split(',');
  // Keep only two Chromium contexts active so media playback and inline retries stay stable on Windows.
  const cases=widths.flatMap(width=>modes.map(mode=>[width,mode]));
  for(let i=0;i<cases.length;i+=2) await Promise.all(cases.slice(i,i+2).map(args=>open(...args)));
} finally {
  await browser?.close();
  await new Promise(r=>server.close(r));
  await writeFile(resolve(output,'results.json'),JSON.stringify({evidence:'Built React app with intercepted API fixtures. Live authenticated acceptance remains pending.',results},null,2));
  for(const r of results) console.log(r.status,r.width,r.mode,r.name,r.details||'');
}
if(results.some(r=>r.status==='FAIL'))process.exitCode=1;

