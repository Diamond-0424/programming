// 螺旋搜尋與等斜旋轉鎖定：數學性質與行為；畫面效果仍需瀏覽器目視。
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const c=vm.createContext({Math});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../sketch.js'),'utf8')+
  ';globalThis.api={Ecosystem,foodItems,LIFE,SEARCH,isoclinic,lockedMesh,generateTraitMesh,generateCoreMesh,generate4DBody,rotate4D,CREATURE_LOOK,setLock:v=>{lockAmount=v;}};',c);
const {Ecosystem,foodItems,LIFE,SEARCH,isoclinic,lockedMesh,generateTraitMesh,generateCoreMesh,generate4DBody,rotate4D,CREATURE_LOOK,setLock}=c.api;
const seeded=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const norm=q=>Math.hypot(...q),near=(a,b,eps=1e-9)=>Math.abs(a-b)<eps;

// ── 等斜旋轉 ──
// 1. 保長度；2. 每個點沿 Hopf 纖維（大圓）移動：isoclinic(q,φ)=cosφ·q+sinφ·Jq，J q=(-x2,x1,-x4,x3)。
for(const q of [[1,1,0,0],[0,1,1,0],[.3,-.7,.2,.9],[1,0,1,0]]){
  for(const phi of [.2,1.1,-2.4]){
    const r=isoclinic(q,phi),Jq=[-q[1],q[0],-q[3],q[2]];
    assert(near(norm(r),norm(q)),'norm preserved');
    r.forEach((v,k)=>assert(near(v,Math.cos(phi)*q[k]+Math.sin(phi)*Jq[k]),'moves along its Hopf fibre'));
  }
}
// 3. Clifford 環面 |z1|=|z2| 對此旋轉不變。
for(let i=0;i<20;i++){
  const u=i*.7,v=i*1.3+.4,a=1,q=[a*Math.cos(u),a*Math.sin(u),a*Math.cos(v),a*Math.sin(v)],r=isoclinic(q,.9+i*.1);
  assert(near(Math.hypot(r[0],r[1]),Math.hypot(q[0],q[1])),'z1 modulus fixed');
  assert(near(Math.hypot(r[2],r[3]),Math.hypot(q[2],q[3])),'z2 modulus fixed');
}
// 4. 骨架重投影：phi=0 原樣，phi≠0 邊長在 4D 不變。
const vs=generate4DBody().vertices.map(v=>v.map(x=>x*100));
const mesh={points:vs.map(p=>p.slice(0,3)),source4D:vs,edges:[[0,1]]};
assert.equal(lockedMesh(mesh,0),mesh);
const locked=lockedMesh(mesh,.8);
assert(near(norm(locked.source4D[5]),norm(vs[5]),1e-7));
assert.equal(locked.points.length,24);assert(locked.points.every(p=>p.every(Number.isFinite)));
// 5. 流線點只在鎖定時出現，且筆數固定。
const T=CREATURE_LOOK;
setLock(0);const plain=generateTraitMesh(1,.5);
setLock(1);const streaked=generateTraitMesh(1,.5);
assert.equal(streaked.points.length-plain.points.length,24*T.streakCount);
assert(streaked.points.every(p=>p.every(Number.isFinite)));
assert(generateCoreMesh(1,.3,.7).points.every(p=>p.every(Number.isFinite)));
console.log('PASS: isoclinic rotation (norm, Hopf fibres, Clifford torus invariant, streak count).');

