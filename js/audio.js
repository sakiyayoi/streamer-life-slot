'use strict';
/* 音チャンネル (完全仕様 P5 が正本) — v4
 * - Snd: 役割別SE一式 (従来のWebAudioシンセ。rate階段付け等の実数は不変)
 * - BGM: WebAudioシンセループ。通常時 (静かなアルペジオ) と RUSH/試合時 (駆動系) の2系統
 * - 無音を信号に使うのはフリーズ静止部と復活暗転部の2箇所だけ (従来規則を維持)。
 *   BGMはその区間だけ止める (BGM.duckSilence)。
 * - それとは別レイヤーで、最格の確定の直前には BGM.duck (半拍の音量低下)、
 *   裏切り・敗北時には BGM.lowpassPulse (半拍のローパス) を使う (SPEC.SE.DUCK_MS 等)。
 * - ミュート: localStorage に保存。AUDIO.isMuted() を Snd/BGM 双方が見る。
 * - iOS対策: AudioContext はユーザー操作 (pointerdown) で ensure/resume する。
 */
window.AUDIO = {
  _muted: null,
  isMuted(){ if(this._muted===null){ try{ this._muted = localStorage.getItem('streamerLifeSlot.muted')==='1'; }catch(e){ this._muted=false; } } return this._muted; },
  toggleMute(){ this._muted = !this.isMuted(); try{ localStorage.setItem('streamerLifeSlot.muted', this._muted?'1':'0'); }catch(e){}
    if(window.BGM) BGM.applyMute(); return this._muted; }
};

