// 配音邏輯測試：用假的 AudioContext 檢查「事件有沒有觸發、規則有沒有守住」。
// 這裡驗證不了好不好聽，那要作者戴耳機在瀏覽器裡聽。
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const c={Math,console,seededRandom:(seed=42)=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}};vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../sketch.js'),'utf8'),c);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../audio.js'),'utf8'),c);

vm.runInContext(`
  // ── 假的 Web Audio：只記錄呼叫，不出聲 ──
  function fakeContext(){
    const log={started:0,suspend:0,resume:0};
    const param=v=>({value:v,targets:[],setValueAtTime(x){this.value=x;},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},
      setTargetAtTime(x){this.value=x;this.targets.push(x);}});
    const node=extra=>({connect(){},...extra});
    const ctx={log,currentTime:0,sampleRate:8000,state:'running',destination:node(),
      resume(){log.resume++;this.state='running';},suspend(){log.suspend++;this.state='suspended';},
      createGain:()=>node({gain:param(1)}),
      createStereoPanner:()=>node({pan:param(0)}),
      createBiquadFilter:()=>node({type:'',frequency:param(350),Q:param(1)}),
      createConvolver:()=>node({buffer:null}),
      createDynamicsCompressor:()=>node({threshold:param(0),knee:param(0),ratio:param(0),attack:param(0),release:param(0)}),
      createOscillator:()=>node({type:'sine',frequency:param(440),start(){log.started++;},stop(){}}),
      createBufferSource:()=>node({buffer:null,loop:false,start(){log.started++;},stop(){}}),
      createBuffer:(ch,len)=>({getChannelData:()=>new Float32Array(len)})};
    return ctx;
  }
  globalThis.run=(seconds,withAudio)=>{
    resetSimulation();viewMode='projection';paused=false;
    let ctx=null,counts={};
    if(withAudio){
      ctx=fakeContext();globalThis.observatoryAudio=new ObservatoryAudio(()=>ctx);observatoryAudio.enable();
      const play=observatoryAudio.play.bind(observatoryAudio);
      observatoryAudio.play=e=>{counts[e.type]=(counts[e.type]||0)+1;play(e);};
    }else globalThis.observatoryAudio=undefined;
    const dt=1/60;
    for(let i=0;i<seconds*60;i++){if(ctx)ctx.currentTime+=dt;updateSimulation(dt);}
    return {counts,ctx,state:JSON.stringify({prey:ecosystem.prey.map(p=>[p.position,p.mode,p.alive]),
      hunter:[ecosystem.hunter.position,ecosystem.hunter.mode],captures:ecosystem.captures})};
  };
  globalThis.checkRules=()=>{
    const ctx=fakeContext(),a=new ObservatoryAudio(()=>ctx);a.enable();
    // 同時發聲上限：塞滿後，不重要的聲音（小生物、碎片）被丟掉，重要事件仍保留。
    for(let i=0;i<AUDIO.maxVoices;i++)a.claim(5,true);
    const dropped=!a.claim(1,false),kept=a.claim(1,true);
    // 暫停：不產生事件，追捕掃描音與族群活動層歸零，但底噪保留。
    resetSimulation();globalThis.observatoryAudio=a;a.reset();
    updateSimulation(1/60);ecosystem.hunter.mode='hunt';updateSimulation(1/60);
    const huntScan=a.scan.gain.value;
    paused=true;ecosystem.hunter.pulsePhase=.99;updateSimulation(1/60);ecosystem.hunter.pulsePhase=0;ecosystem.hunter.mode='hunt';
    const pausedEvents=a.observe(ecosystem,tankEnvironment,{paused:true,s:0,visible:true,viewMode,time:clockTime});
    const pausedScan=a.scan.gain.value,bed=a.hiss.gain.gain.value;paused=false;
    // 切到其他分頁：暫停音訊、不產生事件。
    a.setHidden(true);const hiddenEvents=a.observe(ecosystem,tankEnvironment,{paused:false,s:0,visible:true,viewMode,time:0});
    const suspended=ctx.log.suspend;a.setHidden(false);
    // 效能量測模式：聲音無法開啟。
    drifterExperiment={benchmark:true};const benchOn=new ObservatoryAudio(fakeContext).enable();drifterExperiment=undefined;
    globalThis.observatoryAudio=undefined;
    return {dropped,kept,huntScan,pausedEvents:pausedEvents.length,pausedScan,bed,hiddenEvents:hiddenEvents.length,suspended,resumed:ctx.log.resume,benchOn};
  };
  globalThis.checkDetect=()=>{
    // 截面位置 w 與模式要帶進 ping，讓音高與音色跟著四維狀態變。
    const base={paused:false,visible:true,viewMode:'slice',s:40,time:0,captures:0,prey:[],meals:[],tankEnabled:true,tankPulse:null,
      hunter:{mode:'hunt',cage:'idle',pulse:.98,somersault:false,position:[0,0,0]}};
    const next={...base,hunter:{...base.hunter,pulse:.01}};
    const ping=detectAudioEvents(base,next);
    const reset=detectAudioEvents({...base,captures:3},next);
    return {ping:ping.map(e=>[e.type,e.mode,e.viewMode,e.s]),reset:reset.length};
  };
`,c);

const detect=c.checkDetect();
assert.equal(JSON.stringify(detect.ping),JSON.stringify([['ping','hunt','slice',40]]));
assert.equal(detect.reset,0,'reset (captures went backwards) must stay silent');

const rules=c.checkRules();
assert.ok(rules.dropped,'minor sound not dropped when voices full');
assert.ok(rules.kept,'important event dropped');
assert.ok(rules.huntScan>0,'hunt scan not audible while hunting');
assert.equal(rules.pausedEvents,0,'events while paused');
assert.equal(rules.pausedScan,0,'hunt scan kept playing while paused');
assert.ok(rules.bed>0,'instrument bed should stay on while paused');
assert.equal(rules.hiddenEvents,0,'events while tab hidden');
assert.ok(rules.suspended>0&&rules.resumed>0,'hidden tab did not suspend/resume');
assert.equal(rules.benchOn,false,'audio enabled during benchmark');

// 三分鐘固定種子：每種事件都要出現；有聲音和沒聲音時生態必須完全一樣。
const silent=c.run(180,false),loud=c.run(180,true);
assert.equal(loud.state,silent.state,'audio changed the ecosystem');
for(const type of ['ping','cageOpen','cageLock','shatter','absorb','alert','signalLost','anomaly','glitch'])
  assert.ok(loud.counts[type]>0,'never triggered: '+type);
console.log('PASS events in 180 s:',JSON.stringify(loud.counts));
console.log('PASS: voice cap priority, pause keeps bed only, hidden tab suspends, benchmark blocks audio, reset silent, ecology unchanged.');
