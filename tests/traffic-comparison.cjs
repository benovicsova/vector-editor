// Synthetic, payload-only comparison; does not represent Render's billed bytes.
const assert = require('node:assert/strict');
const encoder = new TextEncoder();
const size = x => encoder.encode(JSON.stringify(x)).byteLength;
const others = 7;
const durationSeconds = 10;
const pointerRate = 90;
const emitRateAfterThrottle = 30;
const shapeCount = 120;
const shapes = Array.from({length:shapeCount}, (_,i) => ({
 id:`object-${i}`, type:'pen', points:Array.from({length:16}, (_,j)=>({x:j*4+i,y:j*3+i})),
 stroke:'#8822ff',strokeWidth:4,fill:'none',rotation:0,visible:true
}));
let legacy=0, optimized=0;
for(let tick=0;tick<durationSeconds*pointerRate;tick++) {
 const edited={...shapes[0],points:shapes[0].points.map((p,j)=>j===0?{x:tick,y:tick}:p)};
 shapes[0]=edited;
 legacy += size({shapes})* (others+1); // old server io.to(room) to everyone
 if (tick % (pointerRate/emitRateAfterThrottle) === 0 || tick === durationSeconds*pointerRate-1)
   optimized += size({patch:{upserts:[edited],removedIds:[],order:null}})*others;
}
console.log(JSON.stringify({
 scenario:'SYNTHETIC 10s, 90 pointer updates/s, 120 shapes, 8 clients',
 baselineFullSnapshotsOutboundMB:+(legacy/1e6).toFixed(2),
 optimizedPatchOutboundMB:+(optimized/1e6).toFixed(2),
 reductionPercent:+(100*(1-optimized/legacy)).toFixed(2),
 note:'JSON payload estimates, not actual wire bytes or measured Render usage'
},null,2));
assert(optimized<legacy);
