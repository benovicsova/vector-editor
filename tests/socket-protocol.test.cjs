const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync(__dirname + '/../server/index.js','utf8')
  .replace(/^import .*;\s*$/gm,'');
const clients = new Map();
let connHandler;
const io = {
  on(name, cb) { if (name==='connection') connHandler = cb; },
  to(roomId) { return { emit(event, payload) { for (const socket of clients.values()) if(socket.rooms.has(roomId)) socket.out.push({event,payload}); } }; }
};
const sandbox = {
  express: () => ({ use(){},get(){} }),
  createServer: () => ({listen(){}}),
  Server: class { constructor(){ return io; } },
  cors: () => {}, process, console,
  attachSocketDiagnostics:()=>()=>{}
};
vm.runInNewContext(src,sandbox,{filename:'server/index.js'});
function client(id) {
  const handlers=new Map();
  const sock={id, rooms:new Set(), out:[],
    on(event,callback){handlers.set(event,callback)},
    join(room){this.rooms.add(room)},
    to(room) {return {emit:(event,payload)=>{for(const other of clients.values()) if(other.id!==id && other.rooms.has(room)) other.out.push({event,payload})}};},
    fire(event,payload){let response; handlers.get(event)(payload, (r)=>{response=r});return response; }
  };
  clients.set(id,sock); connHandler(sock);return sock;
}
const a=client('a');
let created=a.fire('create-room',{shapes:[],userName:'Lucka'});
assert.equal(created.success,true);const roomId=created.roomId;
const b=client('b');b.fire('join-room',{roomId,userName:'Adam'});
const other=client('c');const room2=other.fire('create-room',{shapes:[],userName:'Eva'}).roomId;
// First user draws: changes go only to other users in SAME room.
a.out=[];b.out=[];other.out=[];
a.fire('canvas-update',{roomId,patch:{upserts:[{id:'r',type:'rect',x:1}],removedIds:[],order:null}});
assert.equal(a.out.filter(x=>x.event==='canvas-update').length,0);
assert.equal(b.out.filter(x=>x.event==='canvas-update').length,1);
assert.equal(other.out.filter(x=>x.event==='canvas-update').length,0);
assert.equal(b.out.find(x=>x.event==='canvas-update').payload.patch.upserts[0].id,'r');
assert.ok(!('shapes' in b.out.find(x=>x.event==='canvas-update').payload));
// Identical packets must be deduplicated server side.
b.out=[];
a.fire('canvas-update',{roomId,patch:{upserts:[{id:'r',type:'rect',x:1}],removedIds:[],order:null}});
assert.equal(b.out.filter(x=>x.event==='canvas-update').length,0);
// Simultaneous editing of different shapes must preserve both.
a.fire('canvas-update',{roomId,patch:{upserts:[{id:'r',type:'rect',x:2}],removedIds:[],order:null}});
b.fire('canvas-update',{roomId,patch:{upserts:[{id:'circle',type:'ellipse',x:5}],removedIds:[],order:null}});
let snap=a.fire('get-room-state',{roomId});assert.equal(snap.shapes.length,2);
assert.equal(snap.shapes.find(x=>x.id==='r').x,2);
// Locked shape cannot be modified by another client.
a.fire('shape-lock',{roomId,shapeId:'r',userName:'Lucka'});
const denied=b.fire('canvas-update',{roomId,patch:{upserts:[{id:'r',type:'rect',x:400}],removedIds:[],order:null}});
assert.equal(denied.rejectedIds[0],'r');
assert.equal(a.fire('get-room-state',{roomId}).shapes.find(x=>x.id==='r').x,2);
// After release, another user can edit; undo-style patch touches own shape only.
a.fire('shape-unlock',{roomId,shapeId:'r'});
b.fire('canvas-update',{roomId,patch:{upserts:[{id:'r',type:'rect',x:3}],removedIds:[],order:null}});
a.fire('canvas-update',{roomId,patch:{upserts:[],removedIds:['circle'],order:null}});
snap=a.fire('get-room-state',{roomId});assert.equal(snap.shapes.length,1);
assert.equal(snap.shapes[0].x,3);
// Multiple tabs are different socket identities and members.
const tab=client('a-tab');tab.fire('join-room',{roomId,userName:'Lucka'});
assert.equal(tab.fire('get-room-state',{roomId}).shapes.length,1);
// Disconnect and reconnect (new socket id) via rejoin.
a.fire('disconnect');clients.delete('a');
const reconnected=client('a-new');const resp=reconnected.fire('join-room',{roomId,userName:'Lucka'});
assert.equal(resp.success,true); assert.equal(resp.shapes.length,1);
console.log('PASS: single user, two users, other room isolation, dedup, locks, own-object undo patch, multi-tab, reconnect');