// ── 螺旋搜尋 ──
for(const seed of [1,42,999]){
  const e=new Ecosystem(foodItems,seeded(seed));
  // 把獵物都放遠，強迫搜尋。
  e.prey.forEach((p,i)=>{p.position=[(i%2?1:-1)*LIFE.bounds[0]*.9,(i%3-1)*LIFE.bounds[1]*.8,(i%5-2)*LIFE.bounds[2]*.4];p.energy=1;});
  e.hunter.hunger=.9;e.hunter.energy=1;e.hunter.position=[0,0,0];e.hunter.cooldown=0;
  let searched=0,hunted=0,maxFromCentre=0,resets=0,lastCentre=null,monotonic=true,previous=0;
  for(let i=0;i<60*60;i++){
    e.update(1/60,true,0);
    const h=e.hunter;
    if(h.searching){
      searched++;
      assert.equal(h.mode,'wander');assert.equal(h.target,null);assert(h.search,'spiral state exists while searching');
      const d=Math.hypot(...h.position.map((v,k)=>v-h.search.center[k]));
      maxFromCentre=Math.max(maxFromCentre,d);
      if(lastCentre!==h.search.center){if(lastCentre)resets++;lastCentre=h.search.center;previous=0;}
      if(h.search.r<previous-1e-9)monotonic=false;previous=h.search.r;
      assert(h.search.r<=SEARCH.maxRadius*Math.exp(SEARCH.b*0.2)+1,'radius bounded by maxRadius (+one step)');
    }else if(h.mode==='hunt')hunted++;
    h.position.forEach((v,k)=>assert(Number.isFinite(v)&&Math.abs(v)<=LIFE.bounds[k]+1e-6));
  }
  assert(searched>300,`far prey leads to spiral search (seed ${seed}, ${searched} steps)`);
  assert(monotonic,'spiral radius never shrinks within one spiral');
  assert(maxFromCentre>SEARCH.a*3,'search expands outward from its centre');
  console.log(`PASS: seed ${seed}, searched ${searched} steps, hunted ${hunted}, reached ${maxFromCentre.toFixed(0)} from centre, ${resets} new spirals.`);
}
// 近處有獵物 → 直接追，不搜尋。
{
  const e=new Ecosystem([foodItems[0]],seeded(5));
  e.prey[0].position=[SEARCH.sense*.5,0,0];e.hunter.hunger=.9;e.hunter.cooldown=0;e.hunter.commit=0;
  e.step(1/120,true,0);
  assert.equal(e.hunter.mode,'hunt');assert.equal(e.hunter.searching,false);
  e.prey[0].position=[SEARCH.lose*1.5,0,0];
  e.hunter.commit=0;e.step(1/120,true,0);
  assert.equal(e.hunter.mode,'wander');assert.equal(e.hunter.searching,true,'prey beyond lose range is abandoned');
}
console.log('PASS: near prey is hunted, far prey is searched for.');

// ── 成長 ──
{
  const sandbox=vm.createContext({Math});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../sketch.js'),'utf8')+';globalThis.api={Ecosystem,foodItems,GROW,hunterPose};',sandbox);
  const {Ecosystem:E,foodItems:F,GROW,hunterPose}=sandbox.api;
  const e=new E(F,seeded(42)),h=e.hunter;
  assert.equal(h.bodyScale,1);assert.equal(h.growth,0);
  let peak=1,lastScale=1,jump=0;
  for(let i=0;i<18000;i++){
    e.update(1/60,true,i/600);
    peak=Math.max(peak,h.bodyScale);jump=Math.max(jump,Math.abs(h.bodyScale-lastScale));lastScale=h.bodyScale;
    assert(h.growth>=0&&h.growth<=1);assert(h.bodyScale>=1&&h.bodyScale<=1+GROW.max+1e-9);
    assert(Math.abs(h.radius-32*h.bodyScale)<1e-9,'collision radius follows body');
  }
  assert(e.captures>0);assert(peak>1.15,`eating makes it grow (peak ${peak.toFixed(2)})`);
  assert(jump<.01,'growth is gradual, no jump');
  assert(hunterPose(h).scale>=h.bodyScale*.8,'pose scale includes growth');
  // 不吃會慢慢縮回去
  const before=h.bodyScale;h.growth=.8;h.bodyScale=1+GROW.max*.8;
  e.hunter.cooldown=1e9;h.hunger=0;
  for(let i=0;i<60*400;i++)e.step(1/60,true,0);
  assert(h.bodyScale<1+GROW.max*.8,'shrinks when not eating');
  console.log(`PASS: growth peaks at ×${peak.toFixed(2)} after ${e.captures} meals, gradual, radius follows, slowly shrinks.`);
}
