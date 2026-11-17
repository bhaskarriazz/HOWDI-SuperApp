// Actual SP04 -> gateway -> PostgreSQL -> SP02 history. Only authentication and Gemini transport are synthetic.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const require=createRequire(new URL('../../../backend/tests/fixtures/spark-image-server.cjs',import.meta.url));
const {Pool}=require('pg'),{startSparkImageFixture}=require('./spark-image-server.cjs');
const url=new URL(process.env.PHASE3_PG_URL);assert.match(url.pathname,/^\/howdi_cw2_[a-z0-9_]+$/);assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
const pool=new Pool({connectionString:url.toString()}),fixture=await startSparkImageFixture(pool);
const out=process.env.SPARK_EVIDENCE_DIR;if(out)await fs.mkdir(out,{recursive:true});
const root=fileURLToPath(new URL('../',import.meta.url));
const vite=await createServer({root,configFile:false,plugins:[react()],server:{host:'127.0.0.1',port:0,proxy:{'/fixture-api':{target:fixture.base,rewrite:p=>p.replace(/^\/fixture-api/,'')}}},logLevel:'error'});await vite.listen();
const base=`http://127.0.0.1:${vite.httpServer.address().port}`;
const{chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==';
const results=[];
try{
  for(const width of[390,768,1280,1440]){
    const page=await browser.newPage({viewport:{width,height:1050}});page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`${base}/tests/fixtures/spark-chat-provider.html#zen=SP04`);
    const snap=page.getByTestId('SP04');await snap.getByRole('button',{name:'Send photo to Gemini',exact:true}).waitFor();
    const count=fixture.requests.length;
    await snap.getByLabel('Choose photo',{exact:true}).setInputFiles({name:'bad.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')});
    await snap.getByText('Choose a PNG or JPEG photo up to 2 MB.',{exact:true}).waitFor();assert.equal(fixture.requests.length,count);
    await snap.getByLabel('Choose photo',{exact:true}).setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await snap.getByRole('img',{name:'Selected photo preview'}).waitFor();assert.equal(fixture.requests.length,count,'selection does not upload');
    if(out)await page.screenshot({path:path.join(out,`spark-image-before-send-${width}.png`),fullPage:true});
    await snap.getByLabel('Your question',{exact:true}).fill('Describe this synthetic photo');
    await snap.getByRole('button',{name:'Send photo to Gemini',exact:true}).click();
    const chat=page.getByTestId('SP02');await chat.getByText('Synthetic photo description for the selected image.',{exact:true}).waitFor();
    assert.equal(fixture.requests.length,count+1);assert.equal(fixture.requests.at(-1).contents.at(-1).parts[1].inlineData.data,png);
    assert.equal(await chat.getByText('AI-generated',{exact:true}).count(),1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    if(out)await page.screenshot({path:path.join(out,`spark-image-answer-${width}.png`),fullPage:true});
    await chat.getByRole('button',{name:'Back',exact:true}).click();
    await snap.getByRole('button',{name:'Send photo to Gemini',exact:true}).waitFor();
    await snap.getByLabel('Choose photo',{exact:true}).setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await snap.getByRole('img',{name:'Selected photo preview'}).waitFor();
    await page.evaluate(()=>sparkChatTest.switch('B'));
    await snap.getByRole('button',{name:'Send photo to Gemini',exact:true}).waitFor();assert.equal(await snap.getByRole('img',{name:'Selected photo preview'}).count(),0);
    assert.equal(await snap.getByLabel('Choose photo',{exact:true}).inputValue(),'');assert.deepEqual(errors,[]);
    results.push({width,photoSelectionBeforeConsent:'NO NETWORK',imageToAnswerReadback:'PASS actual HTTP/PostgreSQL; simulated Gemini',privateImagePersistence:'NOT STORED',accountSwitch:'PASS',horizontalFit:'PASS'});
    console.log(`${width}px image choice/consent, HTTP/PG answer, isolation PASS`);await page.close();
  }
  const rows=(await pool.query('SELECT content FROM howdi_spark_messages m JOIN howdi_spark_conversations c ON c.id=m.conversation_id WHERE c.user_id=80801')).rows;
  assert.doesNotMatch(JSON.stringify(rows),/iVBOR|inlineData|mime_type/);
  if(out)await fs.writeFile(path.join(out,'image-browser-results.json'),JSON.stringify(results,null,2));
}finally{await browser.close();await vite.close();await fixture.close();await pool.end();}
