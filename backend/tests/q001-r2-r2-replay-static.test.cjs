const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const server=fs.readFileSync(path.join(root,'backend/server.js'),'utf8');
const app=fs.readFileSync(path.join(root,'apps/customer/src/App.jsx'),'utf8');

function section(source,start,end){const i=source.indexOf(start);assert.notEqual(i,-1,`missing ${start}`);const j=source.indexOf(end,i+start.length);assert.notEqual(j,-1,`missing ${end}`);return source.slice(i,j);}

test('Space recorder entry point cannot construct or upload a recording',()=>{
  const code=section(app,'const connectSpaceStartRecording=async(room)=>{','const connectSpaceStopRecording=async(room)=>{');
  assert.doesNotMatch(code,/new\s+MediaRecorder|\.start\s*\(/);
  assert.doesNotMatch(code,/connectApi\(|FileReader|new\s+Blob/);
  const stop=section(app,'const connectSpaceStopRecording=async(room)=>{','const openConnectSpaceReplay=async(room)=>{');
  assert.doesNotMatch(stop,/connectApi\(|FileReader|new\s+Blob/);
  assert.match(stop,/connectSpaceRecordChunksRef\.current=\[\]/);
});

test('Space replay UI does not fetch or render stored audio',()=>{
  const open=section(app,'const openConnectSpaceReplay=async(room)=>{','const queueConnectIce=');
  assert.doesNotMatch(open,/connectApi\(/);
  assert.match(open,/setConnectSpaceReplayOpen\(false\)/);
  assert.match(app,/scheduledFor,replayEnabled:false/);
  assert.doesNotMatch(app,/Enable Live replay/);
  assert.match(app,/Live replay is unavailable until participant-consent safeguards are approved/);
  assert.match(app,/teachingBody:connectLiveTeachingBody,replayEnabled:false,bitrateMode/);
});

test('Space and Live replay HTTP reads and writes use the disabled response',()=>{
  for(const route of [
    'if(req.method==="POST"&&/^\\/api\\/connect\\/spaces\\/\\d+\\/replay',
    'if(req.method==="GET"&&/^\\/api\\/connect\\/spaces\\/\\d+\\/replay'
  ]){
    const i=server.indexOf(route);assert.notEqual(i,-1,`missing route ${route}`);
    assert.match(server.slice(i,i+300),/return sendJSON\(res,403,CONNECT_REPLAY_DISABLED\)/);
  }
  const liveList=section(server,'if(req.method==="GET"&&pathname==="/api/connect/live-replays")','if(req.method==="GET"&&/^\\/api\\/connect\\/live\\/');
  assert.match(liveList,/return sendJSON\(res,403,CONNECT_REPLAY_DISABLED\)/);
  assert.match(server,/const liveReplay=null;/);
  assert.match(server,/room\.replay_enabled=false;room\.live_replay_enabled=false/);
});