const db2gain = db => Math.pow(10, db/20) * window.SPEC.SE.MASTER;
const Snd = {
  ctx:null,
  ensure(){ if(!this.ctx){ try{ this.ctx=new (window.AudioContext||window.webkitAudioContext)();}catch(e){}} if(this.ctx&&this.ctx.state==='suspended') this.ctx.resume(); },
  tone(freq,dur,type,db,delay=0,slideTo=null){
    if(!this.ctx || window.AUDIO.isMuted()) return;
    const t0=this.ctx.currentTime+delay, o=this.ctx.createOscillator(), g=this.ctx.createGain();
    o.type=type||'square'; o.frequency.setValueAtTime(freq,t0);
    if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo,t0+dur);
    const v=db2gain(db==null?-20:db);
    g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(v,t0+0.01);
    g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    o.connect(g); g.connect(this.ctx.destination); o.start(t0); o.stop(t0+dur+0.05);
  },
  noise(dur,db,delay=0,filterFreq=3000){
    if(!this.ctx || window.AUDIO.isMuted()) return;
    const t0=this.ctx.currentTime+delay, len=Math.max(1,(dur*this.ctx.sampleRate)|0);
    const buf=this.ctx.createBuffer(1,len,this.ctx.sampleRate), d=buf.getChannelData(0);
    for(let i=0;i<len;i++) d[i]=Math.random()*2-1;
    const src=this.ctx.createBufferSource(); src.buffer=buf;
    const f=this.ctx.createBiquadFilter(); f.type='highpass'; f.frequency.value=filterFreq;
    const g=this.ctx.createGain(); g.gain.setValueAtTime(db2gain(db),t0); g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    src.connect(f); f.connect(g); g.connect(this.ctx.destination); src.start(t0);
  },
  press(){ this.tone(180,0.08,'square',window.SPEC.SE.PRESS_DB); },
  tick(){ const j=window.YOKOKU_VISUAL.sound.tickRateJitter; this.tone(900*(j[0]+Math.random()*(j[1]-j[0])),0.03,'square',window.SPEC.SE.TICK_DB); },
  stop(tier,orderIdx){ const dbT=window.SPEC.SE.STOP_DB; const db = tier<=1?dbT[0]: tier<=3?dbT[1]: tier===4?dbT[2]: dbT[3];
    this.tone(300*(1+window.SPEC.SE.STOP_RATE_PER*orderIdx),0.07,'square',db); },
  countTick(k){ this.tone(500*(1+window.SPEC.SE.COUNT_RATE_PER*k),0.05,'square',window.SPEC.SE.COUNT_DB); },
  pip(i,last){ this.tone(660*(1+0.12*i),0.12,'triangle',-18); if(last){ for(let j=0;j<4;j++) this.tone(990*(1+0.12*j),0.08,'triangle',-16,j*0.06);} },
  yokoku(lv){ const V=window.YOKOKU_VISUAL; const n=Math.min(V.sound.yokokuPingMaxLayers, Math.max(0,lv-1));
    for(let i=0;i<n;i++) this.tone(520*(0.8+lv*0.12+i*0.12),0.09,'sine',window.SPEC.SE.YOKOKU_DB+lv, i*(V.sound.yokokuPingGapMs/1000));
    if(lv>=4) this.tone(140,0.18,'sawtooth',-17,0.02);
    if(lv>=5) this.tone(300,0.30,'sine',-15,0.05,900);
    if(lv>=6){ for(let i=0;i<5;i++) this.tone(660*(1+i*0.25),0.10,'square',-14,i*0.05);} },
  cut(){ this.tone(220,0.5,'sawtooth',window.SPEC.SE.CUT_DB,0,40); this.tone(120,0.3,'square',-13,0.02); },
  boom(){ const [hi,lo]=window.SPEC.SE.BOOM_DB; for(let i=0;i<6;i++){ this.tone(70+Math.random()*60,0.4,'sawtooth', lo+Math.random()*(hi-lo), i*(0.03+Math.random()*0.04)); }
    this.tone(1200,0.3,'square',-12,0.26); this.tone(1800,0.4,'square',-12,0.30); },
  gold(){ [1,1.26,1.5,2].forEach((r,i)=>this.tone(660*r,0.12,'triangle',window.SPEC.SE.GOLD_DB,i*0.07)); },
  rainbow(){ [1,1.26,1.5,2].forEach((r,i)=>this.tone(660*r,0.12,'triangle',window.SPEC.SE.RAINBOW_DB,i*0.06));
    [2.4,2.8,3.3,4].forEach((r,i)=>this.tone(660*r,0.14,'triangle',window.SPEC.SE.RAINBOW_DB,0.3+i*0.06)); },
  gradeUp(i){ this.tone(523*(1+i*0.05),0.12,'triangle',window.SPEC.SE.GRADEUP_DB); },
  good(){ [523,659,784].forEach((f,i)=>this.tone(f,0.12,'triangle',-15,i*0.07)); },
  bad(){ this.tone(200,0.25,'sawtooth',window.SPEC.SE.ROLE_DOWN_DB); },
  rushIn(){ [440,554,659,880].forEach((f,i)=>this.tone(f,0.15,'square',-16,i*0.09)); },
  fanfare(){ [523,659,784,1046].forEach((f,i)=>this.tone(f,0.16,'triangle',window.SPEC.SE.GRADEUP_DB,i*0.08)); this.gold(); },
  // ---- v4 追加SE (役割ごとに作り分け) ----
  gift(size, step){ // ギフト: 小=ポップ、中=きらめき、大=アルペジオ+輝き
    // step (任意): 連続取得の音程階段。ペンタトニックの半音列を逐級上がる (上限は呼び出し側で制限)
    const ladder=[0,2,4,7,9,12,14,16,19];
    const mul = step? Math.pow(2, ladder[Math.min(step,ladder.length-1)]/12) : 1;
    if(size>=3){ [880,1108,1318,1760].forEach((f,i)=>this.tone(f*mul,0.14,'triangle',-13,i*0.05)); this.noise(0.25,-24,0,6000); }
    else if(size===2){ [880,1174,1568].forEach((f,i)=>this.tone(f*mul,0.10,'triangle',-16,i*0.045)); }
    else this.tone((740+Math.random()*160)*mul,0.07,'sine',-19);
  },
  boostOn(){ this.tone(280,0.35,'sawtooth',-15,0,940); [523,659,784].forEach((f,i)=>this.tone(f,0.12,'square',-18,0.05+i*0.05)); this.noise(0.3,-22,0,2500); },
  checkpoint(){ this.tone(660,0.09,'square',-16); this.tone(990,0.13,'square',-16,0.1); },
  countGo(){ [440,440,440,880].forEach((f,i)=>this.tone(f,i===3?0.3:0.11,'square',-15,i*0.16)); },
  winJingle(){ [523,659,784,1046,1318].forEach((f,i)=>this.tone(f,0.18,'triangle',-13,i*0.09)); this.gold(); },
  loseJingle(){ [392,330,262,196].forEach((f,i)=>this.tone(f,0.2,'triangle',-16,i*0.13)); },
  surge(){ this.tone(200,0.5,'sawtooth',-19,0,1200); },
  starPlus(){ [784,988,1174].forEach((f,i)=>this.tone(f,0.11,'triangle',-15,i*0.06)); },
  starMinus(){ this.tone(330,0.22,'triangle',-17,0,220); },
  timingStop(quality){ if(quality>=2){ this.gold(); } else if(quality===1){ this.tone(880,0.1,'triangle',-15); } else this.tone(240,0.15,'square',-18); }
};
window.Snd = Snd;

