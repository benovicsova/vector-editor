const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const app = fs.readFileSync(__dirname + '/../src/App.jsx','utf8');
const start = app.indexOf('  function clearPendingPatch()');
const end = app.indexOf('  function updateHistoryControls()',start);
assert(start > 0 && end > start);
const funcs = app.slice(start,end);
const history = fs.readFileSync(__dirname + '/../src/utils/collaborationHistory.js','utf8');
const buildCanvasPatch = vm.runInNewContext(history.replace(/export /g,'')+'\nbuildCanvasPatch;');
let now=0, nextTimerId=1;
const timers = new Map(), packets=[];
const socket = { connected:true, emit(event,payload,ack){packets.push({event,payload,time:now});ack?.({success:true,rejectedIds:[]});} };
const context = {
  Map, Set, buildCanvasPatch,
  pendingPatchRef:{current:{upserts:new Map(),removedIds:new Set(),order:null}},
  patchTimerRef:{current:null},
  socketRef:{current:socket},roomIdRef:{current:'1234'},roomReadyRef:{current:true},
  setTimeout(cb,delay){const id=nextTimerId++;timers.set(id,{cb,due:now+delay});return id;},
  clearTimeout(id){timers.delete(id);}
};
vm.runInNewContext(funcs+'\nthis.api={syncShapes,flushPendingPatch,clearPendingPatch};',context);
const a={id:'1',type:'rect',x:0},b={id:'2',type:'rect',x:10};
let previous=[a,b];
for(let i=1;i<=90;i++){
  now=i*1000/90;
  for (const [id,t] of [...timers]) if(t.due<=now){timers.delete(id);t.cb();}
  const next=[{...a,x:i},b];
  context.api.syncShapes(next,previous);
  previous=next;
}
context.api.flushPendingPatch(); // gesture finished: immediately send final state
assert(packets.length>=20 && packets.length<=31,`unexpected emissions: ${packets.length}`);
assert.equal(packets.at(-1).payload.patch.upserts[0].x,90);
assert.equal(packets.at(-1).payload.patch.upserts.length,1);
assert(!('shapes' in packets.at(-1).payload));
assert.equal(timers.size,0);
console.log(`PASS: 90 pointer updates -> ${packets.length} emitted batches, last position x=90, no full snapshot`);
