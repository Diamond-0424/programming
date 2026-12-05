// 觀測站配音：生物本身不發聲，聽到的都是「儀器偵測到牠的動作」後發出的訊號。
// 原生 Web Audio API 即時合成，沒有音檔、沒有外部套件。音量比例在 sketch.js 的 AUDIO。
//
// 運作分兩步，彼此獨立、可以分開測試：
//   1. detect(snapshot)：比較這一幀和上一幀的生態狀態，找出「發生了什麼事」（純計算，不碰聲音）。
//   2. play(event)：把每件事翻譯成一段合成聲音。
// sketch.js 的 updateSimulation 每幀呼叫 observe()，它負責把兩步串起來。
(() => {
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

// ── 第一步：從狀態變化找出事件 ──
function snapshot(eco,tank,frame){
  const h=eco.hunter;
  return {
    paused:frame.paused,visible:frame.visible,viewMode:frame.viewMode,s:frame.s,time:frame.time,
    hunter:{mode:h.mode,cage:h.cage.phase,pulse:h.pulsePhase,somersault:h.somersaultTimer>0,position:h.position.slice()},
    captures:eco.captures,
    prey:eco.prey.map(p=>({mode:p.mode,alive:p.alive,position:p.position.slice()})),
    meals:eco.effects.filter(e=>e.type==='consume'&&e.fragments).map(e=>({
      effect:e,total:e.fragments.length,absorbed:e.fragments.filter(f=>f.absorbed).length})),
    tankEnabled:typeof TANK!=='undefined'?TANK.enabled:true,
    tankPulse:tank?.pulses?.[tank.pulses.length-1]||null
  };
}
function detect(prev,cur){
  const events=[];
  // 第一幀、暫停、或重設（捕獲數倒退）時只記住狀態，不發聲。
  if(!prev||cur.paused||cur.captures<prev.captures)return events;
  const h=cur.hunter,ph=prev.hunter,at=h.position;
  // 脈衝推進週期繞回 0：一次聲納 ping。
  if(ph.pulse-h.pulse>.5)events.push({type:'ping',mode:h.mode,s:cur.s,viewMode:cur.viewMode,visible:cur.visible,position:at});
  if(h.cage!==ph.cage){
    if(h.cage==='opening')events.push({type:'cageOpen',position:at});
    if(h.cage==='closing')events.push({type:'cageLock',position:at});
  }
  if(h.somersault&&!ph.somersault)events.push({type:'anomaly',position:at});
  if(cur.captures>prev.captures)events.push({type:'shatter',position:at});
  cur.prey.forEach((p,i)=>{
    const before=prev.prey[i];if(!before)return;
    if(p.mode==='flee'&&before.mode!=='flee')events.push({type:'alert',position:p.position});
    if(before.alive&&!p.alive)events.push({type:'signalLost',position:before.position});
  });
  // 碎片被吸收：同一餐的「已吸收比例」就是 progress，越接近 1 越高、越密。
  for(const meal of cur.meals){
    const old=prev.meals.find(m=>m.effect===meal.effect),gained=meal.absorbed-(old?old.absorbed:0);
    for(let k=0;k<gained;k++)events.push({type:'absorb',progress:(meal.absorbed-gained+k+1)/meal.total,position:at});
  }
  if(cur.tankEnabled&&cur.tankPulse&&cur.tankPulse!==prev.tankPulse)events.push({type:'glitch',position:cur.tankPulse.position});
  return events;
}

// ── 第二步：合成聲音 ──
class ObservatoryAudio{
  constructor(createContext=()=>new (globalThis.AudioContext||globalThis.webkitAudioContext)()){
    this.createContext=createContext;this.ctx=null;this.enabled=false;this.volume=1;
    this.prev=null;this.voices=[];this.lastPlayed={};this.hidden=false;
  }
  // 必須在使用者點擊時呼叫（瀏覽器自動播放規則）。
  enable(){
    if(globalThis.drifterExperiment?.benchmark)return false;
    if(!this.ctx)this.build();
    this.enabled=true;this.prev=null;
    if(this.ctx.state==='suspended'&&!this.hidden)this.ctx.resume();
    this.applyVolume();return true;
  }
  disable(){
    this.enabled=false;
    if(this.ctx){this.master.gain.setTargetAtTime(0,this.ctx.currentTime,.05);this.ctx.suspend?.();}
  }
  setVolume(v){this.volume=clamp(v,0,1);this.applyVolume();}
  applyVolume(){if(this.ctx&&this.enabled)this.master.gain.setTargetAtTime(AUDIO.master*this.volume,this.ctx.currentTime,.05);}
  setHidden(hidden){
    this.hidden=hidden;if(!this.ctx||!this.enabled)return;
    if(hidden)this.ctx.suspend?.();else{this.prev=null;this.ctx.resume?.();}
  }
  reset(){this.prev=null;}

  build(){
    const c=this.ctx=this.createContext(),now=c.currentTime;
    // 總音量 → 壓縮器（當限幅器用，防止很多聲音疊在一起爆音）→ 喇叭
    const limiter=c.createDynamicsCompressor();
    limiter.threshold.value=-8;limiter.knee.value=4;limiter.ratio.value=20;limiter.attack.value=.003;limiter.release.value=.25;
    this.master=c.createGain();this.master.gain.value=0;
    // 水下質感：總輸出先過一個低通（像隔著水和玻璃聽，削掉刺耳的高頻）
    const tint=c.createBiquadFilter();tint.type='lowpass';tint.frequency.value=AUDIO.tint;tint.Q.value=.5;
    this.master.connect(tint);tint.connect(limiter);limiter.connect(c.destination);
    // 空間感：長殘響，像聲音在大水槽裡擴散。電子遊戲音效通常是「乾」的，這是最大的差別。
    const reverb=c.createConvolver(),wet=c.createGain();
    reverb.buffer=this.impulse(AUDIO.reverbSeconds);wet.gain.value=AUDIO.reverb;
    reverb.connect(wet);wet.connect(this.master);
    // 五個音軌，各自的音量是總音量的一個比例；底噪以外的音軌都送一份進殘響
    this.bus={};
    for(const [name,level] of Object.entries(AUDIO.levels)){
      const g=c.createGain();g.gain.value=level;g.connect(this.master);if(name!=='bed')g.connect(reverb);this.bus[name]=g;
    }
    // 共用的白噪音素材（2 秒，循環使用）
    const length=c.sampleRate*2;this.noise=c.createBuffer(1,length,c.sampleRate);
    const data=this.noise.getChannelData(0);let seed=7;
    for(let i=0;i<length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1;}
    // 儀器底噪：兩個差一點點的低頻正弦（緩慢起伏的嗡聲）＋ 低通白噪音（機房風聲）
    for(const f of [55,110.4]){
      const o=c.createOscillator(),g=c.createGain();o.frequency.value=f;g.gain.value=f<100?.5:.18;
      o.connect(g);g.connect(this.bus.bed);o.start(now);
    }
    this.hiss=this.loopNoise('lowpass',600,.7,.6,this.bus.bed);
    // 族群活動量：逃跑的小生物越多，這層高頻細碎雜訊越大聲
    this.activity=this.loopNoise('bandpass',2600,5,0,this.bus.prey);
    // 追捕鎖定掃描：雜訊經過一個緩慢來回的帶通濾波器，像呼吸一樣起伏的水流聲（原本是鋸齒波，太像引擎）
    this.scan=c.createGain();this.scan.gain.value=0;this.scan.connect(this.bus.ping);
    const sweep=this.loopNoise('bandpass',650,6,1,this.scan),lfo=c.createOscillator(),depth=c.createGain();
    lfo.frequency.value=.4;depth.gain.value=300;lfo.connect(depth);depth.connect(sweep.filter.frequency);lfo.start(now);
  }
  // 殘響的「房間形狀」：一段越來越小聲、越來越暗的雜訊。左右聲道各自不同，聽起來比較寬。
  impulse(seconds){
    const c=this.ctx,length=Math.floor(c.sampleRate*seconds),buffer=c.createBuffer(2,length,c.sampleRate);
    let seed=11;
    for(let ch=0;ch<2;ch++){
      const data=buffer.getChannelData(ch);let smooth=0;
      for(let i=0;i<length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;smooth+=(seed/2147483648-1-smooth)*.35;
        data[i]=smooth*(1-i/length)**3;
      }
    }
    return buffer;
  }
  loopNoise(type,freq,q,level,bus){
    const c=this.ctx,src=c.createBufferSource(),filter=c.createBiquadFilter(),g=c.createGain();
    src.buffer=this.noise;src.loop=true;filter.type=type;filter.frequency.value=freq;filter.Q.value=q;g.gain.value=level;
    src.connect(filter);filter.connect(g);g.connect(bus);src.start(c.currentTime);
    return {filter,gain:g};
  }

  // 依位置決定左右聲道與遠近：用觀察相機的右方向與前方向。
  spatial(position){
    let right=[1,0,0],forward=[0,0,1];
    if(typeof observationCamera!=='undefined'&&Number.isFinite(observationCamera?.eyeX)){
      const axes=cameraAxes();right=axes.right;
      forward=unit([observationCamera.eyeX-observationCamera.centerX,observationCamera.eyeY-observationCamera.centerY,observationCamera.eyeZ-observationCamera.centerZ]);
    }
    const reach=Math.max(...LIFE.bounds);
    const pan=clamp(dot(position,right)/reach*1.3,-1,1)*.85;
    const near=clamp((dot(position,forward)/reach+1)/2,0,1);
    return {pan,gain:.45+.55*near};
  }
  // 同時發聲數量上限；超過時優先保留重要事件，丟掉小生物和碎片的細碎聲音。
  claim(duration,important){
    const now=this.ctx.currentTime;this.voices=this.voices.filter(end=>end>now);
    if(this.voices.length>=AUDIO.maxVoices&&!important)return false;
    this.voices.push(now+duration);return true;
  }
  throttle(key,gap){
    const now=this.ctx.currentTime;if(now-(this.lastPlayed[key]??-1)<gap)return false;
    this.lastPlayed[key]=now;return true;
  }
  // 一個音：振盪器 → 音量包絡 → (濾波) → 左右聲道 → 音軌
  tone({freq,end=freq,type='sine',start=0,duration,gain,bus,place,attack=.005,lowpass=0}){
    const c=this.ctx,t=c.currentTime+start,o=c.createOscillator(),g=c.createGain(),panner=c.createStereoPanner();
    o.type=type;o.frequency.setValueAtTime(freq,t);
    if(end!==freq)o.frequency.exponentialRampToValueAtTime(end,t+duration);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(gain*place.gain,t+attack);
    g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    panner.pan.value=place.pan;
    let tail=g;o.connect(g);
    if(lowpass){const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=lowpass;g.connect(f);tail=f;}
    tail.connect(panner);panner.connect(bus);o.start(t);o.stop(t+duration+.05);
  }
  burst({start=0,duration,gain,bus,place,type='bandpass',freq,end=freq,q=1,attack=.002}){
    const c=this.ctx,t=c.currentTime+start,src=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain(),panner=c.createStereoPanner();
    src.buffer=this.noise;f.type=type;f.Q.value=q;f.frequency.setValueAtTime(freq,t);
    if(end!==freq)f.frequency.exponentialRampToValueAtTime(end,t+duration);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(gain*place.gain,t+attack);
    g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    panner.pan.value=place.pan;src.connect(f);f.connect(g);g.connect(panner);panner.connect(bus);
    src.start(t,Math.random()*1.5);src.stop(t+duration+.05);return g;
  }

  play(e){
    const place=this.spatial(e.position),b=this.bus,rand=(a,z)=>a+Math.random()*(z-a);
    switch(e.type){
      case 'ping':{
        // 聲納：低一點的正弦，尾巴微微下滑、拖長，加一個很輕的「金屬泛音」，像水下換能器而不是電子嗶聲。
        // w 值（四維截面位置）決定音高：-1..1 對應上下半個八度。
        const w=clamp(e.s/(PARAMS.halfSize*1.48),-1,1),base={hunt:520,rest:300}[e.mode]||400;
        const freq=base*2**(w*.5),soft=e.mode==='rest'?.5:1;
        // 投影模式：純正弦；截面模式：三角波帶低通，聽起來較「切片」；生物離開截面：悶住。
        const slice=e.viewMode==='slice',muffled=!e.visible,dim=muffled?.45:1;
        const shape={freq,end:freq*.97,type:slice?'triangle':'sine',lowpass:muffled?450:slice?1600:0,bus:b.ping,place,attack:.012};
        if(!this.claim(1.6,true))return;
        this.tone({...shape,duration:e.mode==='rest'?1.6:1.1,gain:.6*soft*dim});
        this.tone({...shape,freq:freq*2.76,end:freq*2.7,duration:.3,gain:.05*soft*dim});
        this.tone({...shape,start:.42,duration:.8,gain:.12*soft*dim,lowpass:shape.lowpass||900}); // 遠處反彈回來的回聲
        break;
      }
      case 'cageOpen':
        // 籠子張開：像吸一口氣，雜訊從悶慢慢變亮，底下一個低音（原本是往上衝的掃頻，太像吃到道具）
        if(!this.claim(1,true))return;
        this.burst({duration:.9,attack:.35,gain:.55,bus:b.events,place,type:'lowpass',freq:250,end:1100,q:3});
        this.tone({freq:110,end:150,duration:.9,attack:.35,gain:.22,bus:b.events,place});
        break;
      case 'cageLock':
        // 籠子鎖上：一聲悶悶的「喀—咚」，短促雜訊＋低音撞擊（原本是兩聲方波嗶嗶）
        if(!this.claim(.3,true))return;
        this.burst({duration:.07,gain:.7,bus:b.events,place,freq:1400,q:5});
        this.tone({freq:95,end:55,duration:.25,gain:.5,bus:b.events,place});
        break;
      case 'shatter':
        // 碎裂：高頻碎玻璃雜訊＋低音悶擊＋幾顆不成音階的小鈴聲隨機散開（原本是方波，像遊戲爆炸）
        if(!this.claim(1.2,true))return;
        this.burst({duration:.35,gain:.7,bus:b.events,place,type:'highpass',freq:5000,end:1200});
        this.tone({freq:80,end:45,duration:.3,gain:.45,bus:b.events,place});
        for(let k=0;k<5;k++){const f=rand(1800,4400);
          this.tone({freq:f,end:f*.995,start:rand(.01,.14),duration:rand(.4,.9),gain:.06,bus:b.events,place});}
        break;
      case 'absorb':{
        // 碎片被吸收：小氣泡「啵」，音高隨機，只隨進度稍微變高（原本是一路爬升的嗶聲，像吃金幣）
        if(!this.throttle('absorb',AUDIO.absorbGap)||!this.claim(.08,false))return;
        const f=(500+e.progress*400)*rand(.85,1.15);
        this.tone({freq:f,end:f*1.6,duration:.07,attack:.003,gain:.14,bus:b.events,place,lowpass:2500});
        break;
      }
      case 'anomaly':{
        // 兩組只差幾 Hz 的音疊在一起 → 聽到「哇—哇—」的拍頻，代表維度異常；整體慢慢往下沉。
        if(!this.claim(2.6,true))return;
        for(const [f,beat] of [[140,2.4],[210,1.7]])for(const d of [0,beat])
          this.tone({freq:f+d,end:(f+d)*.94,duration:2.6,attack:.6,gain:.22,bus:b.anomaly,place});
        break;
      }
      case 'alert':
        // 小生物受驚：一下很短的水滴「嗒」（原本是兩聲三角波嗶嗶）
        if(!this.throttle('alert',AUDIO.fleeGap)||!this.claim(.06,false))return;
        this.burst({duration:.05,gain:.45,bus:b.prey,place,freq:rand(2200,3400),q:7});
        break;
      case 'signalLost':{
        // 訊號消失：一個音慢慢變暗、淡出，只微微走音（原本往下掉很多，像角色死掉）
        if(!this.claim(1.4,false))return;
        const f=rand(600,900);
        this.tone({freq:f,end:f*.92,start:.2,duration:1.2,attack:.08,gain:.22,bus:b.prey,place,lowpass:1200});
        this.burst({start:.2,duration:.9,attack:.05,gain:.08,bus:b.prey,place,type:'lowpass',freq:2000,end:200});
        break;
      }
      case 'glitch':{
        // 訊號干擾：帶通雜訊被快速開關，像收訊斷斷續續。
        if(!this.claim(.6,true))return;
        const g=this.burst({duration:.55,gain:.45,bus:b.bed,place,freq:1500,q:2});
        const chop=this.ctx.createOscillator(),depth=this.ctx.createGain(),t=this.ctx.currentTime;
        chop.type='square';chop.frequency.value=17;depth.gain.value=.4*place.gain;
        chop.connect(depth);depth.connect(g.gain);chop.start(t);chop.stop(t+.6);
        this.tone({freq:70,end:40,duration:.35,gain:.6,bus:b.bed,place});
        break;
      }
    }
  }
  // 持續音層：底噪亮度跟著微流、族群活動量、追捕掃描音
  updateLayers(cur){
    const t=this.ctx.currentTime,set=(param,value,k=.25)=>param.setTargetAtTime(value,t,k);
    // 與 TankEnvironment 的整體流速同一個時間函數，微流強時底噪較亮。
    const flow=(5+4*Math.sin(cur.time*.15))/9,pull=cur.hunter.cage==='opening'?.4:0;
    set(this.hiss.filter.frequency,300+900*flow+600*pull,.5);
    set(this.hiss.gain.gain,cur.tankEnabled?.6:.15,.5);
    const alive=cur.prey.filter(p=>p.alive),fleeing=alive.filter(p=>p.mode==='flee').length;
    set(this.activity.gain.gain,cur.paused||!alive.length?0:.5*fleeing/alive.length);
    set(this.scan.gain,!cur.paused&&cur.hunter.mode==='hunt'?.3:0,.4);
  }
  observe(eco,tank,frame){
    if(!this.enabled||!this.ctx||this.hidden||globalThis.drifterExperiment?.benchmark)return [];
    const cur=snapshot(eco,tank,frame),events=detect(this.prev,cur);
    this.prev=cur;this.updateLayers(cur);
    for(const e of events)this.play(e);
    return events;
  }
}

globalThis.ObservatoryAudio=ObservatoryAudio;
globalThis.detectAudioEvents=detect;
globalThis.audioSnapshot=snapshot;

// ── 網頁上的開關與音量滑桿 ──
if(typeof document==='undefined')return;
const audio=globalThis.observatoryAudio=new ObservatoryAudio();
const toggle=document.getElementById('sound'),volume=document.getElementById('volume');
if(toggle){
  toggle.checked=false;
  if(globalThis.drifterExperiment?.benchmark){toggle.disabled=true;if(volume)volume.disabled=true;}
  toggle.onchange=()=>{if(toggle.checked){if(!audio.enable())toggle.checked=false;}else audio.disable();};
}
if(volume){audio.setVolume(volume.value/100);volume.oninput=()=>audio.setVolume(volume.value/100);}
document.addEventListener('visibilitychange',()=>audio.setHidden(document.hidden));
})();
