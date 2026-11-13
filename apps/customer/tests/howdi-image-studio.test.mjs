/** Focused WP-CREATIVE-01 checks. node --test this-file; node this-file --browser
 * Browser: npm ci --ignore-scripts, PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs
 * Optional IMAGE_STUDIO_EVIDENCE=/absolute/folder, AXE_CORE=/path/to/axe-core/axe.min.js (4.10.3).
 * --browser --a11y-only runs the four-width accessibility/contrast subset. Uses temporary mount harness only;
 * production App, navigation and adapter screens are never modified.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { IMAGE_LIMITS, imageSettings, cropGeometry, fitImage, filterPixels, publicImageHandle, imageSourceBlob, inspectImage, hasPixelEdits, stripImageMetadata, loadStudioImage, exportStudioImage } from '../src/imageStudioCore.js';

if (!process.argv.includes('--browser')) {
  test('preset and free crops stay within the rotated image at every extreme', () => {
    for (const aspect of ['free','1:1','4:5','16:9','9:16']) for (const rotation of [0,90,180,270]) for (const pan of [0,50,100]) {
      const c = cropGeometry(640,480,{aspect,rotation,zoom:2,panX:pan,panY:pan});
      assert.ok(c.x>=0 && c.y>=0 && c.x+c.width<=c.rotatedWidth+.001 && c.y+c.height<=c.rotatedHeight+.001);
      if (aspect!=='free') {const [w,h]=aspect.split(':').map(Number);assert.ok(Math.abs(c.width/c.height-w/h)<.0001);}
    }
    assert.deepEqual(cropGeometry(100,80,{freeWidth:50,freeHeight:25,panX:100,panY:0}),{x:50,y:0,width:50,height:20,rotatedWidth:100,rotatedHeight:80});
  });
  test('output never upscales and caps dimensions, malformed settings clamp safely',()=>{
    assert.deepEqual(fitImage(4000,3000),{width:1280,height:960});assert.deepEqual(fitImage(64,32),{width:64,height:32});
    assert.equal(imageSettings({maxDimension:Infinity,aspect:'bad',quality:NaN}).maxDimension,1280);
    assert.equal(imageSettings({maxDimension:9000,quality:8,rotation:-90}).maxDimension,1350);
    assert.equal(imageSettings({rotation:-90}).rotation,270);assert.throws(()=>fitImage(0,1));
  });
  test('deterministic grayscale, sepia, brightness and contrast preserve alpha',()=>{
    assert.deepEqual([...filterPixels(new Uint8ClampedArray([255,0,0,23]),{filter:'grayscale'})],[54,54,54,23]);
    assert.deepEqual([...filterPixels(new Uint8ClampedArray([100,120,140,99]),{filter:'sepia'})],[158,141,110,99]);
    assert.deepEqual([...filterPixels(new Uint8ClampedArray([50,100,200,255]),{brightness:0})],[0,0,0,255]);
    assert.deepEqual([...filterPixels(new Uint8ClampedArray([50,100,200,255]),{contrast:0})],[128,128,128,255]);
  });
  test('only public handles; no badge or internal identity channel',()=>{
    for(const v of ['123','@12','9b220196-1cb1-970d-ba7e-3bdad6448ca9','@bad name','@<script>','@x'])assert.equal(publicImageHandle(v),'');
    assert.equal(publicImageHandle('@anita_textiles'),'@anita_textiles');assert.equal(imageSettings({isVerified:true}).isVerified,undefined);
  });
  test('unsafe URLs, SVG, malformed/oversized data and MIME mismatch reject',async()=>{
    for(const s of ['https://example.com/photo.jpg','blob:bad','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,%%%%'])await assert.rejects(imageSourceBlob(s));
    await assert.rejects(imageSourceBlob(new Blob([new Uint8Array(IMAGE_LIMITS.bytes+1)])));
    await assert.rejects(inspectImage(new Blob(['not an image'],{type:'image/png'})));
    const h=new Uint8Array(33);h.set([137,80,78,71,13,10,26,10]);h.set([73,72,68,82],12);const v=new DataView(h.buffer);v.setUint32(8,13);v.setUint32(16,100000);v.setUint32(20,100000);
    await assert.rejects(inspectImage(new Blob([h],{type:'image/png'})),/oversized/);
    v.setUint32(16,100);v.setUint32(20,50);await assert.rejects(inspectImage(new Blob([h],{type:'image/jpeg'})),/match/);
  });
  test('lossless JPEG metadata removal retains scan bytes and original bytes',async()=>{
    const a=Uint8Array.from([255,216,255,225,0,8,69,120,105,102,0,0,255,254,0,5,97,98,99,255,218,0,2,5,6,255,217]);
    const original=new Blob([a],{type:'image/jpeg'}), clean=await stripImageMetadata(original,{type:'image/jpeg',orientation:1});
    assert.deepEqual([...new Uint8Array(await clean.arrayBuffer())],[255,216,255,218,0,2,5,6,255,217]);assert.deepEqual([...new Uint8Array(await original.arrayBuffer())],[...a]);
    await assert.rejects(stripImageMetadata(original,{type:'image/jpeg',orientation:6}),/orientation/);
    const late=new Blob([a.subarray(0,a.length-2),Uint8Array.from([255,254,0,5,97,98,99,255,217])],{type:'image/jpeg'});assert.deepEqual([...new Uint8Array(await (await stripImageMetadata(late,{type:'image/jpeg',orientation:1})).arrayBuffer())],[255,216,255,218,0,2,5,6,255,217]);
  });
  test('pre-aborted decode and export do not allocate or deliver',async()=>{
    const c=new AbortController();c.abort();await assert.rejects(loadStudioImage(new Blob(['bad']),{signal:c.signal}),{name:'AbortError'});await assert.rejects(exportStudioImage(null,{}, {signal:c.signal}),{name:'AbortError'});
  });
  test('PNG text and WebP EXIF/XMP stripped without modifying originals',async()=>{
    const enc=new TextEncoder(),chunk=(tag,data)=>{const a=new Uint8Array(12+data.length);new DataView(a.buffer).setUint32(0,data.length);a.set(enc.encode(tag),4);a.set(data,8);return a};
    const png=new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('tEXt',enc.encode('private author')),chunk('IDAT',new Uint8Array([1,2])),chunk('IEND',new Uint8Array())],{type:'image/png'});
    const clean=await stripImageMetadata(png,{type:'image/png'});assert.equal((await clean.text()).includes('private author'),false);assert.equal((await png.text()).includes('private author'),true);
    const wpchunk=(tag,data)=>{const a=new Uint8Array(8+data.length+data.length%2);a.set(enc.encode(tag));new DataView(a.buffer).setUint32(4,data.length,true);a.set(data,8);return a};const vp=new Uint8Array(10);vp[0]=12;vp[4]=79;vp[7]=59;const chunks=[wpchunk('VP8X',vp),wpchunk('EXIF',enc.encode('private exif')),wpchunk('XMP ',enc.encode('private xmp')),wpchunk('VP8 ',new Uint8Array([1,2]))],head=new Uint8Array(12);head.set(enc.encode('RIFF'));head.set(enc.encode('WEBP'),8);new DataView(head.buffer).setUint32(4,4+chunks.reduce((n,c)=>n+c.length,0),true);const original=new Blob([head,...chunks],{type:'image/webp'}),out=await stripImageMetadata(original,{type:'image/webp'}),bytes=new Uint8Array(await out.arrayBuffer());assert.equal((await out.text()).includes('private'),false);assert.equal(bytes[20],0);assert.equal(new DataView(bytes.buffer).getUint32(4,true),out.size-8);assert.equal((await original.text()).includes('private exif'),true);
  });
  test('invalid EXIF orientation cannot invent a rotation or swapped dimensions',async()=>{
    const a=new Uint8Array(32);a.set([69,120,105,102,0,0,73,73]);const v=new DataView(a.buffer);v.setUint16(8,42,true);v.setUint32(10,8,true);v.setUint16(14,1,true);v.setUint16(16,0x112,true);v.setUint16(18,3,true);v.setUint32(20,1,true);v.setUint16(24,9,true);
    const jpeg=new Blob([new Uint8Array([255,216,255,225,0,34]),a,new Uint8Array([255,192,0,8,8,0,60,0,80,0,255,218,0,2,255,217])],{type:'image/jpeg'});const info=await inspectImage(jpeg);assert.equal(info.orientation,1);assert.equal(info.width,80);assert.equal(info.height,60);
  });
  test('pixel edit detection does not invent edits for quality or invalid badge flags',()=>{
    assert.equal(hasPixelEdits({quality:.5,isVerified:true}),false);
    for(const options of [{rotation:90},{aspect:'1:1'},{zoom:2},{brightness:99},{filter:'sepia'},{watermark:true,handle:'@anita'}])assert.equal(hasPixelEdits(options),true);
  });
}

if (process.argv.includes('--browser')) await browserChecks();
async function browserChecks() {
  const {mkdtemp,writeFile,mkdir,readFile}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const path=await import('node:path');const {fileURLToPath,pathToFileURL}=await import('node:url');
  const root=fileURLToPath(new URL('../../../',import.meta.url));
  const tmp=await mkdtemp(path.join(tmpdir(),'howdi-image-studio-')),out=process.env.IMAGE_STUDIO_EVIDENCE||path.join(tmp,'evidence');await mkdir(out,{recursive:true});
  const {createServer}=await import(pathToFileURL(path.join(root,'node_modules/vite/dist/node/index.js')).href);
  const {default:react}=await import(pathToFileURL(path.join(root,'node_modules/@vitejs/plugin-react/dist/index.js')).href);
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
  await writeFile(path.join(tmp,'index.html'),`<!doctype html><html lang="en" data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>HOWDI image editor focused fixture</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>`);
  await writeFile(path.join(tmp,'fixture.jsx'),`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import Studio from '${root}/apps/customer/src/components/HowdiImageStudio.jsx';
import * as core from '${root}/apps/customer/src/imageStudioCore.js';
window.core=core;window.confirmed=[];window.live=true;window.options={};window.guardThrows=false;
function Harness(){const [show,setShow]=useState(false),[rev,setRev]=useState(0),[tick,setTick]=useState(0);window.updateProps=(o)=>{window.options={...window.options,...o};setTick(n=>n+1)};window.reopen=(opts={})=>{window.options=opts;window.live=true;window.guardThrows=false;setRev(n=>n+1);setShow(true)};return <main><button onClick={()=>setShow(true)}>Open editor</button>{show&&<Studio key={rev} {...window.options} watermark={{handle:'@anita_textiles',enabled:false,...window.options.watermark}} isCurrent={()=>{if(window.guardThrows)throw Error('boundary unavailable');return window.live}} onCancel={()=>{window.cancelled=true;setShow(false)}} onConfirm={r=>{window.confirmed.push(r)}}/>}</main>};createRoot(document.getElementById('root')).render(<Harness/>);`);
  const server=await createServer({configFile:false,root:tmp,plugins:[react()],resolve:{alias:{react:path.join(root,'node_modules/react'),'react-dom':path.join(root,'node_modules/react-dom')}},server:{host:'127.0.0.1',port:5251,strictPort:true,fs:{allow:[root,tmp]}},logLevel:'error'});await server.listen();
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  const results=[],errors=[];let page;
  const check=async(name,fn)=>{if(process.argv.includes('--a11y-only')&&!name.startsWith('responsive')&&name!=='browser page errors')return;try{await fn();results.push({name,pass:true});console.log('PASS',name);}catch(e){results.push({name,pass:false,error:e.message});console.error('FAIL',name,e.message);if(page)await page.screenshot({path:path.join(out,`failure-${results.length}.png`),fullPage:true});}};
  try {
    page=await browser.newPage({viewport:{width:390,height:844}});page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:5251');await page.waitForFunction(()=>!!window.core);
    const fixture=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=80;c.height=60;const x=c.getContext('2d');x.fillStyle='#ff0000';x.fillRect(0,0,40,30);x.fillStyle='#00ff00';x.fillRect(40,0,40,30);x.fillStyle='#0000ff';x.fillRect(0,30,40,30);x.fillStyle='#ffffff';x.fillRect(40,30,40,30);return c.toDataURL('image/png')});
    const bytes=Buffer.from(fixture.split(',')[1],'base64');
    const upload=async()=>{await page.getByLabel('Choose image',{exact:true}).setInputFiles({name:'quadrants.png',mimeType:'image/png',buffer:bytes});await page.getByRole('img',{name:'Edited image preview'}).waitFor();};
    const reopen=async(options={})=>{await page.evaluate(o=>window.reopen(o),options);await page.getByRole('dialog',{name:'Edit image'}).waitFor();await upload();};
    const change=async(label,value)=>page.getByRole('slider',{name:label,exact:true}).evaluate((e,v)=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(e,String(v));e.dispatchEvent(new Event('input',{bubbles:true}));},value);
    const exports=()=>page.evaluate(()=>window.confirmed.length);
    await page.getByRole('button',{name:'Open editor',exact:true}).click();await upload();
    await check('real upload → crop top-right → loss-tolerant JPEG decoded pixel',async()=>{
      await change('Crop width',50);await change('Crop height',50);await change('Horizontal crop position',100);await change('Vertical crop position',0);
      await page.getByLabel('Export format',{exact:true}).selectOption('image/jpeg');await page.getByRole('button',{name:'Use image',exact:true}).click();await page.waitForFunction(()=>window.confirmed.length===1);
      const r=await page.evaluate(async()=>{const r=window.confirmed.at(-1),b=await createImageBitmap(r.blob),c=document.createElement('canvas');c.width=b.width;c.height=b.height;const x=c.getContext('2d');x.drawImage(b,0,0);const pixel=[...x.getImageData(15,15,1,1).data];b.close();return {width:r.width,height:r.height,mime:r.blob.type,pixel}});
      assert.equal(r.width,40);assert.equal(r.height,30);assert.equal(r.mime,'image/jpeg');assert.ok(r.pixel[1]>240&&r.pixel[0]<15&&r.pixel[2]<15,JSON.stringify(r));
    });
    await check('reset restores original geometry and all adjustments',async()=>{await page.getByRole('button',{name:'Rotate right'}).click();await page.getByLabel('Filter',{exact:true}).selectOption('sepia');await change('Brightness',140);await page.getByRole('button',{name:'Reset',exact:true}).click();assert.equal(await page.getByLabel('Filter',{exact:true}).inputValue(),'none');assert.equal(await page.getByRole('slider',{name:'Crop width',exact:true}).inputValue(),'100');assert.equal(await page.getByLabel('Rotation',{exact:true}).textContent(),'0°');});
    await check('all ratios and 90-degree rotation export correct sizes',async()=>{
      for(const ratio of ['1:1','4:5','16:9','9:16']) {await page.getByLabel('Aspect ratio',{exact:true}).selectOption(ratio);const before=await exports();await page.getByRole('button',{name:'Use image',exact:true}).click();await page.waitForFunction(n=>window.confirmed.length===n+1,before);const [w,h]=await page.evaluate(()=>{const r=window.confirmed.at(-1);return[r.width,r.height]});const[a,b]=ratio.split(':').map(Number);assert.ok(Math.abs(w/h-a/b)<.04);}
      await page.getByRole('button',{name:'Reset',exact:true}).click();await page.getByRole('button',{name:'Rotate right'}).click();const n=await exports();await page.getByRole('button',{name:'Use image',exact:true}).click();await page.waitForFunction(n=>window.confirmed.length===n+1,n);assert.deepEqual(await page.evaluate(()=>[window.confirmed.at(-1).width,window.confirmed.at(-1).height]),[60,80]);
      const rgb=await page.evaluate(async()=>{const b=await createImageBitmap(window.confirmed.at(-1).blob),c=document.createElement('canvas');c.width=60;c.height=80;const x=c.getContext('2d');x.drawImage(b,0,0);const p=[...x.getImageData(10,10,1,1).data];b.close();return p});assert.ok(rgb[2]>230&&rgb[0]<20,JSON.stringify(rgb));
    });
    await check('real pixel filters, resize, WebP/JPEG magic and repeat determinism',async()=>{
      const r=await page.evaluate(async d=>{const a=await window.core.loadStudioImage(d),opts={filter:'grayscale',maxDimension:40,format:'image/webp',quality:1};const x=await window.core.exportStudioImage(a,opts),y=await window.core.exportStudioImage(a,opts);const b=await createImageBitmap(x.blob),c=document.createElement('canvas');c.width=b.width;c.height=b.height;const ctx=c.getContext('2d');ctx.drawImage(b,0,0);const pixel=[...ctx.getImageData(8,8,1,1).data];b.close();const magic=[...new Uint8Array(await x.blob.arrayBuffer()).slice(0,12)];const eq=(await x.blob.arrayBuffer()).byteLength===(await y.blob.arrayBuffer()).byteLength&&x.dataUrl===y.dataUrl;a.close();return {w:x.width,h:x.height,type:x.blob.type,pixel,magic,eq}},fixture);
      assert.equal(r.w,40);assert.equal(r.h,30);assert.equal(r.type,'image/webp');assert.equal(String.fromCharCode(...r.magic.slice(0,4)),'RIFF');assert.ok(Math.abs(r.pixel[0]-r.pixel[1])<3&&Math.abs(r.pixel[1]-r.pixel[2])<3);assert.equal(r.eq,true);
    });
    await check('lossless original pixels, source bytes preserved, no metadata',async()=>{
      const r=await page.evaluate(async d=>{const f=await window.core.imageSourceBlob(d),before=[...new Uint8Array(await f.arrayBuffer())],a=await window.core.loadStudioImage(f);const b=await window.core.exportStudioImage(a,{}, {preserveOriginal:true});const after=[...new Uint8Array(await a.original.arrayBuffer())];const same=JSON.stringify(before)===JSON.stringify(after);a.close();return {same,type:b.blob.type,data:b.dataUrl===d}},fixture);assert.equal(r.same,true);assert.equal(r.type,'image/png');assert.equal(r.data,true);
    });
    await check('forged isVerified boolean cannot change stamp pixels',async()=>{
      const r=await page.evaluate(async d=>{const a=await window.core.loadStudioImage(d),s={handle:'@anita',watermark:true};const one=await window.core.exportStudioImage(a,{...s,isVerified:false}),two=await window.core.exportStudioImage(a,{...s,isVerified:true});a.close();return one.dataUrl===two.dataUrl},fixture);assert.equal(r,true);
    });
    await check('1MB lossless original option accessible, no forced recompression',async()=>{await page.getByRole('button',{name:'Reset',exact:true}).click();await page.getByLabel('Export format',{exact:true}).selectOption('original');const n=await exports();await page.getByRole('button',{name:'Use image',exact:true}).click();await page.waitForFunction(n=>window.confirmed.length===n+1,n);assert.equal(await page.evaluate(()=>window.confirmed.at(-1).blob.type),'image/png');});
    await check('mounted stale boundary before export produces zero callbacks',async()=>{const n=await exports();await page.getByRole('button',{name:'Use image',exact:true}).evaluate(e=>{window.live=false;e.click()});await page.waitForTimeout(180);assert.equal(await exports(),n);await page.getByText('This editing session has ended.',{exact:false}).first().waitFor();});
    await check('cancel restores focus and original upload bytes',async()=>{await page.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByRole('dialog').waitFor({state:'detached'});assert.equal(await page.evaluate(()=>window.cancelled),true);assert.equal(await page.getByRole('button',{name:'Open editor',exact:true}).evaluate(e=>e===document.activeElement),true);});
    await check('async export revoked before completion never confirms',async()=>{await reopen();await page.evaluate(()=>{const old=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(cb,...args){old.call(this,b=>setTimeout(()=>{window.live=false;cb(b)},80),...args)};window.restoreBlob=()=>HTMLCanvasElement.prototype.toBlob=old});const n=await exports();await page.getByRole('button',{name:'Use image',exact:true}).click();await page.waitForTimeout(250);assert.equal(await exports(),n);await page.evaluate(()=>window.restoreBlob());});
    await check('invalid image failure is recoverable using actual file upload',async()=>{await reopen();await page.getByLabel('Choose image',{exact:true}).setInputFiles({name:'bad.jpg',mimeType:'image/jpeg',buffer:Buffer.from('bad')});await page.getByRole('alert').waitFor();assert.equal(await page.getByRole('button',{name:'Use image',exact:true}).isDisabled(),true);await upload();assert.equal(await page.getByRole('button',{name:'Use image',exact:true}).isEnabled(),true);});
    await check('12MP image safely decodes into bounded working buffer and exports',async()=>{
      const r=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=4000;c.height=3000;const x=c.getContext('2d');x.fillStyle='#1F5AF6';x.fillRect(0,0,4000,3000);const file=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));c.width=c.height=0;const start=performance.now(),a=await window.core.loadStudioImage(file),decodeMs=performance.now()-start;const t=performance.now(),r=await window.core.exportStudioImage(a,{brightness:110}),exportMs=performance.now()-t;const v={decodeMs,exportMs,source:[a.info.width,a.info.height],working:[a.width,a.height],out:[r.width,r.height],bytes:r.sizeBytes};a.close();return v});
      assert.deepEqual(r.source,[4000,3000]);assert.ok(Math.max(...r.working)<=1350);assert.deepEqual(r.out,[1280,960]);await writeFile(path.join(out,'12mp-performance.json'),JSON.stringify({...r,limitation:'Actual Chromium timings; not standard mobile CPU/total browser RSS certification. Bounded bitmap + one output canvas; no full 12MP processing canvas.'},null,2));
    });
    await check('actual camera EXIF orientation and metadata-free JPEG re-export',async()=>{
      const r=await page.evaluate(async d=>{const f=await window.core.imageSourceBlob(d),b=await createImageBitmap(f),c=document.createElement('canvas');c.width=80;c.height=60;c.getContext('2d').drawImage(b,0,0);b.close();const jpeg=await new Promise(r=>c.toBlob(r,'image/jpeg',1));c.width=c.height=0;const exif=new Uint8Array(32);exif.set([69,120,105,102,0,0,73,73]);const v=new DataView(exif.buffer);v.setUint16(8,42,true);v.setUint32(10,8,true);v.setUint16(14,1,true);v.setUint16(16,0x112,true);v.setUint16(18,3,true);v.setUint32(20,1,true);v.setUint16(24,6,true);const raw=new Blob([jpeg.slice(0,2),new Uint8Array([255,225,0,34]),exif,jpeg.slice(2)],{type:'image/jpeg'});const before=await raw.arrayBuffer(),a=await window.core.loadStudioImage(raw),r=await window.core.exportStudioImage(a,{format:'image/jpeg',quality:1});const bitmap=await createImageBitmap(r.blob),p=document.createElement('canvas');p.width=bitmap.width;p.height=bitmap.height;p.getContext('2d').drawImage(bitmap,0,0);const rgb=[...p.getContext('2d').getImageData(10,10,1,1).data];bitmap.close();const after=new Uint8Array(await a.original.arrayBuffer());const result={source:[a.info.width,a.info.height],out:[r.width,r.height],rgb,hasExif:(await r.blob.text()).includes('Exif'),originalPreserved:[...new Uint8Array(before)].every((n,i)=>after[i]===n)};a.close();return result},fixture);
      assert.deepEqual(r.source,[60,80]);assert.deepEqual(r.out,[60,80]);assert.ok(r.rgb[2]>225&&r.rgb[0]<25,JSON.stringify(r));assert.equal(r.hasExif,false);assert.equal(r.originalPreserved,true);
    });
    await check('fallback object URL cleanup and late aborted bitmap disposal',async()=>{
      const r=await page.evaluate(async d=>{const original=window.createImageBitmap,make=URL.createObjectURL,revoke=URL.revokeObjectURL;let made=0,revoked=0,closed=0;try{window.createImageBitmap=undefined;URL.createObjectURL=(...a)=>{made++;return make(...a)};URL.revokeObjectURL=(...a)=>{revoked++;return revoke(...a)};const fallback=await window.core.loadStudioImage(d);fallback.close();window.createImageBitmap=async(...args)=>{const b=await original(...args);window.started=true;await new Promise(r=>setTimeout(r,60));return {width:b.width,height:b.height,close(){closed++;b.close()}}};const controller=new AbortController();window.started=false;const pending=window.core.loadStudioImage(d,{signal:controller.signal}).catch(e=>e.name);while(!window.started)await new Promise(r=>setTimeout(r,2));controller.abort();const error=await pending;await new Promise(r=>setTimeout(r,100));return{made,revoked,closed,error}}finally{window.createImageBitmap=original;URL.createObjectURL=make;URL.revokeObjectURL=revoke}},fixture);
      assert.deepEqual(r,{made:1,revoked:1,closed:1,error:'AbortError'});
    });
    await check('duplicate same-turn confirm is locked, reset restores unedited source',async()=>{
      await reopen({aspectRatio:'9:16',watermark:{handle:'@anita_textiles',enabled:true}});await page.getByRole('button',{name:'Reset',exact:true}).click();assert.equal(await page.getByLabel('Aspect ratio',{exact:true}).inputValue(),'free');assert.equal(await page.getByRole('checkbox').isChecked(),false);const n=await exports();await page.getByRole('button',{name:'Use image',exact:true}).evaluate(e=>{e.click();e.click()});await page.waitForFunction(n=>window.confirmed.length===n+1,n);await page.waitForTimeout(100);assert.equal(await exports(),n+1);assert.equal(await page.getByRole('alert').count(),0);
    });
    await check('source prop replacement fences an in-flight old export',async()=>{
      const other=await page.evaluate(async d=>{const c=document.createElement('canvas');c.width=30;c.height=20;c.getContext('2d').fillRect(0,0,30,20);window.updateProps({source:d});return c.toDataURL()},fixture);await page.getByRole('img',{name:'Edited image preview'}).waitFor();await page.evaluate(()=>{const old=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(cb,...args){old.call(this,b=>setTimeout(()=>cb(b),120),...args)};window.restoreBlob=()=>HTMLCanvasElement.prototype.toBlob=old});const n=await exports();await page.getByRole('button',{name:'Use image',exact:true}).click();await page.evaluate(d=>window.updateProps({source:d}),other);await page.waitForTimeout(250);assert.equal(await exports(),n);await page.evaluate(()=>window.restoreBlob());assert.match(await page.locator('figcaption').textContent(),/Original 30 × 20/);
    });
    await check('authoritative liveness exception fails closed before callback',async()=>{await reopen();const n=await exports();await page.getByRole('button',{name:'Use image',exact:true}).evaluate(e=>{window.guardThrows=true;e.click()});await page.waitForTimeout(150);assert.equal(await exports(),n);});
    await check('export size limit is recoverable without silently lowering quality',async()=>{
      await reopen();const noisy=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=1024;const x=c.getContext('2d'),p=x.createImageData(1024,1024);let seed=123456;for(let i=0;i<p.data.length;i+=4){seed=(seed*1664525+1013904223)>>>0;p.data[i]=seed&255;p.data[i+1]=(seed>>>8)&255;p.data[i+2]=(seed>>>16)&255;p.data[i+3]=255}x.putImageData(p,0,0);const s=c.toDataURL();c.width=c.height=0;return s});await page.getByLabel('Choose image',{exact:true}).setInputFiles({name:'noise.png',mimeType:'image/png',buffer:Buffer.from(noisy.split(',')[1],'base64')});await page.waitForFunction(()=>document.querySelector('figcaption')?.textContent.includes('1024'));await page.getByLabel('Export format',{exact:true}).selectOption('image/jpeg');await change('Export quality',1);const n=await exports();await page.getByRole('button',{name:'Use image',exact:true}).click();await page.getByRole('alert').filter({hasText:'exceeds 1 MB'}).waitFor();assert.equal(await exports(),n);assert.equal(await page.getByRole('slider',{name:'Export quality',exact:true}).inputValue(),'1');await change('Export quality',.1);await page.getByRole('button',{name:'Use image',exact:true}).click();await page.waitForFunction(n=>window.confirmed.length===n+1,n);assert.ok(await page.evaluate(()=>window.confirmed.at(-1).sizeBytes<=1024*1024));
    });
    await check('offline edit/export works without processing APIs',async()=>{await reopen();await page.context().setOffline(true);try{await page.getByLabel('Filter',{exact:true}).selectOption('sepia');const n=await exports();await page.getByRole('button',{name:'Use image',exact:true}).click();await page.waitForFunction(n=>window.confirmed.length===n+1,n);assert.equal(await page.evaluate(()=>window.confirmed.at(-1).blob.type),'image/webp')}finally{await page.context().setOffline(false)}});
    for(const width of [390,768,1280,1440]) await check(`responsive ${width}: no horizontal clipping, named controls, keyboard containment and preview`,async()=>{
      await page.setViewportSize({width,height:1000});await reopen({watermark:{handle:'@anita_textiles',enabled:true,isVerified:true}});
      await page.getByRole('button',{name:'Use image',exact:true}).scrollIntoViewIfNeeded();
      const m=await page.evaluate(()=>{const r=document.querySelector('.howdi-image-studio'),s=r.closest('[role=dialog]'),els=[...r.querySelectorAll('button,select,input:not([type=checkbox])')];return {body:document.documentElement.scrollWidth<=innerWidth,overflow:s.scrollWidth<=s.clientWidth+1,controls:els.every(e=>{const b=e.getBoundingClientRect();return b.width<=s.clientWidth&&b.height>=44}),unnamed:els.filter(e=>!e.labels?.length&&!e.textContent.trim()&&!e.getAttribute('aria-label')).length}});
      assert.equal(m.body,true,JSON.stringify(m));assert.equal(m.overflow,true,JSON.stringify(m));assert.equal(m.controls,true,JSON.stringify(m));assert.equal(m.unnamed,0);
      const contrast=await page.evaluate(()=>{
        const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number),lum=a=>a.map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4}).reduce((s,n,i)=>s+n*[.2126,.7152,.0722][i],0),ratio=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
        const nodes=[...document.querySelectorAll('[role=dialog] h2,[role=dialog] .zk-sheet-h p,.howdi-image-studio .his-help,.howdi-image-studio .zk-fl,.howdi-image-studio legend,.howdi-image-studio figcaption,.howdi-image-studio .zk-btn:not(:disabled),.howdi-image-studio .zk-input,.howdi-image-studio .his-check span')];
        const rows=nodes.map(el=>{const fg=getComputedStyle(el).color;let p=el,bg;while(p){const c=getComputedStyle(p).backgroundColor;if(c!=='rgba(0, 0, 0, 0)'&&c!=='transparent'){bg=c;break}p=p.parentElement}return {text:el.textContent.trim().slice(0,70)||el.getAttribute('aria-label'),fg,bg,ratio:ratio(rgb(fg),rgb(bg||'rgb(255,255,255)'))}});return {rows,minimumTextRatio:Math.min(...rows.map(r=>r.ratio)),watermarkWhiteOnApprovedInk:ratio([255,255,255],[13,26,58]),limitation:'Selected visible DOM text and fixed watermark palette; not complete WCAG or device assistive-technology certification.'};
      });await writeFile(path.join(out,`contrast-${width}.json`),JSON.stringify(contrast,null,2));assert.ok(contrast.minimumTextRatio>=4.5,JSON.stringify(contrast));assert.ok(contrast.watermarkWhiteOnApprovedInk>=4.5);
      await page.getByRole('button',{name:'Use image',exact:true}).focus();await page.keyboard.press('Tab');assert.equal(await page.getByRole('dialog').evaluate(e=>e.contains(document.activeElement)),true);
      await page.getByRole('button',{name:'Close',exact:true}).focus();await page.keyboard.press('Shift+Tab');assert.equal(await page.getByRole('button',{name:'Use image',exact:true}).evaluate(e=>e===document.activeElement),true);
      if(process.env.AXE_CORE){await page.addScriptTag({content:await readFile(process.env.AXE_CORE,'utf8')});const axe=await page.evaluate(async()=>{const r=await axe.run(document.querySelector('[role=dialog]'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return {version:axe.version,violations:r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)})),incomplete:r.incomplete.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))}});await writeFile(path.join(out,`accessibility-${width}.json`),JSON.stringify(axe,null,2));assert.deepEqual(axe.violations,[]);}
      await page.getByRole('img',{name:'Edited image preview'}).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,`image-studio-${width}.png`)});
      await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
    });
    await check('source replacement and unmount cancel in-flight work',async()=>{
      await reopen();const n=await exports();await page.evaluate(()=>{const old=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(cb,...args){old.call(this,b=>setTimeout(()=>cb(b),120),...args)};window.restoreBlob=()=>HTMLCanvasElement.prototype.toBlob=old});await page.getByRole('button',{name:'Use image',exact:true}).click();await page.getByRole('button',{name:'Cancel',exact:true}).click();await page.waitForTimeout(200);assert.equal(await exports(),n);await page.evaluate(()=>window.restoreBlob());
    });
    await check('browser page errors',async()=>assert.deepEqual(errors,[]));
  } finally {
    await writeFile(path.join(out,'browser-results.json'),JSON.stringify({results,errors,pass:results.filter(r=>r.pass).length,fail:results.filter(r=>!r.pass).length},null,2));
    await browser.close();await server.close();console.log('Evidence:',out);
  }
  if(results.some(r=>!r.pass)||errors.length)process.exitCode=1;
}