// ---------- BGM (WebAudioシンセループ) ----------
// 通常: Am–F–C–G / 96bpm / パッド+アルペジオ+控えめハット
// 試合・RUSH: Am–Am–F–G / 138bpm / キック+ベース8分+アルペジオ16分+スネア
const BGM = {
  mode:'off', step:0, bar:0, nextTime:0, timer:null, gainNode:null, filterNode:null, _silence:false,
  CHORDS_N: [[110,220,261.6,329.6],[87.3,174.6,220,261.6],[130.8,196,261.6,329.6],[98,196,246.9,293.7]], // Am F C G (root, ..)
  CHORDS_B: [[110,220,261.6,329.6],[110,220,261.6,329.6],[87.3,174.6,220,261.6],[98,196,246.9,293.7]], // Am Am F G
  ensureCtx(){ Snd.ensure(); if(!Snd.ctx) return false;
    if(!this.gainNode){ this.gainNode=Snd.ctx.createGain(); this.gainNode.gain.value = window.AUDIO.isMuted()?0:0.5;
      // 出力段にローパスを1段挟む (通常は 18kHz で実質素通り。lowpassPulse の時だけ絞る)
      this.filterNode=Snd.ctx.createBiquadFilter(); this.filterNode.type='lowpass'; this.filterNode.frequency.value=18000; this.filterNode.Q.value=0.4;
      this.gainNode.connect(this.filterNode); this.filterNode.connect(Snd.ctx.destination); }
    return true; },
  applyMute(){ if(this.gainNode && Snd.ctx){ this.gainNode.gain.setTargetAtTime(window.AUDIO.isMuted()?0:0.5, Snd.ctx.currentTime, 0.05); } },
  duck(ms){ // 決め手の前の音の空白: 最格の確定の直前に BGM を半拍落とす
    // 「無音の信号」2箇所 (duckSilence) とは別レイヤー。無音区間中はそちらが優先するので触らない
    if(this._silence || !this.ensureCtx()) return;
    const t=Snd.ctx.currentTime, base = window.AUDIO.isMuted()?0:0.5, dur=(ms||window.SPEC.SE.DUCK_MS)/1000;
    const g=this.gainNode.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(0.0001, t, 0.015);
    g.setTargetAtTime(base, t+dur, 0.05); },
  lowpassPulse(ms){ // 緊張の減法: 裏切り・敗北の瞬間に BGM を半拍くぐもらせる
    if(!this.ensureCtx() || !this.filterNode) return;
    const t=Snd.ctx.currentTime, f=this.filterNode.frequency, dur=(ms||window.SPEC.SE.LOWPASS_MS)/1000;
    f.cancelScheduledValues(t); f.setTargetAtTime(window.SPEC.SE.LOWPASS_FREQ, t, 0.02);
    f.setTargetAtTime(18000, t+dur, 0.05); },
  start(mode){ if(!this.ensureCtx()) return; if(this.mode===mode && this.timer) return;
    this.mode=mode; this.step=0; this.bar=0; this.nextTime=Snd.ctx.currentTime+0.06;
    if(!this.timer) this.timer=setInterval(()=>this._tick(),40); },
  setMode(mode){ if(this.mode!==mode) this.start(mode); },
  stop(){ this.mode='off'; if(this.timer){ clearInterval(this.timer); this.timer=null; } },
  duckSilence(on){ // フリーズ静止部・復活暗転部だけ BGM も止める (無音の信号)
    this._silence=on; if(this.gainNode && Snd.ctx){ const target = on?0:(window.AUDIO.isMuted()?0:0.5);
      this.gainNode.gain.setTargetAtTime(target, Snd.ctx.currentTime, on?0.01:0.08); } },
  _tick(){ if(this.mode==='off' || !Snd.ctx) return;
    const bpm = this.mode==='battle'?138:96, stepDur=60/bpm/4;
    while(this.nextTime < Snd.ctx.currentTime + 0.18){ this._schedule(this.step, this.bar, this.nextTime, stepDur); 
      this.step++; if(this.step>=16){ this.step=0; this.bar=(this.bar+1)%4; } this.nextTime+=stepDur; } },
  _tone(freq,t,dur,type,vol,slideTo){ if(this._silence) return;
    const o=Snd.ctx.createOscillator(), g=Snd.ctx.createGain();
    o.type=type; o.frequency.setValueAtTime(freq,t); if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo,t+dur);
    g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(vol,t+0.02); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    o.connect(g); g.connect(this.gainNode); o.start(t); o.stop(t+dur+0.05); },
  _noise(t,dur,vol,freq){ if(this._silence) return;
    const len=Math.max(1,(dur*Snd.ctx.sampleRate)|0), buf=Snd.ctx.createBuffer(1,len,Snd.ctx.sampleRate), d=buf.getChannelData(0);
    for(let i=0;i<len;i++) d[i]=Math.random()*2-1;
    const src=Snd.ctx.createBufferSource(); src.buffer=buf;
    const f=Snd.ctx.createBiquadFilter(); f.type='highpass'; f.frequency.value=freq||5000;
    const g=Snd.ctx.createGain(); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    src.connect(f); f.connect(g); g.connect(this.gainNode); src.start(t); },
  _schedule(step, bar, t, stepDur){
    const battle = this.mode==='battle';
    const chords = battle? this.CHORDS_B : this.CHORDS_N;
    const ch = chords[bar], root=ch[0];
    if(!battle){
      if(step===0){ ch.slice(1).forEach(f=>this._tone(f,t,stepDur*15,'triangle',0.028)); this._tone(root/2,t,stepDur*15,'sine',0.05); }
      if(step%4===0) this._tone(root,t,stepDur*3,'sine',0.10);
      if(step%2===0){ const arp=[ch[1],ch[2],ch[3],ch[2]*2,ch[3],ch[2]]; const f=arp[(step/2+bar)%arp.length]; this._tone(f*2,t,stepDur*1.6,'sine',0.045); }
      if(step===4||step===12) this._noise(t,0.03,0.012,7000);
    } else {
      if(step%4===0){ this._tone(120,t,0.12,'sine',0.30,40); } // kick
      if(step%2===0) this._tone(root,t,stepDur*1.8,'square',0.055);
      if(step===4||step===12) this._noise(t,0.09,0.07,1800); // snare
      if(step%2===1) this._noise(t,0.03,0.02,8000); // hat offbeat
      const scale=[ch[1],ch[2],ch[3],ch[2]*2,ch[3]*2,ch[2]*2,ch[3],ch[2]];
      this._tone(scale[step%scale.length]*2,t,stepDur*0.95,'square',0.026);
      if(step===0) ch.slice(1).forEach(f=>this._tone(f,t,stepDur*8,'sawtooth',0.012));
    }
  }
};
window.BGM = BGM;
