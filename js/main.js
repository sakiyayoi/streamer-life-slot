'use strict';
/* 配信者人生スロット v3 (Phaser 3)
* 土台: 元ゲー「野球人生スロット」RE の実数値 (ティア重み/予告信頼度表/RUSH/フリーズ/復活)。
* v2追加: 解像度2倍 (780×1688) / ペルソナ式スタイリッシュ (DESIGN_TOKENS.md)
*         才能割り振り (初期値=配分×2, 成長 1+0.10×配分) / 特殊能力 (金特相当)
*         継承 (最終クラスで次回プール加算, localStorage)
*         パチスロ予告 (SU/群/カットイン/保留変化/チャンスボタン/激アツ柄)
* v3追加: 内容仕様 (content-config.js): 月構成 (舞台月 3・5・8 + 9ヶ月目35% / 節目 6・12)
*         6ヶ月目の分かれ道 (事務所×1.20 / 個人勢) / 裏切りの階段 (人気指標のみ)
*         コメント反応 (常連5人・ライバル3人) / 中間審査 / 結果ハイライト
*         P8〜P10 (動き・遷移・システム) と UI/UX差分 (スキップ/月境界セーブ/長押し等)
* 演出パラメータは spec-config.js (SPEC) と yokoku-visual.js (VISUAL)、
* 予告の確率・信頼度は yokoku-config.js (YOKOKU)、UI数値は ux-config.js (UX)、
* 内容パラメータは content-config.js (CONTENT) を参照する。ここに直書きしない。
* 虹の使用は最強ティア専用: 虹リール/虹予告/復活/フリーズ/結果カード最高評価のみ。
*/

// ---------- 定数 (RE実数) ----------
const BASE = [10, 42, 28, 13, 5, 1.7, 0.3];
const LO = [0, 1, 3, 5, 7, 10, 15], HI = [0, 2, 4, 6, 9, 13, 20];
const TAL_P = [0.25, 0.30, 0.25, 0.13, 0.05, 0.02];
const TAL_M = [0.80, 0.91, 1.00, 1.10, 1.22, 1.36];
const TYPE_P = [0.25, 0.50, 0.25];
const TYPE_NAMES = ['早熟', '普通', '晩成'];
const RUSH_IN = [
[3,1,0],[3,1,0],[12,4,2],[12,4,2],[25,12,5],[25,12,5],
[15,28,15],[15,28,15],[15,28,15],[5,12,30],[5,12,30],[5,12,30]];
const STAGE = [0.8,0.8,0.9,0.9,1.0,1.0,1.15,1.15,1.15,1.05,1.05,1.05];
const SPEC = window.SPEC, VISUAL = window.YOKOKU_VISUAL, YC = window.YOKOKU_CONFIG;
const UX = window.UX, CONTENT = window.CONTENT;
const TIER_COLORS = SPEC.COLOR_TIER.concat([0xffffff]); // 0..5 + 虹は面グラデで別扱い (index6は仮置き)
const RAINBOW = SPEC.GRAD_RAINBOW, GOLDS = SPEC.PARTICLE_GOLDS;
const COHORT = 120000;
const MILESTONES = [100,300,1000,3000,10000,30000,100000];
const CROWD_WORDS = ['草','神回','きたああ','すご！','バズれ','8888','推し','天才','鳥肌','泣いた','伝説','見てるよ'];

const TYPES = {
talk: { label:'実況型', abilities:['トーク','企画力','リアクション','声','空気読み','メンタル'],
venues:[
{ name:'凸待ちコラボ', main:0, desc:'主能力 トーク'},
{ name:'大型企画イベント', main:1, desc:'主能力 企画力'},
{ name:'ライブゲーム実況', main:2, desc:'主能力 リアクション'},
{ name:'寝落ち・歌まじり枠', main:3, desc:'主能力 声'},
{ name:'初見対応の雑談枠', main:4, desc:'主能力 空気読み'}]},
song: { label:'歌型', abilities:['歌唱','表現','持久力','技術','メンタル'],
venues:[
{ name:'歌枠ライブ', main:0, desc:'主能力 歌唱'},
{ name:'世界観曲ステージ', main:1, desc:'主能力 表現'},
{ name:'耐久歌枠', main:2, desc:'主能力 持久力'},
{ name:'リクエスト歌枠', main:3, desc:'主能力 技術'}]}
};
const MENTAL_IDX = { talk:5, song:4};

// ---------- ユーティリティ ----------
const rnd = (a,b)=> a + Math.floor(Math.random()*(b-a+1));
function pickW(w){ let u=Math.random()*w.reduce((x,y)=>x+y,0); for(let i=0;i<w.length;i++){ u-=w[i]; if(u<0) return i;} return w.length-1;}
function gauss(){ let u=0,v=0; while(!u)u=Math.random(); while(!v)v=Math.random(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}
function normCdf(z){ const t=1/(1+0.2316419*Math.abs(z)); const d=0.3989423*Math.exp(-z*z/2); let p=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274)))); return z>0?1-p:p;}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const fmt=n=>Math.round(n).toLocaleString('ja-JP');
function gradeOf(v){ return v>=90?'S':v>=80?'A':v>=70?'B':v>=60?'C':v>=50?'D':v>=40?'E':v>=20?'F':'G';}
function gradeColor(v){ return v>=90?'#ffc93c':v>=70?'#4dd8e6':v>=50?'#f5f2ea':'#b9aec4';}
const css=c=>'#'+c.toString(16).padStart(6,'0');
function vib(pattern){ if(pattern && navigator.vibrate){ try{ navigator.vibrate(pattern); }catch(e){} } }

// 色予告: 最良表示ティアから固定信頼度表で生成 (RE §4.1 / P6 YOKOKU_FROM_BEST そのまま)
function yokokuLevel(best){
const r=Math.random();
if(best>=6) return 6;
if(best===5) return r<0.75?5: r<0.88?4: 0;
if(best===4) return r<0.50?4: r<0.70?3: 0;
if(best===3) return r<0.30?3: r<0.45?2: 0;
return r<0.04?4: r<0.12?2: 0; // ガセ赤4%
}

// ---------- SU段階のサンプリング (yokoku-config の導出表を使う) ----------
// 信頼度を失敗側圧縮で再規格化し、goldPlus 条件付き分布から段階を引く
function suSamplingTables(typeKey){
const p = YC.engineGoldPlusRate[typeKey] || 0.28;
const a = YC.su.appearance, r = YC.su.reliability;
const sumAR = a.reduce((s,x,i)=>s+x*r[i],0);
const c = (1-p)/(1-sumAR);
const rp = r.map(x=>1-(1-x)*c);
return {
whenGold: a.map((x,i)=>x*rp[i]/p),
whenNot: a.map((x,i)=>x*(1-rp[i])/(1-p)),
trustAdjusted: rp
};
}
function sampleSUStage(goldPlus, yoko, typeKey){
const T = suSamplingTables(typeKey);
const dist = goldPlus? T.whenGold : T.whenNot;
let u = Math.random(), stage = 0;
for(let i=0;i<dist.length;i++){ u -= dist[i]; if(u<0){ stage=i; break; } stage=i; }
// 色予告との軟らかい整合 (レポート §9-1)
if(yoko>=5 && stage<3 && Math.random()<YC.suSampling.bumpProbWhenGoldYokoku) stage=3;
if(yoko>=6 && stage<4 && Math.random()<YC.suSampling.bumpProbWhenRainbowYokoku) stage=4;
if(yoko>=6 && stage>=4 && Math.random()<YC.su.su5RateWhenRainbowYokoku) stage=5;
return stage;
}

// ---------- 音 (WebAudioシンセ。P5 の dB 指定をゲインに換算して近似) ----------
const db2gain = db => Math.pow(10, db/20) * SPEC.SE.MASTER;
const Snd = {
ctx:null,
ensure(){ if(!this.ctx){ try{ this.ctx=new (window.AudioContext||window.webkitAudioContext)();}catch(e){}} if(this.ctx&&this.ctx.state==='suspended') this.ctx.resume();},
tone(freq,dur,type,db,delay=0,slideTo=null){
if(!this.ctx) return;
const t0=this.ctx.currentTime+delay, o=this.ctx.createOscillator(), g=this.ctx.createGain();
o.type=type||'square'; o.frequency.setValueAtTime(freq,t0);
if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo,t0+dur);
const v=db2gain(db==null?-20:db);
g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(v,t0+0.01);
g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
o.connect(g); g.connect(this.ctx.destination); o.start(t0); o.stop(t0+dur+0.05);
},
press(){ this.tone(180,0.08,'square',SPEC.SE.PRESS_DB); },
tick(){ const j=VISUAL.sound.tickRateJitter; this.tone(900*(j[0]+Math.random()*(j[1]-j[0])),0.03,'square',SPEC.SE.TICK_DB); },
stop(tier,orderIdx){ const dbT=SPEC.SE.STOP_DB; const db = tier<=1?dbT[0]: tier<=3?dbT[1]: tier===4?dbT[2]: dbT[3];
this.tone(300*(1+SPEC.SE.STOP_RATE_PER*orderIdx),0.07,'square',db); },
countTick(k){ this.tone(500*(1+SPEC.SE.COUNT_RATE_PER*k),0.05,'square',SPEC.SE.COUNT_DB); },
pip(i,last){ this.tone(660*(1+0.12*i),0.12,'triangle',-18); if(last){ for(let j=0;j<4;j++) this.tone(990*(1+0.12*j),0.08,'triangle',-16,j*0.06);} },
yokoku(lv){ const n=Math.min(VISUAL.sound.yokokuPingMaxLayers, Math.max(0,lv-1));
for(let i=0;i<n;i++) this.tone(520*(0.8+lv*0.12+i*0.12),0.09,'sine',SPEC.SE.YOKOKU_DB+lv, i*(VISUAL.sound.yokokuPingGapMs/1000));
if(lv>=4) this.tone(140,0.18,'sawtooth',-17,0.02); // ignite (赤以上)
if(lv>=5) this.tone(300,0.30,'sine',-15,0.05,900); // charge (金以上)
if(lv>=6){ for(let i=0;i<5;i++) this.tone(660*(1+i*0.25),0.10,'square',-14,i*0.05);} // arc (虹)
},
cut(){ this.tone(220,0.5,'sawtooth',SPEC.SE.CUT_DB,0,40); this.tone(120,0.3,'square',-13,0.02); },
boom(){ const [hi,lo]=SPEC.SE.BOOM_DB; for(let i=0;i<6;i++){ this.tone(70+Math.random()*60,0.4,'sawtooth', lo+Math.random()*(hi-lo), i*(0.03+Math.random()*0.04)); }
this.tone(1200,0.3,'square',-12,0.26); this.tone(1800,0.4,'square',-12,0.30); },
gold(){ [1,1.26,1.5,2].forEach((r,i)=>this.tone(660*r,0.12,'triangle',SPEC.SE.GOLD_DB,i*0.07)); },
rainbow(){ [1,1.26,1.5,2].forEach((r,i)=>this.tone(660*r,0.12,'triangle',SPEC.SE.RAINBOW_DB,i*0.06));
[2.4,2.8,3.3,4].forEach((r,i)=>this.tone(660*r,0.14,'triangle',SPEC.SE.RAINBOW_DB,0.3+i*0.06)); },
gradeUp(i){ this.tone(523*(1+i*0.05),0.12,'triangle',SPEC.SE.GRADEUP_DB); },
good(){ [523,659,784].forEach((f,i)=>this.tone(f,0.12,'triangle',-15,i*0.07)); },
bad(){ this.tone(200,0.25,'sawtooth',SPEC.SE.ROLE_DOWN_DB); },
rushIn(){ [440,554,659,880].forEach((f,i)=>this.tone(f,0.15,'square',-16,i*0.09)); },
fanfare(){ [523,659,784,1046].forEach((f,i)=>this.tone(f,0.16,'triangle',SPEC.SE.GRADEUP_DB,i*0.08)); this.gold(); }
};

// ---------- ゲーム状態 ----------
let G = null;
function loadInherit(){ try{ const v=parseInt(localStorage.getItem(window.STAR_CONFIG.inheritStorageKey)||'0',10); return isNaN(v)?0:clamp(v,0,20); }catch(e){ return 0; } }
function saveInherit(v){ try{ localStorage.setItem(window.STAR_CONFIG.inheritStorageKey, String(v)); }catch(e){} }
// ---- 月境界オートセーブ (UX §7: 月初から自動復元) ----
const RUN_SAVE_KEY = 'streamerLifeSlot.runSave';
function saveRun(){
if(!G || G.finished || G.month>=12) return;
try{
const s = Object.assign({}, G, { milestonesHit:[...G.milestonesHit], rivals: G.rivals.map(r=>({name:r.name, followers:r.followers, growth:r.growth})) });
localStorage.setItem(RUN_SAVE_KEY, JSON.stringify(s));
}catch(e){}
}
function loadRunSave(){ try{ const s=localStorage.getItem(RUN_SAVE_KEY); return s? JSON.parse(s): null; }catch(e){ return null; } }
function clearRunSave(){ try{ localStorage.removeItem(RUN_SAVE_KEY); }catch(e){} }
function allocPool(){ return window.STAR_CONFIG.alloc.basePool + loadInherit(); }
function randomAlloc(n,pool){
const a=Array(n).fill(0); let left=pool;
while(left>0){ const i=rnd(0,n-1); if(a[i]<window.STAR_CONFIG.alloc.maxPerAbility){ a[i]++; left--; } }
return a;
}
function newLife(lifeNo, typeKey, alloc){
const n = TYPES[typeKey].abilities.length;
const strong = rnd(0,n-1); let weak = rnd(0,n-1); if(weak===strong) weak=(weak+1)%n;
return {
lifeNo, typeKey, month:0, alloc: alloc.slice(),
vals: alloc.map(a=>a*window.STAR_CONFIG.alloc.initMul),
talent: pickW(TAL_P), gtype: pickW(TYPE_P), strong, weak,
specBuffs: [], // [{idx, name}]
rush:0, boostNext:false,
followers: 3, venueBonus:0, venueLog:[], reviveCount:0, rushMonths:0,
freezeSeen:false, bloomSeen:false, milestonesHit:new Set(),
cls:0, stars:0, monthPoints:0, starHistory:[], borders:null,
holdColor:null, frameStyle:0, finished:false, finalScore:null, finalClass:null, finalRank:null,
lastRank: COHORT, role:'見習い',
// ---- v3 内容仕様の状態 ----
venueExtra9: Math.random() < CONTENT.venueExtraRate, // 9ヶ月目の格上げ抽選 (人生開始時に確定)
usedVenues: [],                 // 同一舞台は1プレイ1回まで (プール枯渇時のみ再出)
agency: null,                   // 分かれ道: true=事務所 / false=個人勢 / null=未選択
forkShown: false,               // 分かれ道の遅延開示をしたか
roleShift: 0,                   // 立場の段シフト (裏切り2で -1)
betrayalPlan: null,             // 'small' | 'mid' | null (月初に抽選、月末に解決)
betrayalLastMonth: false,       // 裏切り翌月は抽選半減
betrayalSeen: false, midBetrayalSeen: false, recovered: false, buzzSeen: false,
bestTierSeen: 0, bestRainbowVenue: '', // 最終月の演出格の下限保証用
fanLove: {},                    // 常連の応援度 (内部値のみ)
rivals: CONTENT.rivals.map(r=>({ name:r.name, followers:r.start, growth:r.growth })),
rivalPassedAtFinal: false
};
}
function avg(){ return G.vals.reduce((a,b)=>a+b,0)/G.vals.length; }
const ROLE_NAMES = ['見習い','準レギュラー','レギュラー','人気者','看板級'];
const ROLE_BONUS = [-2, -2, 0, 1.5, 2.5];
function roleIdx(){ const a=avg(); const base = a>=55?4 : a>=45?3 : a>=32?2 : a>=20?1 : 0;
return clamp(base + (G? G.roleShift:0), 0, 4); }
function roleOf(){ return ROLE_NAMES[roleIdx()]; }
function roleBonus(){ return ROLE_BONUS[roleIdx()]; }
function isVenueMonth(m){ return CONTENT.venueMonths.includes(m) || (m===CONTENT.venueExtraMonth && G.venueExtra9); }
function currentRank(){
const m=G.month+1, mean=5.5+3.0*m, sd=3.5+0.55*m;
const pct=normCdf((avg()-mean)/sd);
return clamp(Math.round((1-pct)*COHORT),1,COHORT);
}
function specMul(i){ return G.specBuffs.some(b=>b.idx===i)? window.STAR_CONFIG.spec.growthMul : 1; }
function starClassOf(stars){ const th=window.STAR_CONFIG.starThresholds; let c=0; th.forEach((t,i)=>{ if(stars>=t) c=i+1; }); return c; }
function starOutlook(points,borders){ return points>=borders.b3?2 : points>=borders.b2?1 : points>=borders.b1?0 : -1; }
function rollBorders(){
const SC=window.STAR_CONFIG, base=SC.bordersByType[G.typeKey];
const surge=clamp(1+gauss()*SC.borderSurgeSd, SC.borderSurgeMin, SC.borderSurgeMax);
return { b1:Math.round(base[0]*surge), b2:Math.round(base[1]*surge), b3:Math.round(base[2]*surge) };
}
function meterMax(){ return window.STAR_CONFIG.meterMaxByType[G.typeKey]; }

// ---------- メインシーン ----------
const W = 780, H = 1688;
class GameScene extends Phaser.Scene {
constructor(){ super('game'); }
create(){
this.W=W; this.H=H;
this.makeTextures();
this.add.rectangle(W/2,H/2,W,H,SPEC.COLOR_BG);
this.add.tileSprite(W/2,H/2,W,H,'halftone').setAlpha(0.07).setDepth(0);
// 斜めの帯 (構図を動かす): 右上にネオンピンク、左下に白の細帯
const band1=this.add.rectangle(W-60,-30,560,64,SPEC.COLOR_MAIN).setRotation(-0.42).setDepth(1);
const band2=this.add.rectangle(30,H-40,420,26,SPEC.COLOR_PAPER).setRotation(-0.42).setDepth(1);
this.ui={};
this.buildStaticUI();
this.lastInput=Date.now();
this.baseScale=1; this._skipping=false; this.skipLocked=false; this.seqStart=0;
this.input.on('pointerdown',()=>{ this.lastInput=Date.now(); if(this.decorPaused){ this.decorPaused=false; if(this.ui.decorStar) this.ui.decorStar.setVisible(true); }
// スキップ (UX §3): 演出開始+300msで解禁。busy中のタップで残りを圧縮する。
// フリーズ静止部・復活暗転部 (skipLocked) は無音の信号を守るため圧縮しない
if(this.busy && !this.skipLocked && !this._skipping && this.seqStart && Date.now()-this.seqStart>UX.SKIP_UNLOCK_MS){
this._skipping=true; this.time.timeScale=this.baseScale*10; this.tweens.timeScale=this.baseScale*10;
}
});
this.time.addEvent({delay:1000,loop:true,callback:()=>{ if(Date.now()-this.lastInput>SPEC.T.IDLE_STOP_MS){ this.decorPaused=true; if(this.ui.decorStar) this.ui.decorStar.setVisible(false); } }});
// 月境界セーブがあれば月初から自動復元する
if(!this.tryRestore()) this.showTitle();
}
update(){
if(this._skipping && !this.busy){ this._skipping=false; this.time.timeScale=this.baseScale; this.tweens.timeScale=this.baseScale; }
}
tryRestore(){
const s=loadRunSave();
if(!s || s.finished || s.month>=12 || !TYPES[s.typeKey]) return false;
G=s; G.milestonesHit=new Set(s.milestonesHit||[]);
this.logLines=[];
this.refreshAbilities(); this.refreshHeader();
this.log('セーブから復帰（'+(G.month+1)+'ヶ月目の頭）','#4dd8e6');
this.monthStart(true);
return true;
}
makeTextures(){
let g=this.make.graphics({x:0,y:0},false);
g.fillStyle(0xffffff,1); g.fillCircle(8,8,7); g.generateTexture('dot',16,16); g.clear();
g.fillStyle(0xffffff,1); g.fillCircle(15,15,3.5); g.generateTexture('halftone',30,30); g.clear();
// 星 (12頂点バースト、外径46/内径25)
const pts=[]; for(let i=0;i<24;i++){ const r=i%2?25:46, a=Math.PI*i/12-Math.PI/2; pts.push({x:48+r*Math.cos(a), y:48+r*Math.sin(a)}); }
g.fillStyle(0xffffff,1); g.fillPoints(pts,true); g.generateTexture('star',96,96); g.clear();
// ネオンピンク柄 (黒地+ブロブ+白縁): 面積率 約22〜30% を狙う
const P=VISUAL.pattern, T=P.tileSize;
g.fillStyle(P.baseColor,1); g.fillRect(0,0,T,T);
for(let c=0;c<8;c++){
const cx=rnd(30,T-30), cy=rnd(30,T-30), nBlob=rnd(3,5);
for(let b=0;b<nBlob;b++){ const bx=cx+rnd(-26,26), by=cy+rnd(-26,26), br=rnd(17,30);
g.fillStyle(0xffffff,1); g.fillCircle(bx,by,br+P.outlinePx);
g.fillStyle(P.inkColor,1); g.fillCircle(bx,by,br); }
}
g.generateTexture('pattern',T,T); g.destroy();
}
txt(x,y,str,size,color,opts={}){
return this.add.text(x,y,str,Object.assign({fontFamily:VISUAL.font.family,fontSize:size+'px',color:color||SPEC.COLOR_PAPER_CSS,resolution:2},opts));
}
// 平行四辺形の点列 (左上と右下を cut だけ斜めに切る)
slashPts(x,y,w,h,cut){ return [{x:x+cut,y},{x:x+w,y},{x:x+w-cut,y:y+h},{x,y:y+h}]; }
drawSlash(g,x,y,w,h,cut,fill,strokeW,strokeColor){
const pts=this.slashPts(x,y,w,h,cut);
if(fill!=null){ g.fillStyle(fill,1); g.fillPoints(pts,true); }
if(strokeW){ g.lineStyle(strokeW,strokeColor==null?SPEC.COLOR_PAPER:strokeColor,1); g.strokePoints(pts,true); }
return pts;
}
glowSlash(x,y,w,h,cut,color,layers){
const c=this.add.container(0,0).setDepth(2);
layers.forEach((L,i)=>{
const gg=this.add.graphics();
const alpha=VISUAL.glow.neonPink.alphas[Math.min(i,VISUAL.glow.neonPink.alphas.length-1)];
gg.fillStyle(color,alpha); gg.fillPoints(this.slashPts(x-L,y-L,w+L*2,h+L*2,cut),true);
c.add(gg);
});
return c;
}
buildStaticUI(){
const u=this.ui;
// 見出し帯
const hg=this.add.graphics().setDepth(3);
this.drawSlash(hg,18,26,560,86,26,SPEC.COLOR_MAIN);
u.title=this.txt(52,44,'配信者人生スロット',54,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setDepth(4);
u.title.setShadow(0,0,'#0d0d12',0);
u.enLabel=this.txt(54,30,'STREAMER LIFE SLOT',19,'#0d0d12',{fontStyle:'bold'}).setDepth(4);
u.month=this.txt(30,116,'',28,'#8f86a3').setDepth(4);
// スターメーター (白パネル+黒文字)
const mg=this.add.graphics().setDepth(3);
mg.fillStyle(0x000000,0.55); mg.fillPoints(this.slashPts(34,150,732,248,30),true);
this.drawSlash(mg,24,140,732,248,30,SPEC.COLOR_PAPER,0);
u.meterLabel=this.txt(58,156,'STAR METER',22,'#0d0d12',{fontStyle:'bold'}).setDepth(4);
u.meterRank=this.txt(54,190,'―',92,'#0d0d12',{fontStyle:'bold'}).setDepth(4);
u.starTab=this.add.graphics().setDepth(4);
u.starTabTxt=this.txt(0,168,'',36,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setDepth(5);
u.meterNote=this.txt(W-56,156,'メーターは毎月リセット',26,'#0d0d12').setOrigin(1,0).setDepth(4);
u.holdStar=this.add.image(672,268,'star').setDisplaySize(96,96).setDepth(5).setTint(0xcccccc);
u.holdLbl=this.txt(656,320,'星 見込み',26,'#0d0d12',{fontStyle:'bold'}).setOrigin(0.5,0).setDepth(4);
u.meterBarBg=this.add.rectangle(58,322,556,26,0x0d0d12).setOrigin(0,0.5).setDepth(4);
u.meterBar=this.add.rectangle(58,322,4,26,SPEC.COLOR_MAIN).setOrigin(0,0.5).setDepth(5);
u.meterSpark=this.add.particles(0,0,'dot',{speed:{min:30,max:120},lifespan:500,quantity:0,emitting:false,tint:[0xff2e9a,0xffffff,0xffc93c],scale:{start:0.7,end:0}}).setDepth(6);
u.meterTicks=this.add.graphics().setDepth(5);
u.meterBandLbl=this.txt(58,352,'',25,'#0d0d12',{fontStyle:'bold'}).setDepth(4);
u.decorStar=this.add.image(W-70,470,'star').setDisplaySize(54,54).setTint(SPEC.COLOR_MAIN).setDepth(2).setAlpha(0.8);
this.tweens.add({targets:u.decorStar,rotation:Math.PI*2,duration:30000,repeat:-1,ease:'Linear'}); // 12deg/s = 30秒/周
// ステータス
u.status=this.txt(28,424,'',38,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setDepth(4);
u.status2=this.txt(28,478,'',29,'#b9aec4').setDepth(4);
// 能力パネル
const pg=this.add.graphics().setDepth(3);
pg.fillStyle(SPEC.COLOR_MAIN,0.9); pg.fillPoints(this.slashPts(26,526,748,566,30),true);
this.drawSlash(pg,16,516,748,566,30,0x17101f,4,SPEC.COLOR_PAPER);
u.panelG=pg;
u.abilLabel=this.txt(44,530,'ABILITY',22,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setDepth(4);
u.frameG=this.add.graphics().setDepth(8); // 予告枠フラッシュ用
u.rows=[];
// ログ
u.log=[]; for(let i=0;i<4;i++) u.log.push(this.txt(28,1112+i*37,'',28,'#cfc4d8').setDepth(4));
// 操作エリア
u.area=this.add.container(0,0).setDepth(10);
u.fx=this.add.container(0,0).setDepth(40);      // 群・カットイン等
u.dark=this.add.rectangle(W/2,H/2,W,H,0x000000).setAlpha(0).setDepth(50);
u.flash=this.add.rectangle(W/2,H/2,W,H,0xffffff).setAlpha(0).setDepth(51);
u.edgeL=this.add.rectangle(14,H/2,28,H,0xff3b52).setAlpha(0).setDepth(49);
u.edgeR=this.add.rectangle(W-14,H/2,28,H,0xff3b52).setAlpha(0).setDepth(49);
u.word=this.txt(W/2,806,'',96,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5).setAlpha(0).setDepth(60);
u.word.setStroke('#0d0d12',10);
this.busy=false;
}
log(msg,color){
this.logLines=this.logLines||[];
this.logLines.push({msg,color:color||'#cfc4d8'});
if(this.logLines.length>4) this.logLines.shift();
this.ui.log.forEach((t,i)=>{ const L=this.logLines[i]; t.setText(L?L.msg:''); t.setColor(L?L.color:'#cfc4d8'); });
}
refreshHeader(){
this.ui.month.setText(G? Math.min(G.month+1,12)+'ヶ月目 / 12 ・ あと'+Math.max(0,11-G.month)+'ヶ月で結果 ・ '+G.lifeNo+'回目の人生' : '');
if(!G) return;
const rk=currentRank(); G.lastRank=rk;
const tags=[];
if(G.rush>0) tags.push('バズ期RUSH中(継続率60%)');
if(G.boostNext) tags.push('応援ギフトで次月ブースト');
this.ui.status.setText('フォロワー '+fmt(G.followers)+'人　順位 '+fmt(rk)+'位');
this.ui.status2.setText('立場: '+roleOf()+(tags.length?'　'+tags.join(' / '):''));
this.refreshMeter();
}
refreshMeter(){
if(!G) return;
const SC=window.STAR_CONFIG, cls=SC.classes[G.cls], u=this.ui;
u.meterRank.setText(cls.name);
u.meterRank.setColor(cls.id==='D'?'#6b6472': cls.id==='S'?'#a87400':'#0d0d12');
// 星タブ (黒帯に白文字)
u.starTab.clear(); this.drawSlash(u.starTab,424,206,186,54,14,0x0d0d12);
u.starTabTxt.setText('星 ★×'+G.stars); u.starTabTxt.setPosition(444,215);
const b=G.borders||{b1:SC.bordersByType[G.typeKey][0],b2:SC.bordersByType[G.typeKey][1],b3:SC.bordersByType[G.typeKey][2]};
const out=starOutlook(G.monthPoints,b), mm=meterMax();
u.meterBar.width=Math.max(4,556*clamp(G.monthPoints/mm,0,1));
u.meterBar.fillColor= out>=2?SPEC.COLOR_GOLD : out===1?0x2fdc80 : out===0?0x39aaff : SPEC.COLOR_MAIN;
this.drawMeterTicks(b);
const hc=G.holdColor;
if(hc){ u.holdStar.setTint(hc.color); u.holdStar.setAlpha(1); }
else { u.holdStar.setTint(0xcccccc); u.holdStar.setAlpha(0.55); }
u.holdLbl.setText('星 '+(out>=0?'+':'')+out+' 見込み');
// ボーダー表示は1数値に集約 (UX差分#8): 次のボーダーまでの残りだけを出す (ティックは維持)
const nextB = G.monthPoints<b.b1? b.b1 : G.monthPoints<b.b2? b.b2 : G.monthPoints<b.b3? b.b3 : null;
u.meterBandLbl.setText('今月 '+G.monthPoints+'pt　'+(nextB? '次のボーダーまで あと'+(nextB-G.monthPoints)+'pt' : '星+2 確定圏'));
}
drawMeterTicks(b){
const u=this.ui, mm=G?meterMax():50;
u.meterTicks.clear(); u.meterTicks.lineStyle(3,0x0d0d12,0.85);
[b.b1,b.b2,b.b3].forEach(v=>{ const x=58+556*clamp(v/mm,0,1); u.meterTicks.lineBetween(x,306,x,338); });
}
animateMeterTicks(from,to,dur,done){
const t0=Date.now();
const ev=this.time.addEvent({delay:30,loop:true,callback:()=>{
const k=clamp((Date.now()-t0)/dur,0,1);
const cur={ b1:from.b1+(to.b1-from.b1)*k, b2:from.b2+(to.b2-from.b2)*k, b3:from.b3+(to.b3-from.b3)*k };
const mm=meterMax(), u=this.ui;
u.meterTicks.clear(); u.meterTicks.lineStyle(3,0x0d0d12,0.85);
[cur.b1,cur.b2,cur.b3].forEach(v=>{ const x=58+556*clamp(v/mm,0,1); u.meterTicks.lineBetween(x,306,x,338); });
if(k>=1){ ev.remove(); this.drawMeterTicks(to); if(done) done(); }
}});
}
refreshAbilities(){
const names=TYPES[G.typeKey].abilities, u=this.ui;
u.rows.forEach(r=>r.destroy()); u.rows=[];
names.forEach((name,i)=>{
const y=592+i*80, v=G.vals[i];
const c=this.add.container(0,0).setDepth(4);
const tags=[]; if(i===G.strong)tags.push('◎'); if(i===G.weak)tags.push('△'); if(specMul(i)>1)tags.push('特');
const nm=this.txt(48,y,name+(tags.length?' '+tags.join(''):''),35,SPEC.COLOR_PAPER_CSS);
const gr=this.txt(306,y,gradeOf(v),44,gradeColor(v),{fontStyle:'bold'});
const val=this.txt(362,y,String(v),54,SPEC.COLOR_PAPER_CSS,{fontFamily:"'Courier New',monospace",fontStyle:'bold'});
const reelG=this.add.graphics();
this.drawSlash(reelG,492,y+2,252,58,14,0x0d0d12,2,0x3a2f4d);
const reel=this.txt(618,y+6,'―',40,'#8f86a3').setOrigin(0.5,0);
c.add([nm,gr,val,reelG,reel]); u.rows.push(c);
c.reel=reel; c.reelG=reelG; c.valTxt=val; c.grTxt=gr; c.rowY=y;
});
}
clearArea(){ this.ui.area.removeAll(true); }
wipe(midFn){
if(this._wiping){ if(midFn) midFn(); return; }
this._wiping=true;
const band=this.add.rectangle(-420,H/2,340,2600,SPEC.COLOR_MAIN).setRotation(-0.14).setDepth(70);
const edge=this.add.rectangle(-640,H/2,70,2600,SPEC.COLOR_PAPER).setRotation(-0.14).setDepth(70);
let midDone=false;
this.tweens.add({targets:[band,edge],x:'+=1900',duration:480,ease:'Cubic.easeInOut',
onUpdate:()=>{ if(!midDone && band.x> W/2-200){ midDone=true; if(midFn) midFn(); } },
onComplete:()=>{ band.destroy(); edge.destroy(); this._wiping=false; }});
}
button(x,y,w,h,label,opts={}){
const color=opts.color==null?SPEC.COLOR_MAIN:opts.color;
const cont=this.add.container(x,y);
const sh=this.add.graphics(); sh.fillStyle(0x000000,0.6); sh.fillPoints(this.slashPts(-w/2+10,-h/2+10,w,h,22),true);
const g=this.add.graphics(); const pts=this.drawSlash(g,-w/2,-h/2,w,h,22, opts.disabled?0x4a4453:color, opts.stroke?3:0, SPEC.COLOR_PAPER);
const lines=label.split('\n');
const t=this.txt(0, lines.length>1? -30: -24, lines[0], opts.fontSize||42, opts.textColor||SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5,0);
cont.add([sh,g,t]);
if(lines.length>1){ const t2=this.txt(0,26,lines[1],opts.subSize||27,opts.textColor||SPEC.COLOR_PAPER_CSS).setOrigin(0.5,0); cont.add(t2); }
if(!opts.disabled){
g.setInteractive(new Phaser.Geom.Polygon(pts), Phaser.Geom.Polygon.Contains);
g.on('pointerdown',()=>{ Snd.ensure(); Snd.press();
this.tweens.add({targets:cont,scale:0.93,duration:70,ease:'Quad.easeOut',yoyo:true,hold:0,onComplete:()=>{ cont.setScale(1); }});
this.tweens.add({targets:cont,scale:1,duration:200,ease:'Back.easeOut',delay:75});
if(opts.onTap) opts.onTap();
});
}
this.ui.area.add(cont);
return cont;
}
showWord(str,opts={}){
const w=this.ui.word;
const len=[...str].length;
const size = opts.size || (len<=2? 320: len<=3? 175: len<=5? 120: 84);
w.setFontSize(size); w.setText(str);
w.setStroke('#0d0d12', Math.round(size*VISUAL.font.strokeRatioHuge));
w.setColor(opts.color||SPEC.COLOR_PAPER_CSS);
w.setRotation(Phaser.Math.DegToRad(opts.tilt!=null?opts.tilt:VISUAL.font.tiltHugeDeg));
const hold=opts.holdMs!=null?opts.holdMs:600;
const AN=SPEC.MOTION.ANTICIPATION_WORD, OV=SPEC.MOTION.OVERSHOOT_HIT;
w.setAlpha(0.9); w.setScale(AN.scale); // 予備動作: 60ms 膨らんでから叩きつける (P8)
this.time.delayedCall(AN.ms,()=>{
w.setAlpha(1); w.setScale(OV.from);
this.tweens.add({targets:w,scale:OV.over,duration:VISUAL.slam.slamMs,ease:VISUAL.slam.ease}); // 2.6→0.96 (行き過ぎ4%)
this.tweens.add({targets:w,scale:1,duration:OV.settleMs,delay:VISUAL.slam.slamMs,ease:'Quart.easeOut'});
});
this.tweens.add({targets:w,alpha:0,delay:AN.ms+VISUAL.slam.slamMs+hold,duration:VISUAL.colorTransition.glowDecayMs*0.5});
if(opts.shake!==false) this.cameras.main.shake(VISUAL.slam.shakeMs, VISUAL.slam.shakePx/780);
}
burst(x,y,count,tint,speedMul=1){
const em=this.add.particles(x,y,'dot',{ speed:{min:VISUAL.particles.speed.min,max:VISUAL.particles.speed.max*speedMul}, lifespan:VISUAL.particles.lifespanMs, quantity:0, emitting:false, tint:tint, scale:{start:1,end:0}}).setDepth(45);
em.explode(count,x,y);
this.time.delayedCall(1300,()=>em.destroy());
}
ring(x,y,radius,color,delay=0){
const c=this.add.circle(x,y,10).setStrokeStyle(6,color,0.9).setDepth(44).setAlpha(0);
this.time.delayedCall(delay,()=>{ c.setAlpha(0.9);
this.tweens.add({targets:c,radius:radius,alpha:0,duration:VISUAL.rings.expandMs,ease:'Cubic.easeOut',onUpdate:()=>{ c.setRadius(c.radius); },onComplete:()=>c.destroy()});
});
}
flashWhite(alpha,dur){
this.ui.flash.setAlpha(alpha||SPEC.FLASH_ALPHA.white);
this.tweens.add({targets:this.ui.flash,alpha:0,duration:dur||SPEC.T.FLASH_WHITE_MS,ease:'Quad.easeOut'});
}
edgeFlash(color,blinks){
const L=this.ui.edgeL,R=this.ui.edgeR; L.fillColor=color; R.fillColor=color;
let n=0; const ev=this.time.addEvent({delay:VISUAL.intensity.edgeFlash.blinkMs,repeat:(blinks||VISUAL.intensity.edgeFlash.blinks)*2-1,callback:()=>{ const on=(n++%2===0); L.setAlpha(on?0.85:0); R.setAlpha(on?0.85:0); }});
this.time.delayedCall(VISUAL.intensity.edgeFlash.blinkMs*(blinks||2)*2+40,()=>{ ev.remove(); L.setAlpha(0); R.setAlpha(0); });
}
}

// ---------- 画面遷移 (GameScene の続きとして prototype に足す) ----------
Object.assign(GameScene.prototype, {
showTitle(){
G=null; this.clearArea();
this.ui.month.setText(''); this.ui.status.setText(''); this.ui.status2.setText('');
this.ui.rows.forEach(r=>r.destroy()); this.ui.rows=[];
this.ui.meterRank.setText(''); this.ui.meterRank.setColor('#0d0d12');
this.ui.meterBar.width=4; this.ui.meterBandLbl.setText('');
this.ui.holdStar.setTint(0xcccccc); this.ui.holdStar.setAlpha(0.55); this.ui.holdLbl.setText('星 見込み');
this.ui.starTab.clear(); this.ui.starTabTxt.setText('');
const desc=this.add.text(W/2,1330,'同年デビュー 120,000人の1人。\n1タップ=1ヶ月、12ヶ月で人生が決まる。\n才能を配って、スタークラスSを目指せ。',{fontFamily:VISUAL.font.family,fontSize:'31px',color:SPEC.COLOR_PAPER_CSS,align:'center',resolution:2,lineSpacing:10}).setOrigin(0.5);
const q=this.txt(W/2,1470,'どちらの型で生きる？',28,'#b9aec4').setOrigin(0.5);
this.ui.area.add([desc,q]);
const inh=loadInherit();
if(inh>0){ const it=this.txt(W/2,1246,'継承ポイント +'+inh+'（割り振りプールに加算中）',27,SPEC.COLOR_GOLD_CSS,{fontStyle:'bold'}).setOrigin(0.5); this.ui.area.add(it); }
const sv=loadRunSave();
if(sv && !sv.finished && sv.month<12){ this.button(W/2,1180,420,84,'つづきから（'+(sv.month+1)+'ヶ月目）',{color:0x4dd8e6, textColor:'#0d0d12', fontSize:32, onTap:()=>location.reload()}); }
this.button(196,1580,330,120,'実況型\n6能力', {color:SPEC.COLOR_MAIN, onTap:()=>this.showAlloc('talk'), fontSize:44});
this.button(584,1580,330,120,'歌型\n5能力', {color:0x4dd8e6, textColor:'#0d0d12', onTap:()=>this.showAlloc('song'), fontSize:44});
},
// ---- 才能割り振り (パワプロ初期能力決定 × ウマ娘因子) ----
showAlloc(typeKey){
if(this._remainBlink){ this._remainBlink.stop(); this._remainBlink=null; }
this.pendingType=typeKey;
const n=TYPES[typeKey].abilities.length, pool=allocPool();
this.alloc=randomAlloc(n,0).map(()=>0); // ゼロから配る
this.allocPoolTotal=pool;
this.clearArea();
// T2: 型選択→割り振りはスライド (左→右 280ms、収束・標準)
this.ui.area.setX(120); this.ui.area.setAlpha(0);
this.tweens.add({targets:this.ui.area,x:0,alpha:1,duration:SPEC.TRANS.SLIDE_MS,ease:SPEC.MOTION.EASE_OUT_STD.phaser});
this.ui.rows.forEach(r=>r.destroy()); this.ui.rows=[];
const panel=this.add.graphics().setDepth(9);
panel.fillStyle(SPEC.COLOR_MAIN,0.9); panel.fillPoints(this.slashPts(26,526,748,1150,30),true);
this.drawSlash(panel,16,516,748,1150,30,0x17101f,4,SPEC.COLOR_PAPER);
this.ui.area.add(panel);
const head=this.txt(44,540,'TALENT / 才能割り振り',40,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'});
const sub=this.txt(44,600,TYPES[typeKey].label+' の能力に合計 '+pool+' 点を配る（1能力 0〜'+window.STAR_CONFIG.alloc.maxPerAbility+'）',26,'#b9aec4');
const inh=loadInherit();
const inhTxt= inh>0? this.txt(44,636,'基本12点 + 継承'+inh+'点 = '+pool+'点',25,SPEC.COLOR_GOLD_CSS) : this.txt(44,636,'初期値=配分×2 / 成長倍率=1+0.10×配分',25,'#b9aec4');
this.ui.allocRemain=this.txt(W-48,544,'',44,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setOrigin(1,0);
this.ui.area.add([head,sub,inhTxt,this.ui.allocRemain]);
this.allocRows=[];
TYPES[typeKey].abilities.forEach((name,i)=>{
const y=700+i*104;
const nm=this.txt(48,y,name,37,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'});
const ef=this.txt(48,y+48,'',25,'#b9aec4');
const num=this.txt(596,y+6,'0',58,SPEC.COLOR_PAPER_CSS,{fontFamily:"'Courier New',monospace",fontStyle:'bold'}).setOrigin(0.5,0);
this.ui.area.add([nm,ef,num]);
this.allocRows.push({ef,num});
const mkBtn=(x,label,fn)=>{
const cont=this.add.container(x,y+34);
const g=this.add.graphics(); const pts=this.drawSlash(g,-48,-48,UX.TARGET_MIN_PX,UX.TARGET_MIN_PX,16,0x2a2140,3,SPEC.COLOR_PAPER);
const t=this.txt(0,-30,label,52,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5,0);
cont.add([g,t]); this.ui.area.add(cont);
g.setInteractive(new Phaser.Geom.Polygon(pts), Phaser.Geom.Polygon.Contains);
let holdTimer=null, repeatEv=null;
const stopHold=()=>{ if(holdTimer){ holdTimer.remove(); holdTimer=null; } if(repeatEv){ repeatEv.remove(); repeatEv=null; } };
g.on('pointerdown',()=>{ Snd.ensure(); Snd.press();
// 押下アニメーションは全ボタン共通 (UX PRESS: 0.93 / 70ms / 復帰200ms)
this.tweens.add({targets:cont,scale:UX.PRESS.scale,duration:UX.PRESS.downMs,ease:UX.PRESS.easeDown,yoyo:true,hold:0,onComplete:()=>cont.setScale(1)});
this.tweens.add({targets:cont,scale:1,duration:UX.PRESS.upMs,ease:UX.PRESS.easeUp,delay:UX.PRESS.downMs+5});
fn();
// 長押しリピート (UX: 400ms後から90ms間隔)
stopHold();
holdTimer=this.time.delayedCall(UX.LONGPRESS.delayMs,()=>{ repeatEv=this.time.addEvent({delay:UX.LONGPRESS.repeatMs,loop:true,callback:()=>{ fn(); }}); });
});
g.on('pointerup',stopHold); g.on('pointerout',stopHold);
};
mkBtn(478,'−',()=>{ if(this.alloc[i]>0){ this.alloc[i]--; this.refreshAlloc(); } });
mkBtn(714,'＋',()=>{ if(this.alloc[i]<window.STAR_CONFIG.alloc.maxPerAbility && this.allocRemaining()>0){ this.alloc[i]++; this.refreshAlloc(); } });
});
this.allocDecideBtn=this.button(595,1600,320,110,'デビューする',{color:SPEC.COLOR_MAIN, fontSize:40, onTap:()=>{ if(this.allocRemaining()===0) this.startLife(this.pendingType); }});
this.button(142,1600,190,110,'おまかせ',{color:0x4dd8e6, textColor:'#0d0d12', fontSize:34, onTap:()=>{ this.alloc=randomAlloc(n,this.allocPoolTotal); this.refreshAlloc(); }});
this.button(348,1600,160,110,'リセット',{color:0x3a2f4d, fontSize:34, onTap:()=>{ this.alloc=this.alloc.map(()=>0); this.refreshAlloc(); }});
this.button(150,1480,190,84,'型を選び直す',{color:0x3a2f4d, fontSize:28, onTap:()=>this.showTitle()});
this.refreshAlloc();
},
allocRemaining(){ return this.allocPoolTotal - this.alloc.reduce((a,b)=>a+b,0); },
refreshAlloc(){
const A=window.STAR_CONFIG.alloc;
this.ui.allocRemain.setText('残り '+this.allocRemaining());
this.ui.allocRemain.setColor(this.allocRemaining()===0? SPEC.COLOR_GOLD_CSS : SPEC.COLOR_MAIN_CSS);
// 配り切っていない間は「残り○点」を 600ms 周期で点滅させる (UX差分#15)
if(this._remainBlink){ this._remainBlink.stop(); this._remainBlink=null; this.ui.allocRemain.setAlpha(1); }
if(this.allocRemaining()>0){ this._remainBlink=this.tweens.add({targets:this.ui.allocRemain,alpha:0.3,duration:UX.DISABLED_BLINK_MS/2,yoyo:true,repeat:-1,ease:'Sine.easeInOut'}); }
this.allocRows.forEach((r,i)=>{
const a=this.alloc[i];
r.num.setText(String(a));
r.ef.setText('初期 +'+(a*A.initMul)+'　成長 +'+Math.round(a*A.growthPerPoint*100)+'%');
});
if(this.allocDecideBtn){ const dis=this.allocRemaining()!==0;
// 決定ボタンの見た目だけ更新 (操作可否は onTap 側でも判定)
this.allocDecideBtn.setAlpha(dis?0.45:1);
}
},
startLife(typeKey){
if(this._remainBlink){ this._remainBlink.stop(); this._remainBlink=null; }
const lifeNo=(G?G.lifeNo:0)+1;
G=newLife(lifeNo, typeKey, this.alloc||randomAlloc(TYPES[typeKey].abilities.length, allocPool()));
this.logLines=[];
this.wipe(()=>{});
this.refreshAbilities(); this.refreshHeader();
this.log(TYPES[typeKey].label+'でデビュー。素質は…結果が出るまで分からない。');
this.monthStart();
},
monthStart(restored){
if(G.month>=12){ this.terminal(); return; }
this.busy=false; this.clearArea(); this._forkConfirm=null;
G.monthPoints=0; G.borders=rollBorders(); G.holdColor=null; G.venue=null;
// 保留変化: 月初に active を抽選 (色はスピン後の見込み帯で決まる)
G.holdActive = Math.random() < YC.holdChangeImpl.activeRatePerMonth;
this.refreshHeader();
// 分かれ道の遅延開示 (選んでから2ヶ月後に数値差が見えてくる)
if(G.month===7 && G.agency!==null && !G.forkShown){ G.forkShown=true;
this.log(G.agency? '事務所の効果が見えてきた（伸び×1.20）' : '個人勢の耐性が効いている（荒れ半減）', '#4dd8e6'); }
if(G.month>0 && Math.random()<0.18){
G.boostNext=true; G.monthPoints+=4;
this.log('応援ギフト集中！ +4pt / 伸び×1.6','#ffc93c');
this.refreshHeader();
}
this.planBetrayal();
if(G.month===0 && !restored) this.showWord('1ヶ月目',{holdMs:350,size:120}); // T3: 人生の開始は帯+月表示
if(G.month===CONTENT.forkMonth) this.showFork();
else if(isVenueMonth(G.month)) this.showVenueChoice();
else this.showNormalMonth();
this.addTitleButton();
saveRun();
},
// 裏切りの抽選 (月初に計画し月末に解決。前月に起きたら半減、個人勢は小が半減)
planBetrayal(){
G.betrayalPlan=null;
if(!G || G.month<1) return;
const B=CONTENT.betrayal, half=G.betrayalLastMonth? 0.5: 1;
if(Math.random() < B.smallRate*half*(G.agency===false? 0.5: 1)) G.betrayalPlan='small';
if(G.month>=B.midFromMonth && Math.random() < B.midRate*half) G.betrayalPlan='mid';
if(G.betrayalPlan==='mid' && Math.random() < B.foreshadowRate) this.log(CONTENT.foreshadowLine,'#ff8fa8');
},
showVenueChoice(){
const all=TYPES[G.typeKey].venues;
let pool=all.filter(v=>!G.usedVenues.includes(v.name));
if(pool.length<2) pool=all.slice(); // プール枯渇時のみ再出可
const picks=[]; const pp=pool.slice();
while(picks.length<2 && pp.length) picks.push(pp.splice(rnd(0,pp.length-1),1)[0]);
while(picks.length<2) picks.push(all[rnd(0,all.length-1)]);
G.venueChoices=picks;
const p=this.txt(W/2,1306,'今月の舞台を選ぶ（主能力が判定に効く）',29,'#b9aec4').setOrigin(0.5);
this.ui.area.add(p);
picks.forEach((v,i)=>{
const x=200+i*380;
this.button(x,1446,352,148,v.name+'\n'+v.desc,{color:i?0x4dd8e6:SPEC.COLOR_MAIN, textColor:i?'#0d0d12':SPEC.COLOR_PAPER_CSS, fontSize:37, subSize:26, onTap:()=>this.chooseVenue(v)});
});
},
showNormalMonth(){
const ev=CONTENT.normalEvents[rnd(0,CONTENT.normalEvents.length-1)];
const p=this.txt(W/2,1330,ev,30,'#b9aec4').setOrigin(0.5);
this.ui.area.add(p);
this.showSpinButton();
},
showSpinButton(){
this.button(W/2,1480,480,130,'1ヶ月を回す',{color:SPEC.COLOR_MAIN, fontSize:48, glow:true, onTap:()=>this.spin()});
},
addTitleButton(){
this.button(104,1628,168,64,'タイトルへ',{color:0x3a2f4d, fontSize:24, onTap:()=>{ saveRun(); this.showTitle(); }});
},
// 6ヶ月目: 中間審査 + 分かれ道 (重い選択は1回だけ・2段階確定)
showFork(){
const head=this.txt(W/2,1296,'― 6ヶ月目 中間審査 ―',34,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setOrigin(0.5); this.ui.area.add(head);
const cls=window.STAR_CONFIG.classes[G.cls];
const fanLine=CONTENT.fansRegular.map(nm=>{ const lv=G.fanLove[nm]||0; const b= lv>=CONTENT.fanLove.badgeVeteran?2: lv>=CONTENT.fanLove.badgeRegular?1:0; return nm+'（'+CONTENT.badges[b]+'）'; }).join(' ');
const lines=[
'現在: '+cls.name+' ★×'+G.stars+' / 順位 '+fmt(currentRank())+'位 / フォロワー '+fmt(G.followers)+'人',
'ライバル: '+G.rivals.map(r=>r.name+' '+fmt(r.followers)).join(' / '),
'常連: '+fanLine,
'分かれ道: どちらで残り半年を戦う？'
];
lines.forEach((s,i)=>{ const t=this.txt(W/2,1346+i*36,s,25,'#cfc4d8').setOrigin(0.5); this.ui.area.add(t); this.fitText(t, W-56); });
let sel=null; const btns=[];
const mk=(x,label,desc,val)=>{
const b=this.button(x,1530,352,120,label+'\n'+desc,{fontSize:32, subSize:24, color:0x3a2f4d, onTap:()=>{
sel=val; btns.forEach(bb=>bb.setAlpha(0.55)); b.setAlpha(1);
if(!this._forkConfirm){ this._forkConfirm=this.button(W/2,1642,320,72,'これでいく',{color:SPEC.COLOR_MAIN, fontSize:32, onTap:()=>{
if(sel===null) return; G.agency=sel;
this.log(sel? '事務所と契約（伸び×1.20・舞台は厳しく）' : '個人勢でいく（伸びは並・荒れに強い）','#ffc93c');
this.clearArea(); this.refreshHeader(); this.showSpinButton(); this.addTitleButton();
}}); }
}});
btns.push(b); return b;
};
mk(200,'事務所に入る','伸び×1.20／舞台は厳しく',true);
mk(580,'個人勢でいく','伸びは並／荒れに強い',false);
},
chooseVenue(v){
if(this.busy) return;
G.venue=v; G.usedVenues.push(v.name); this.clearArea();
const p=this.txt(W/2,1330,'舞台: '+v.name+'（'+v.desc+'）',32,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5);
this.ui.area.add(p);
this.showSpinButton();
},
// ---------- スピン本体 ----------
spin(){
if(this.busy) return; this.busy=true; this.seqStart=Date.now(); Snd.ensure(); this.clearArea();
const n=G.vals.length, m=G.month;
let rushEvent=null;
if(G.rush>0){ if(Math.random()<0.60 && G.rush<4){ G.rush++; rushEvent='keep'; } else { G.rush=0; rushEvent='end'; } }
else if(Math.random()*100 < RUSH_IN[m][G.gtype]){ G.rush=1; rushEvent='in'; }
const inRush=G.rush>0; if(inRush) G.rushMonths++;
const boost=G.boostNext; G.boostNext=false;
const freeze = Math.random() < YC.freezeRatePerLife;
const tiers=[], gains=[];
for(let i=0;i<n;i++){
let mm=TAL_M[G.talent]*STAGE[m]*(inRush?1.6:1)*(boost?1.6:1)*(i===G.strong?1.25:i===G.weak?0.8:1)*(G.vals[i]>=85?0.6:G.vals[i]>=70?0.8:1)*(1+window.STAR_CONFIG.alloc.growthPerPoint*G.alloc[i])*specMul(i)*(G.agency && m>=CONTENT.forkMonth? CONTENT.fork.agencyMul: 1);
mm=Math.min(mm, TAL_M[G.talent]*2.0);
const w=BASE.map((b,k)=>b*Math.pow(mm,k));
const t=pickW(w); tiers.push(t);
gains.push(t===0?0:LO[t]+Math.floor(Math.random()*(HI[t]-LO[t]+1)));
}
if(freeze){ for(let i=0;i<n;i++){ tiers[i]=6; gains[i]=15; } G.freezeSeen=true; }
let reviveIdx=-1; const shown=gains.slice();
if(!freeze && tiers.includes(6) && Math.random()<YC.reviveRateWhenRainbowMonth){
const idxs=tiers.map((t,i)=>t===6?i:-1).filter(i=>i>=0);
reviveIdx=idxs[rnd(0,idxs.length-1)]; shown[reviveIdx]=0;
}
const shownTiers=tiers.map((t,i)=> i===reviveIdx?0:t);
const bestShown=Math.max(...shownTiers);
if(bestShown>G.bestTierSeen) G.bestTierSeen=bestShown;
if(bestShown>=6 && G.venue) G.bestRainbowVenue=G.venue.name;
G.lastBestShown=bestShown;
G.monthLegendary = freeze || reviveIdx>=0;
const yoko=yokokuLevel(bestShown);
const goldPlus = bestShown>=5;
G.lastSpin={tiers,gains,shown,reviveIdx,freeze};
const bloom=!freeze && tiers.every(t=>t>=4); if(bloom) G.bloomSeen=true;
// パチスロ予告の抽選 (結果は変えない。演出だけを決める)
const suStage = freeze? 0 : sampleSUStage(goldPlus, yoko, G.typeKey); // フリーズ時は専用シーケンスが予告を兼ねる
const crowd = !freeze && yoko>=5 && Math.random()<YC.crowdRateWhenGoldYokoku;
const cutinRoll = Math.random();
const cutin = !freeze && (goldPlus? cutinRoll<YC.cutinSampling.whenGoldPlus : cutinRoll<YC.cutinSampling.whenNot);
const cutinRed = cutin && Math.random() < (goldPlus? YC.cutinSampling.redTelopWhenGoldPlus : YC.cutinSampling.redTelopWhenNot);
const gekiatsu = !freeze && (goldPlus? Math.random()<YC.gekiatsuSampling.whenGoldPlus : Math.random()<YC.gekiatsuSampling.whenNot);
const btnGrade = yoko>=6? 'bigChance' : yoko>=5? 'chance' : yoko>=4? 'normal' : null;
const chanceBtn = !freeze && btnGrade && Math.random() < YC.chanceButton[btnGrade].appearanceRate;
G.yokokuPlan={suStage,crowd,cutin,cutinRed,gekiatsu,chanceBtn,btnGrade,yoko};
{ // VENUE_BUDGET_MS の実装参照化 (UX差分#17): 見積りが予算超過なら群→カットインの順に間引く
const plan=G.yokokuPlan;
let est = 3200 + suStage*VISUAL.su.stepIntervalMs
+ (plan.cutin? VISUAL.cutin.timeMs+VISUAL.cutin.slideMs+180: 0)
+ (plan.chanceBtn? VISUAL.chanceButton.windowMs+300: 0)
+ (plan.crowd? VISUAL.crowd.traverseMs+500: 0)
+ (plan.gekiatsu? 1700: 0);
while(est>SPEC.T.VENUE_BUDGET_MS){
if(plan.crowd){ plan.crowd=false; est-=VISUAL.crowd.traverseMs+500; }
else if(plan.cutin){ plan.cutin=false; est-=VISUAL.cutin.timeMs+VISUAL.cutin.slideMs+180; }
else break;
}
}

const begin=()=>{
if(rushEvent==='in'){ Snd.rushIn(); this.showWord('バズ期RUSH',{holdMs:SPEC.T.RUSH_WORD.inMs-300,color:'#ffe14a'}); this.log('バズ期RUSH突入！ 金と虹が出やすくなる','#ffc93c'); }
if(rushEvent==='keep') this.log('バズ期RUSH継続（継続率60%）','#ffc93c');
if(rushEvent==='end') this.log('バズ期RUSH終了');
this.refreshHeader();
this.presentYokoku(yoko, ()=>this.stopReels(tiers,shown,reviveIdx,freeze,bloom));
};
if(freeze){ this.freezeSeq(begin); } else begin();
},
// 色予告 + SU + (群/カットイン/チャンスボタン) の提示。終わったら done()
presentYokoku(yoko, done){
const plan=G.yokokuPlan;
let wait = yoko>=4? SPEC.T.YOKOKU_WAIT_HIGH : SPEC.T.YOKOKU_WAIT_LOW;
if(yoko>0){
Snd.yokoku(yoko);
if(yoko===6){ this.flashFrameRainbow(); }
else { this.flashFrame(TIER_COLORS[yoko]); }
if(yoko>=4) this.log((yoko===5?'金':'赤')+'予告！ …でも確定ではない','#ffc93c');
if(yoko>=5) this.flashWhite(SPEC.FLASH_ALPHA.gold, 220);
}
if(plan.gekiatsu){ this.showPatternBand(); this.log('ネオンピンクの柄…激アツの気配！','#ff2e9a'); wait=Math.max(wait,700); }
const steps=[];
steps.push(cb=>this.time.delayedCall(wait,cb));
if(plan.suStage>0) steps.push(cb=>this.playSU(plan.suStage, yoko, cb));
if(plan.cutin) steps.push(cb=>this.playCutin(plan.cutinRed, cb));
if(plan.chanceBtn) steps.push(cb=>this.playChanceButton(plan.btnGrade, cb));
if(plan.crowd) this.playCrowd(yoko>=6);
let i=0; const next=()=>{ if(i>=steps.length){ done(); return; } steps[i++](next); };
next();
},
flashFrame(color){
let n=0; const ev=this.time.addEvent({delay:160,repeat:3,callback:()=>{
const on=(n++%2===0);
this.ui.frameG.clear();
if(on){ const pts=this.slashPts(16,516,748,566,30); this.ui.frameG.lineStyle(7,color,0.95); this.ui.frameG.strokePoints(pts,true); }
}});
this.time.delayedCall(160*4+80,()=>{ ev.remove(); this.ui.frameG.clear(); });
},
flashFrameRainbow(){
let i=0; const ev=this.time.addEvent({delay:110,repeat:10,callback:()=>{
this.ui.frameG.clear(); const pts=this.slashPts(16,516,748,566,30);
this.ui.frameG.lineStyle(7,RAINBOW[i++%RAINBOW.length],0.95); this.ui.frameG.strokePoints(pts,true);
}});
this.time.delayedCall(1300,()=>{ ev.remove(); this.ui.frameG.clear(); });
},
showPatternBand(){
const band=this.add.image(W/2,806,'pattern').setDisplaySize(W,300).setDepth(38).setAlpha(0);
band.setCrop(0,0,360,300);
this.ui.fx.add(band);
this.tweens.add({targets:band,alpha:0.85,duration:160});
this.tweens.add({targets:band,alpha:0,delay:1500,duration:SPEC.T.GLOW_DECAY_MS,onComplete:()=>band.destroy()});
},
// SU: 1段につき1チャンネルだけ変える (数→色→サイズ→質感→格)
playSU(stage, yoko, done){
const V=VISUAL.su;
const cont=this.add.container(0,0).setDepth(42); this.ui.fx.add(cont);
const bandG=this.add.graphics(); const star=this.add.image(70,806,'star').setDisplaySize(V.iconSizePx,V.iconSizePx).setTint(0x8f86a3).setAlpha(0.9);
const lbl=this.txt(120,772,'SU',44,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'});
const phrase=this.txt(150,812,'',34,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'});
cont.add([bandG,star,lbl,phrase]);
const phrases=['','','兆しが見える','ざわつく空気','熱を帯びてきた','全てが噛み合う'];
let step=0;
const drawBand=(widthRatio,color,glow)=>{
bandG.clear();
const bw=W*widthRatio, bh=V.bandHeightPx;
if(glow) VISUAL.glow.gold.forEach(L=>{ bandG.fillStyle(color,0.16); bandG.fillPoints(this.slashPts(-L,806-bh/2-L,bw+L*2,bh+L*2,20),true); });
bandG.fillStyle(0x0d0d12,0.88); bandG.fillPoints(this.slashPts(0,806-bh/2,bw,bh,20),true);
bandG.lineStyle(4,color,1); bandG.strokePoints(this.slashPts(0,806-bh/2,bw,bh,20),true);
};
const advance=()=>{
step++;
if(step>stage){ this.tweens.add({targets:cont,alpha:0,delay:260,duration:200,onComplete:()=>{ cont.destroy(); done(); }}); return; }
Snd.tick();
if(step>=4) vib(SPEC.VIB.SU_UP);
if(step===1){ star.setTint(0xf5f2ea); star.setScale(0.9); this.tweens.add({targets:star,scale:1.15,duration:150,yoyo:true}); lbl.setText('SU1'); drawBand(VISUAL.occupancy.icon,0xf5f2ea,false); }
if(step===2){ star.setTint(0x2fdc80); lbl.setText('SU2'); drawBand(VISUAL.occupancy.icon,0x2fdc80,false); }
if(step===3){ lbl.setText('SU3'); phrase.setText(phrases[3]); drawBand(VISUAL.occupancy.cutS,0xff3b52,false); }
if(step===4){ star.setTint(0xff3b52); lbl.setText('SU4'); phrase.setText(phrases[4]); drawBand(VISUAL.occupancy.cutL,0xff3b52,true); }
if(step===5){ lbl.setText('SU5'); phrase.setText(phrases[5]);
// 全画面化は暗転を経由する
this.ui.dark.setAlpha(0.85);
this.time.delayedCall(VISUAL.occupancy.fullViaBlackoutMs,()=>{ this.tweens.add({targets:this.ui.dark,alpha:0,duration:200}); });
if(yoko>=6){ let k=0; const ev=this.time.addEvent({delay:100,repeat:7,callback:()=>{ drawBand(1.0,RAINBOW[k++%RAINBOW.length],true); }}); }
else { const pat=this.add.image(W/2,806,'pattern').setDisplaySize(W,220).setAlpha(0.5); cont.addAt(pat,0); drawBand(1.0,SPEC.COLOR_MAIN,true); }
star.setTint(yoko>=6? 0xffe14a : SPEC.COLOR_MAIN);
}
this.time.delayedCall(V.stepIntervalMs,advance);
};
advance();
},
// 次回予告風カットイン: 大きな文字が斜めに切り込む
playCutin(red, done){
const V=VISUAL.cutin;
const cont=this.add.container(0,0).setDepth(43); this.ui.fx.add(cont);
const bh=H*V.bandHeightRatio;
const g=this.add.graphics();
g.fillStyle(red?0xff3b52:0x0d0d12,0.96); g.fillPoints(this.slashPts(-40,806-bh/2,W+80,bh,40),true);
g.lineStyle(4,SPEC.COLOR_PAPER,1); g.strokePoints(this.slashPts(-40,806-bh/2,W+80,bh,40),true);
const mainTxt = G.venue? G.venue.name : '運命の1ヶ月';
const t=this.txt(W/2,770,mainTxt,66,SPEC.COLOR_PAPER_CSS,{fontFamily:VISUAL.font.familyMincho,fontStyle:'bold'}).setOrigin(0.5);
t.setRotation(Phaser.Math.DegToRad(VISUAL.font.tiltBandDeg));
const sub=this.txt(W/2,856, red? '― 次回予告・赤 ―' : '― 次回予告 ―',30, red? SPEC.COLOR_PAPER_CSS : SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setOrigin(0.5);
cont.add([g,t,sub]);
cont.setX(-W);
Snd.gold();
this.tweens.add({targets:cont,x:0,duration:V.slideMs,ease:'Cubic.easeOut'});
this.cameras.main.shake(VISUAL.shake.xl.ms, VISUAL.shake.xl.ampPx/780);
this.time.delayedCall(V.timeMs,()=>{ this.tweens.add({targets:cont,x:W,duration:180,ease:'Cubic.easeIn',onComplete:()=>{ cont.destroy(); done(); }}); });
},
// 群予告: コメントが下→上へ画面を埋める
playCrowd(golden){
const V=VISUAL.crowd;
const count=Math.round(rnd(V.count[0],V.count[1]) * (golden? V.goldCountMul:1));
for(let i=0;i<count;i++){
const word=CROWD_WORDS[rnd(0,CROWD_WORDS.length-1)];
const isGold=golden && Math.random()<0.3;
const t=this.txt(rnd(20,W-140), H+rnd(0,300), word, V.itemFontPx, isGold? SPEC.COLOR_GOLD_CSS : (Math.random()<0.4? SPEC.COLOR_MAIN_CSS : SPEC.COLOR_PAPER_CSS),{fontStyle:'bold'});
t.setBackgroundColor('rgba(13,13,18,0.65)'); t.setPadding(10,4,10,4);
this.ui.fx.add(t);
this.tweens.add({targets:t,y:-80,duration:V.traverseMs*(0.85+Math.random()*0.3),delay:Math.random()*500,ease:'Linear',onComplete:()=>t.destroy()});
}
},
// チャンスボタン: 押しても結果は変わらない (パチスロの約束)。演出だけ1段盛れる
playChanceButton(grade, done){
const V=VISUAL.chanceButton;
this.skipLocked=true; // ボタン表示中はスキップで飛ばさない
const cont=this.add.container(W/2,1150).setDepth(55);
const g=this.add.graphics();
VISUAL.glow.gold.forEach(L=>{ g.fillStyle(SPEC.COLOR_MAIN,0.15); g.fillPoints(this.slashPts(-V.sizePx/2-L,-75-L,V.sizePx+L*2,150+L*2,24),true); });
const pts=this.drawSlash(g,-V.sizePx/2,-75,V.sizePx,150,24,SPEC.COLOR_MAIN,4,SPEC.COLOR_PAPER);
const t=this.txt(0,-44, grade==='bigChance'? '押せ！！' : '押せ！', V.fontPx, SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5,0);
cont.add([g,t]);
const pulse=this.tweens.add({targets:cont,scale:1.06,duration:V.pulseMs,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
let resolved=false;
const finish=(pressed)=>{
if(resolved) return; resolved=true; this.skipLocked=false; pulse.stop();
if(pressed){ vib(SPEC.VIB.BUTTON);
if(Math.random()<YC.chanceButton.pressBoostRate){ // 演出専用パラメータ (当否に関与しない)
this.flashWhite(0.5,200); this.burst(W/2,806,40,GOLDS); Snd.gold();
this.showWord('熱い！',{holdMs:300,size:110});
}
}
this.tweens.add({targets:cont,alpha:0,scale:0.8,duration:160,onComplete:()=>{ cont.destroy(); done(); }});
};
g.setInteractive(new Phaser.Geom.Polygon(pts), Phaser.Geom.Polygon.Contains);
g.on('pointerdown',()=>finish(true));
this.time.delayedCall(V.windowMs,()=>finish(false));
}
});

Object.assign(GameScene.prototype, {
freezeSeq(next){
const F=SPEC.T.FREEZE_SEQ;
// 回転650ms → 電源落ち+黒+停止1700ms (無音) → 爆発 → 余韻2400ms (RE §4.3 / P3)
this.ui.rows.forEach(r=>{ r.reel.setText('+'+rnd(0,20)); });
this.time.delayedCall(F.spinMs,()=>{
Snd.cut(); // 以後、静止部は無音 (信号としての無音はここだけ)
this.skipLocked=true; // スキップ不可区間 (UX SKIP_LOCKED_SLOTS: freeze-still)
this.tweens.add({targets:this.ui.dark,duration:60,alpha:1});
this.time.delayedCall(F.stillMs,()=>{
this.skipLocked=false;
this.ui.dark.setAlpha(0); Snd.boom();
this.flashWhite(SPEC.FLASH_ALPHA.white,260);
this.cameras.main.shake(VISUAL.shake.xl.ms, VISUAL.shake.xl.ampPx/780);
this.showWord('覚醒',{color:'#ffe14a',holdMs:900});
this.burst(W/2,700,VISUAL.particles.burst.rainbow,RAINBOW,1.2);
this.ring(W/2,700,VISUAL.rings.rainbow[0],0xffe14a); this.ring(W/2,700,VISUAL.rings.rainbow[1],0x3dc8ff,110);
this.log('配信停止→伝説の切り抜きで大バズ！ 全能力+15','#ffc93c');
this.time.delayedCall(F.afterglowMs,next);
});
});
},
stopReels(tiers,shown,reviveIdx,freeze,bloom){
const n=tiers.length;
const order=tiers.map((t,i)=>i).sort((a,b)=>tiers[a]-tiers[b]);
let delay=200;
order.forEach((idx,pos)=>{
const t=tiers[idx];
const isReach = t>=5 && pos>=n-2;
const spinDur = isReach? (t===6? SPEC.T.REACH_RAINBOW : SPEC.T.REACH_GOLD) : SPEC.T.REEL_SPIN_CYCLE + pos*40;
const row=this.ui.rows[idx];
const oldGrade=gradeOf(G.vals[idx]);
const iv=this.time.addEvent({delay:isReach? SPEC.T.SPIN_TICK_INTERVAL_REACH : SPEC.T.SPIN_TICK_INTERVAL, loop:true, callback:()=>{
row.reel.setText('+'+rnd(0,20)); row.reel.setColor('#8f86a3'); if(Math.random()<0.3) Snd.tick();
}});
this.time.delayedCall(delay+spinDur,()=>{
iv.remove();
Snd.stop(t,pos);
const shownColor = t===0? SPEC.COLOR_PAPER_CSS : '#0d0d12'; // セル地と同色にならないよう濃色で載せる
row.reel.setText('+'+shown[idx]); row.reel.setColor(shownColor);
// セルの地: ティア色ベタ (虹は金地+虹リングで表す。通常UIに虹面は使わない)
const cellFill = t===6? SPEC.COLOR_GOLD : TIER_COLORS[t];
row.reelG.clear(); this.drawSlash(row.reelG,492,row.rowY+2,252,58,14,cellFill,2,0x0d0d12);
row.reel.setScale(VISUAL.slam.fromScale*0.55, SPEC.MOTION.SQUASH_REEL.scaleY[0]);
this.tweens.add({targets:row.reel,scaleX:1,scaleY:1,duration:SPEC.MOTION.EASE_LAND.ms,ease:SPEC.MOTION.EASE_LAND.phaser}); // 着地バウンド340ms (実測) + スカッシュ＆ストレッチ (P8)
if(t>=3){ const bc = t===3?VISUAL.particles.burst.green : t===4?VISUAL.particles.burst.red : t===5?VISUAL.particles.burst.gold : VISUAL.particles.burst.rainbow;
this.burst(618,row.rowY+30,bc, t===6?RAINBOW: t===5?GOLDS: [TIER_COLORS[t],0xffffff]); }
if(t===4){ this.cameras.main.shake(VISUAL.shake.small.ms, VISUAL.shake.small.ampPx/780); vib(SPEC.VIB.RED); this.ring(618,row.rowY+30,VISUAL.rings.red[0],0xff3b52); }
if(t===5){ this.cameras.main.shake(VISUAL.shake.mid.ms, VISUAL.shake.mid.ampPx/780); vib(SPEC.VIB.GOLD); this.edgeFlash(0xffc93c,2); this.ring(618,row.rowY+30,VISUAL.rings.gold[0],0xffc93c); }
if(t===6){ this.cameras.main.shake(VISUAL.shake.xl.ms, VISUAL.shake.xl.ampPx/780); vib(SPEC.VIB.RAINBOW); this.edgeFlash(0xffe14a,2);
this.ring(618,row.rowY+30,VISUAL.rings.rainbow[0],0xffe14a); this.ring(618,row.rowY+30,VISUAL.rings.rainbow[1],0x3dc8ff,110); }
if(idx!==reviveIdx){ G.vals[idx]=Math.min(100, G.vals[idx]+shown[idx]); }
row.valTxt.setText(String(G.vals[idx]));
const ng=gradeOf(G.vals[idx]);
row.grTxt.setText(ng); row.grTxt.setColor(gradeColor(G.vals[idx]));
if(ng!==oldGrade && G.vals[idx]>0 && shown[idx]>0){ // グレードアップの星
Snd.gradeUp(idx); this.burst(330,row.rowY+30,VISUAL.particles.gradeUpStars,[0xffffff,SPEC.COLOR_GOLD]);
row.grTxt.setScale(1.5); this.tweens.add({targets:row.grTxt,scale:1,duration:220,ease:'Back.easeOut'});
}
});
const gap = t<=3? SPEC.T.STOP_GAP_LOW : t===4? SPEC.T.STOP_AFTER_RED : t===5? SPEC.T.STOP_AFTER_GOLD : SPEC.T.STOP_AFTER_RAINBOW;
const hitstop = t===6? SPEC.T.HITSTOP.rainbow : t===5? SPEC.T.HITSTOP.gold : SPEC.T.HITSTOP.normal;
delay += spinDur + gap + hitstop;
});
this.time.delayedCall(delay+150,()=>{
if(reviveIdx>=0){ this.reviveSeq(reviveIdx,()=>this.afterReels(bloom)); }
else this.afterReels(bloom);
});
},
reviveSeq(idx,done){
const row=this.ui.rows[idx], R=SPEC.T.REVIVE_SEQ;
// フリッカー520 → プツン560 → 暗転無音1350 → 爆発 → 表示2300 (RE §4.3 / P3)
let c=0; const fl=this.time.addEvent({delay:120,loop:true,callback:()=>{ row.reel.setAlpha(c++%2?0.25:1); }});
this.time.delayedCall(R.flickerMs,()=>{
fl.remove(); row.reel.setAlpha(1); Snd.cut();
this.time.delayedCall(R.cutMs,()=>{
this.skipLocked=true; // スキップ不可区間 (UX SKIP_LOCKED_SLOTS: revive-dark)
this.tweens.add({targets:this.ui.dark,duration:80,alpha:1});
this.time.delayedCall(R.darkMs,()=>{ // 暗転部は無音 (信号としての無音はここだけ)
this.skipLocked=false;
this.ui.dark.setAlpha(0); Snd.boom(); vib(SPEC.VIB.REVIVE_BOOM);
this.flashWhite(SPEC.FLASH_ALPHA.white,300);
this.cameras.main.shake(350,0.012);
const real=G.lastSpin.gains[idx];
row.reel.setText('+'+real); row.reel.setColor('#0d0d12');
row.reelG.clear(); this.drawSlash(row.reelG,492,row.rowY+2,252,58,14,SPEC.COLOR_GOLD,2,0x0d0d12);
G.vals[idx]=Math.min(100,G.vals[idx]+real);
row.valTxt.setText(String(G.vals[idx])); row.grTxt.setText(gradeOf(G.vals[idx])); row.grTxt.setColor(gradeColor(G.vals[idx]));
const P=VISUAL.particles.revive;
this.burst(W/2,700,P.main,RAINBOW,1.3); this.burst(W/2,700,P.sub,GOLDS,1.6);
this.burst(W/2,500,P.stars,[0xffffff,SPEC.COLOR_GOLD]);
SPEC.REVIVE_PARTICLES.ringDelays.forEach((d,i)=>this.ring(W/2,700,520-i*100,RAINBOW[i%RAINBOW.length],d));
this.showWord('復活',{color:'#ffe14a',holdMs:1000});
G.reviveCount++;
this.log('終わったと思ったのに…復活！ '+TYPES[G.typeKey].abilities[idx]+' +'+real,'#ffc93c');
this.time.delayedCall(R.displayMs-1300,done);
});
});
});
},
afterReels(bloom){
const gained=G.lastSpin.gains.reduce((a,b)=>a+b,0);
const outBefore=starOutlook(G.monthPoints, G.borders);
G.monthPoints += gained;
// メーターのキラキラ + ボーダー跨ぎの光と跳ね
const spk=Math.min(VISUAL.particles.meterSparkle.maxAlive, Math.round(gained*VISUAL.particles.meterSparkle.perPoint));
if(spk>0) this.ui.meterSpark.emitParticleAt(58+556*clamp(G.monthPoints/meterMax(),0,1), 322, spk);
const outMid=starOutlook(G.monthPoints, G.borders);
if(outMid>outBefore){ this.flashWhite(0.35,180); this.tweens.add({targets:this.ui.meterBar,scaleY:1.5,duration:120,yoyo:true}); Snd.gold(); }
// 保留変化: 最終ボーダー更新の前に、見込み帯で星アイコンの色を決める
this.applyHoldColor(outMid);
G.borders=rollBorders();
const outAfter=starOutlook(G.monthPoints, G.borders);
if(outAfter!==outMid){
this.log('ボーダー更新: 同期の伸びでボーダーが動いた（星 '+(outAfter>=0?'+':'')+outAfter+' 見込み）', outAfter>outMid?'#ffc93c':'#ff8fa8');
}
this.refreshMeter();
if(bloom){ this.showWord('全開花',{holdMs:SPEC.T.BLOOM_TIME_MS-400,color:'#ffe14a'}); this.burst(W/2,700,150,GOLDS); G.followers=Math.round(G.followers*1.1)+20; this.log('全開花！ 全能力が赤以上に揃った','#ffc93c'); }
if(G.month===CONTENT.finalMonth && G.bestTierSeen>=5 && (G.lastBestShown||0)<G.bestTierSeen){
// 最終スピンは演出格の下限保証 (数値は水増ししない。見せ方だけ人生最高の月に揃える)
this.playCrowd(G.bestTierSeen>=6);
this.showWord(G.bestTierSeen>=6? '伝説の最終月':'熱い最終月',{holdMs:500,size:110});
}
// 総合カウントアップ (P3: 520ms easeOutCubic + 仕上げポップ)
const total=Math.round(avg()*6);
const totalTxt=this.txt(W/2,1300,'総合 0',96,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold',fontFamily:"'Courier New',monospace"}).setOrigin(0.5);
this.ui.area.add(totalTxt);
const cnt={v:0}; let lastTick=0;
this.tweens.add({targets:cnt,v:total,duration:SPEC.T.COUNTUP_TIME,ease:'Cubic.easeOut',
onUpdate:()=>{ const cur=Math.round(cnt.v); totalTxt.setText('総合 '+cur);
const k=total? cur/total:1; if(k-lastTick>=0.125){ lastTick=k; Snd.countTick(k); } },
onComplete:()=>{ totalTxt.setText('総合 '+total);
this.tweens.add({targets:totalTxt,scale:1.18,duration:110,yoyo:true,ease:'Quad.easeOut'});
this.time.delayedCall(240,()=>{ if(G.venue) this.venueJudge(); else this.normalJudge(); }); }});
this.refreshMeter();
},
// 保留変化の色決定 (yokoku-config holdChangeImpl)
applyHoldColor(outlook){
if(!G.holdActive) return;
const table=YC.holdChangeImpl.byOutlook[String(outlook)];
if(!table) return;
let u=Math.random(), chosen=null;
for(const key of Object.keys(table)){ u-=table[key]; if(u<0){ chosen=key; break; } }
if(!chosen || chosen==='none') return;
if(chosen==='rainbow' && G.monthPoints < G.borders.b3 + YC.holdChangeImpl.rainbowMinMarginPt) chosen='gold';
if(Math.random()<YC.holdChangeImpl.noiseDowngrade){ // 信頼度調整のノイズ (一段下げ)
chosen = chosen==='rainbow'? 'gold' : chosen==='gold'? 'red' : chosen==='red'? 'green' : 'none';
if(chosen==='none') return;
}
const def=YC.holdChange.colors.find(c=>c.id===chosen);
if(def) G.holdColor={ id:chosen, color: def.color<0? 0xffe14a : def.color };
},
venueJudge(){
const v=G.venue, mainIdx=v.main, mental=G.vals[MENTAL_IDX[G.typeKey]];
const tier=G.lastSpin.tiers[mainIdx];
const perf=G.vals[mainIdx] + tier*3 + gauss()*4;
const FT=CONTENT.fork, gT=G.agency? FT.agencyGreat: FT.great, oT=G.agency? FT.agencyGood: FT.good;
let result, dF=0, vpts=0;
if(perf>=gT){ result='大成功'; G.venueBonus+=5; vpts=6; dF=Math.round(G.followers*0.08)+30; if(G.midBetrayalSeen) G.recovered=true; }
else if(perf>=oT){ result='成功'; G.venueBonus+=2; vpts=3; dF=Math.round(G.followers*0.03)+10; }
else if(perf>=FT.ok){ result='無事'; vpts=1; dF=3; }
else { result='不発'; dF=-Math.round(G.followers*0.02); if(dF===0) dF=0; }
const finish=()=>{
G.monthPoints+=vpts; this.refreshMeter();
G.followers=Math.max(1,G.followers+dF);
G.venueLog.push(v.name+':'+result);
this.log(result+'（主能力 '+TYPES[G.typeKey].abilities[mainIdx]+'） フォロワー '+(dF>=0?'+':'')+fmt(dF), result==='大成功'?'#ffc93c':result==='不発'?'#ff8fa8':SPEC.COLOR_PAPER_CSS);
if(result==='大成功') Snd.good(); if(result==='不発') Snd.bad();
// 特殊能力 (金特相当): 好結果の時に主能力へ永続バフ。最大2個
const SC=window.STAR_CONFIG;
const rate = result==='大成功'? SC.spec.rateOnGreat : result==='成功'? SC.spec.rateOnGood : 0;
if(rate>0 && G.specBuffs.length<SC.spec.max && !G.specBuffs.some(b=>b.idx===mainIdx) && Math.random()<rate){
const name=SC.spec.names[G.typeKey][mainIdx];
G.specBuffs.push({idx:mainIdx, name});
this.showSpecToast(name, TYPES[G.typeKey].abilities[mainIdx]);
}
this.monthEndSteps();
};
if(result==='不発'){
const chance=clamp(mental/220,0.05,0.5);
if(Math.random()<chance){
this.tweens.add({targets:this.ui.dark,duration:80,alpha:0.85});
this.time.delayedCall(650,()=>{
this.ui.dark.setAlpha(0); this.flashWhite(0.4,200);
this.showWord('復活',{holdMs:400});
result='復活'; G.venueBonus+=1; vpts=2; dF=Math.round(G.followers*0.02); G.reviveCount++;
this.log('メンタルで立て直した！ 会場が復活に転じた','#ffc93c');
this.time.delayedCall(500,finish);
});
return;
}
}
this.time.delayedCall(400,finish);
},
// 通常月: 舞台判定の代わりに、最良ティア連動の小さいフォロワー増だけ
normalJudge(){
const best=G.lastBestShown||0;
const rate=CONTENT.normalFollowerRate[best]||0.005;
const dF=Math.max(1, Math.round(G.followers*rate))+rnd(0,2);
G.followers+=dF;
this.log('フォロワー +'+fmt(dF)+'（地道な伸び）');
this.refreshHeader();
this.monthEndSteps();
},
// 月末共通チェーン: 裏切り解決 → コメント → ライバル → 節目 → 月末確定
monthEndSteps(){
this.resolveBetrayal(()=>{
this.showComments();
this.updateRivals();
this.checkMilestones(()=>this.endMonth());
});
},
// 裏切りの階段 (内容仕様 第2章): 能力は下げない。人気指標 (フォロワー/立場) だけ
resolveBetrayal(done){
let delay=0;
const B=CONTENT.betrayal;
if(Math.random()<B.buzzRate){ // 正の大裏切り: 切り抜き大バズ
const dF=Math.round(G.followers*(B.buzzGain[0]+Math.random()*(B.buzzGain[1]-B.buzzGain[0])));
G.followers+=dF; G.buzzSeen=true;
if(G.midBetrayalSeen) G.recovered=true;
this.showWord('大バズ',{holdMs:500,size:130,color:'#ffe14a'});
this.log('切り抜きが大バズ！ フォロワー +'+fmt(dF),'#ffc93c');
delay=700;
}
const plan=G.betrayalPlan; G.betrayalPlan=null;
G.betrayalLastMonth=!!plan;
if(plan){
G.betrayalSeen=true;
const mental=G.vals[MENTAL_IDX[G.typeKey]];
if(plan==='small'){
const loss=Math.max(1, Math.round(G.followers*(B.smallLoss[0]+Math.random()*(B.smallLoss[1]-B.smallLoss[0]))));
G.followers=Math.max(1,G.followers-loss);
this.log('コメントが少し荒れた… -'+fmt(loss),'#ff8fa8');
} else {
let loss=Math.round(G.followers*(B.midLoss[0]+Math.random()*(B.midLoss[1]-B.midLoss[0])));
let saved=false;
if(Math.random()<clamp(mental/220,0.05,0.5)){ loss=Math.round(loss/2); saved=true; }
G.followers=Math.max(1,G.followers-loss);
G.roleShift=Math.max(-2,G.roleShift-1); G.midBetrayalSeen=true;
this.showWord('炎上',{holdMs:400,size:130,color:'#ff8fa8'});
this.log((saved?'メンタルで半減。':'炎上… ')+'フォロワー -'+fmt(loss)+' / 立場低下','#ff8fa8');
delay=Math.max(delay,800);
}
this.refreshHeader();
}
this.time.delayedCall(delay,done);
},
// コメント反応 (内容仕様 第3章): 本数はティア連動、温度は約85%一致
showComments(){
const best=G.lastBestShown||0;
let range=CONTENT.commentCount.normal, temp= best<=3?1: best===4?2: 3;
if(G.monthLegendary) range=CONTENT.commentCount.legendary;
else if(best>=6 || G.month===CONTENT.forkMonth || G.month===CONTENT.finalMonth) range=CONTENT.commentCount.rainbow;
else if(best>=5) range=CONTENT.commentCount.gold;
let t=temp; const r=Math.random();
if(best<=3 && r<0.10) t=2; // 低ティアでも10%は沸く (常連の優しさ)
else if(r<0.15) t=clamp(temp+(Math.random()<0.5?-1:1),0,3);
const count=Math.min(rnd(range[0],range[1]),14); // 同時表示の上限側で間引く
for(let i=0;i<count;i++){
const who=Math.random(); let name;
if(who<0.40) name=CONTENT.fansRegular[rnd(0,CONTENT.fansRegular.length-1)];
else if(who<0.65) name=CONTENT.fansQuasi[rnd(0,CONTENT.fansQuasi.length-1)];
else name=CONTENT.fansOther[rnd(0,CONTENT.fansOther.length-1)];
const isRegular=CONTENT.fansRegular.includes(name);
if(isRegular) G.fanLove[name]=(G.fanLove[name]||0)+CONTENT.fanLove.comment+(G.venue? CONTENT.fanLove.venue:0);
const word=CONTENT.commentWords[t][rnd(0,CONTENT.commentWords[t].length-1)];
const ct=this.txt(rnd(450,590), 1210+rnd(0,90), name+'：'+word, 24, isRegular? SPEC.COLOR_GOLD_CSS : '#cfc4d8');
this.ui.fx.add(ct);
this.tweens.add({targets:ct,y:ct.y-120,alpha:0,duration:rnd(2500,4000),delay:300+i*220,onComplete:()=>ct.destroy()});
}
if(G.betrayalLastMonth){ // 裏切り月は常連の擁護コメントを1本保証し、応援度+15
const nm=CONTENT.fansRegular[rnd(0,CONTENT.fansRegular.length-1)];
G.fanLove[nm]=(G.fanLove[nm]||0)+CONTENT.fanLove.defend;
const dt=this.txt(450,1150,nm+'：'+CONTENT.defenseWords[rnd(0,CONTENT.defenseWords.length-1)],24,SPEC.COLOR_GOLD_CSS);
this.ui.fx.add(dt);
this.tweens.add({targets:dt,y:1020,alpha:0,duration:3600,delay:500,onComplete:()=>dt.destroy()});
}
},
// ライバル (内容仕様 第4章): 月ごとに成長し、抜き/抜かれを名前で出す
updateRivals(){
const relBefore=G.rivals.map(r=>G.followers>=r.followers);
G.rivals.forEach(r=>{ r.followers=Math.max(1, Math.round(r.followers*(r.growth[0]+Math.random()*(r.growth[1]-r.growth[0])))); });
G.rivals.forEach((r,i)=>{
const nowAbove=G.followers>=r.followers;
if(!relBefore[i] && nowAbove) this.log('ライバル「'+r.name+'」を抜いた！','#ffc93c');
else if(relBefore[i] && !nowAbove) this.log('「'+r.name+'」に抜かれた…','#ff8fa8');
});
if(G.month===CONTENT.finalMonth) G.rivalPassedAtFinal=G.rivals.some((r,i)=>!relBefore[i] && G.followers>=r.followers);
},
showSpecToast(name, abilityName){
Snd.gold(); vib(SPEC.VIB.GOLD);
const cont=this.add.container(W/2,1080).setDepth(46);
const g=this.add.graphics();
g.fillStyle(SPEC.COLOR_GOLD,1); g.fillPoints(this.slashPts(-330,-52,660,104,20),true);
const t=this.txt(0,-34,'特殊能力獲得！ '+name,40,'#0d0d12',{fontStyle:'bold'}).setOrigin(0.5,0);
const s=this.txt(0,14,abilityName+' の伸び +10%（永続）',27,'#0d0d12').setOrigin(0.5,0);
cont.add([g,t,s]); this.ui.fx.add(cont);
this.burst(W/2,1080,VISUAL.particles.burst.gold,GOLDS);
this.tweens.add({targets:cont,alpha:0,delay:SPEC.T.TOAST_TIME_MS,duration:300,onComplete:()=>cont.destroy()});
this.log('特殊能力「'+name+'」を獲得！','#ffc93c');
},
checkMilestones(next){
const hit=MILESTONES.filter(ms=>G.followers>=ms && !G.milestonesHit.has(ms));
if(!hit.length){ next(); return; }
hit.forEach(ms=>G.milestonesHit.add(ms));
const big=Math.max(...hit);
this.showWord(fmt(big)+'人突破',{holdMs:500,size:110});
this.log('フォロワー '+fmt(big)+'人突破！','#4dd8e6');
if(big>=1000 && G.frameStyle===0){ G.frameStyle=1; this.log('記念の衣装ガチャ（模し）で盤面の色が変わった ※順位には影響しない'); }
if(big>=10000 && G.frameStyle===1){ G.frameStyle=2; this.log('記念の背景ガチャ（模し） ※順位には影響しない'); }
this.time.delayedCall(900,next);
},
endMonth(){
this.seqStart=Date.now();
// T5: 月末確定は黒経由フェードで区切る (160+160ms)
this.tweens.add({targets:this.ui.dark,alpha:0.65,duration:SPEC.TRANS.BLACK_MS[0],yoyo:true,hold:60});
// 最終ボーダー更新: 一時停止 → ボーダーが動く → 見込み星が変わる (順に見せる)
const oldBorders=G.borders;
const outBefore=starOutlook(G.monthPoints, oldBorders);
G.borders=rollBorders();
const outAfter=starOutlook(G.monthPoints, G.borders);
this.busy=true;
this.log('最終ボーダー更新…', SPEC.COLOR_PAPER_CSS);
this.time.delayedCall(500,()=>{
this.animateMeterTicks(oldBorders, G.borders, 420, ()=>{
if(outAfter!==outBefore){
this.log('最終ボーダー更新: 星 '+(outAfter>=0?'+':'')+outAfter+' で月末確定へ', outAfter<outBefore?'#ff8fa8':'#ffc93c');
this.ui.holdStar.setScale(1.35); this.tweens.add({targets:this.ui.holdStar,scale:1,duration:200,ease:'Back.easeOut'});
} else this.log('最終ボーダー更新: 見込みは変わらず星 '+(outAfter>=0?'+':'')+outAfter, SPEC.COLOR_PAPER_CSS);
this.refreshMeter();
this.time.delayedCall(420,()=>{
const oldCls=G.cls;
G.stars=Math.max(0, G.stars+outAfter);
G.starHistory.push(outAfter);
G.cls=starClassOf(G.stars);
if(G.cls>oldCls){ this.classUpFx(); this.log('星が貯まって '+window.STAR_CONFIG.classes[G.cls].name+' にクラスアップ！','#ffc93c'); }
else if(G.cls<oldCls){ this.classDownFx(); this.log('星を全て失い '+window.STAR_CONFIG.classes[G.cls].name+' にクラスダウン','#ff8fa8'); }
else if(outAfter!==0){ this.log('月末確定: 星 '+(outAfter>0?'+':'')+outAfter+'（現在 ★×'+G.stars+'）', outAfter>0?'#ffc93c':'#ff8fa8'); }
else this.log('月末確定: 星 ±0（現在 ★×'+G.stars+'）');
G.month++;
this.ui.rows.forEach(r=>{ r.reel.setText('―'); r.reel.setColor('#8f86a3'); r.reelG.clear(); this.drawSlash(r.reelG,492,r.rowY+2,252,58,14,0x0d0d12,2,0x3a2f4d); });
this.refreshHeader(); this.busy=false;
this.time.delayedCall(SPEC.T.AFTER_YEAR_GAP_MS,()=>{ if(G.month>=12) this.terminal(); else this.monthStart(); });
});
});
});
},
classUpFx(){
Snd.fanfare(); vib(SPEC.VIB.CLASSUP);
const cls=window.STAR_CONFIG.classes[G.cls];
this.showWord(cls.name,{holdMs:800,size:150,color: cls.id==='S'?'#ffc93c':SPEC.COLOR_PAPER_CSS});
// 紙吹雪: ネオンピンク+白+金のみ (虹紙吹雪は使わない。虹は面の規則を優先)
const em=this.add.particles(0,-20,'dot',{ speedY:{min:300,max:620}, speedX:{min:-40,max:40}, lifespan:SPEC.CONFETTI.fallMs, quantity:0, emitting:false, tint:[SPEC.COLOR_MAIN,0xffffff,SPEC.COLOR_GOLD], scale:{start:0.9,end:0.4} }).setDepth(47);
const cev=this.time.addEvent({delay:70,repeat:19,callback:()=>{ em.emitParticleAt(rnd(0,W),-20,6); }});
this.time.delayedCall(1600,()=>{ cev.remove(); this.time.delayedCall(1900,()=>em.destroy()); });
if(cls.id==='S'){ const em2=this.add.particles(0,-20,'star',{ speedY:{min:260,max:520}, lifespan:SPEC.CONFETTI.fallMs, quantity:0, emitting:false, tint:[SPEC.COLOR_GOLD,0xffffff], scale:{start:0.35,end:0.15} }).setDepth(47);
const cev2=this.time.addEvent({delay:140,repeat:9,callback:()=>{ em2.emitParticleAt(rnd(0,W),-20,3); }});
this.time.delayedCall(1600,()=>{ cev2.remove(); this.time.delayedCall(1900,()=>em2.destroy()); }); }
this.ui.meterRank.setScale(1.25); this.tweens.add({targets:this.ui.meterRank,scale:1,duration:300,ease:'Back.easeOut'});
},
classDownFx(){
Snd.bad();
this.tweens.add({targets:this.ui.dark,alpha:0.55,duration:200,yoyo:true,hold:350}); // 静かに暗転気味
},
// ---------- 終端 ----------
terminal(){
this.busy=true; this.clearArea(); this.refreshHeader();
const score = avg() + 0.35*(Math.max(...G.vals)-avg()) + roleBonus() + Math.min(G.venueBonus,12) + 2.0*gauss()
+ clamp(1.2*Math.log10(Math.max(1,G.followers/3000)), -2.4, 2.4); // 人気指標 (フォロワー) の順位への寄与は小さく中心化
G.finalScore=score;
const cls=window.STAR_CONFIG.classes[G.cls]; G.finalClass=cls;
const SC=window.STAR_CONFIG;
const pct=normCdf((score-SC.scoreMean)/SC.scoreSd);
G.finalRank=clamp(Math.round((1-pct)*SC.cohortSize),1,SC.cohortSize);
const head=this.txt(W/2,1330,'12ヶ月が終わった。最終クラス確定…',36,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5);
this.ui.area.add(head);
let c=0; const iv=this.time.addEvent({delay:90,repeat:14,callback:()=>{ Snd.countTick(c++/14); }});
this.time.delayedCall(1500,()=>{ iv.remove(); Snd.boom(); this.bandWipe2(()=>this.showResult(cls,score)); });
},
// T7: 結果カード入りは最格 (斜め帯2本 + 黒保持300ms)
bandWipe2(midFn){
if(this._wiping){ if(midFn) midFn(); return; }
this._wiping=true;
const b1=this.add.rectangle(-420,H/2,340,2600,SPEC.COLOR_MAIN).setRotation(-0.14).setDepth(70);
const b2=this.add.rectangle(-680,H/2,70,2600,SPEC.COLOR_PAPER).setRotation(-0.14).setDepth(70);
let midDone=false;
this.tweens.add({targets:[b1,b2],x:'+=1900',duration:480,ease:'Cubic.easeInOut',
onUpdate:()=>{ if(!midDone && b1.x>W/2-200){ midDone=true;
this.ui.dark.setAlpha(0.9);
this.time.delayedCall(SPEC.TRANS.BAND2_HOLD_MS,()=>{ this.ui.dark.setAlpha(0); if(midFn) midFn(); });
} },
onComplete:()=>{ b1.destroy(); b2.destroy(); this._wiping=false; }});
},
fitText(t, maxW){ let s=parseInt(t.style.fontSize,10)||28; while(t.width>maxW && s>18){ s-=2; t.setFontSize(s); } },
showResult(cls,score){
this.clearArea();
G.finished=true; clearRunSave();
this.ui.status.setText('フォロワー '+fmt(G.followers)+'人　順位 '+fmt(G.finalRank)+'位');
const SC=window.STAR_CONFIG;
const topRainbow = cls.id==='S' && G.finalRank<=SC.rainbowRankWithin; // 虹は S の中でも最上位帯だけ
const inheritPts = SC.inheritPointsByClass[G.cls];
saveInherit(inheritPts);
const titles = G.freezeSeen? '覚醒した凡人': cls.id==='S'?'時代の顔': G.reviveCount>=2?'不死鳥': cls.id==='A'?'トップ配信者': cls.id==='B'?'人気の立役者': '声出し番長';
// 結果カード (盤面を覆う大きなパネル)
const card=this.add.graphics().setDepth(9);
card.fillStyle(0x000000,0.6); card.fillPoints(this.slashPts(28,540,748,1140,30),true);
if(topRainbow){ let k=0; const ev=this.time.addEvent({delay:140,repeat:20,callback:()=>{ card.clear(); card.fillStyle(0x000000,0.6); card.fillPoints(this.slashPts(28,540,748,1140,30),true); this.drawSlash(card,18,530,748,1140,30,0x0d0d12,6,RAINBOW[k++%RAINBOW.length]); }});
this.time.delayedCall(3000,()=>{ ev.remove(); this.drawSlash(card,18,530,748,1140,30,0x0d0d12,6,SPEC.COLOR_GOLD); });
this.drawSlash(card,18,530,748,1140,30,0x0d0d12,6,RAINBOW[0]);
} else {
this.drawSlash(card,18,530,748,1140,30, cls.id==='S'?0x2a2008:0x0d0d12, 5, cls.id==='S'?SPEC.COLOR_GOLD:SPEC.COLOR_PAPER);
}
this.ui.area.add(card);
const X=52; let Y=566;
let lineIdx=0;
const addLine=(str,size,color,bold)=>{ const t=this.txt(X,Y,str,size,color,{fontStyle:bold?'bold':'normal'}); t.setAlpha(0); this.ui.area.add(t); Y+=size*1.45;
// 結果カードの項目は 90ms ずらしで順に開示する (P8 STAGGER_CARD)
const d=lineIdx++*SPEC.MOTION.STAGGER_CARD_MS; this.time.delayedCall(d,()=>t.setAlpha(1)); return t; };
addLine('― 結果 ―',34,SPEC.COLOR_MAIN_CSS,true);
const titleT=addLine('称号: '+titles,44, topRainbow?'#ffe14a':SPEC.COLOR_PAPER_CSS,true);
if(topRainbow){ // 最高評価だけ黒地に白文字の反転+虹 (全面虹はここだけ)
let k=0; const ev=this.time.addEvent({delay:140,repeat:20,callback:()=>{ titleT.setColor(css(RAINBOW[k++%RAINBOW.length])); }});
this.time.delayedCall(3000,()=>{ ev.remove(); titleT.setColor('#ffe14a'); });
}
// ハイライト: レア順ルールで最初に一致した1件だけを1行に (内容仕様 第5章)
const hl = G.freezeSeen? 'ハイライト: 伝説のフリーズを起こした人生'
: G.reviveCount>0? 'ハイライト: '+G.reviveCount+'度の復活劇を見せた'
: G.bestRainbowVenue? 'ハイライト: '+G.bestRainbowVenue+'で虹を引いた'
: G.recovered? 'ハイライト: 炎上から見事に回復した'
: G.rivalPassedAtFinal? 'ハイライト: 最終月にライバルを抜いた'
: 'ハイライト: 最高グレード '+gradeOf(Math.max(...G.vals))+' に到達';
addLine(hl,30,SPEC.COLOR_GOLD_CSS,true);
addLine('最終クラス: '+cls.name+'（確定）', cls.id==='S'?54:44, cls.id==='S'?SPEC.COLOR_GOLD_CSS:SPEC.COLOR_PAPER_CSS, true);
addLine('同期デビュー '+fmt(COHORT)+'人中 '+fmt(G.finalRank)+'位',32,SPEC.COLOR_PAPER_CSS);
addLine('総合 '+Math.round(avg()*6)+' / フォロワー '+fmt(G.followers)+'人',32,SPEC.COLOR_PAPER_CSS);
addLine('成長の型: '+TYPE_NAMES[G.gtype],30,'#b9aec4');
const hist=G.venueLog.slice(-3);
this.fitText(addLine('会場履歴: '+(hist.length?hist.join(' / '):'なし'),28,'#b9aec4'), W-104);
addLine('復活 '+G.reviveCount+'回 / バズ期 '+G.rushMonths+'ヶ月'+(G.freezeSeen?' / フリーズ覚醒あり':''),28,'#b9aec4');
addLine('星の推移: '+G.starHistory.map(d=>(d>0?'+':'')+d).join(' ')+' → ★×'+G.stars,28,'#b9aec4');
if(G.specBuffs.length){
addLine('特殊能力: '+G.specBuffs.map(b=>b.name).join(' / '),32,SPEC.COLOR_GOLD_CSS,true);
} else addLine('特殊能力: なし',28,'#b9aec4');
this.fitText(addLine('才能配分: '+TYPES[G.typeKey].abilities.map((a,i)=>a+G.alloc[i]).join(' '),26,'#b9aec4'), W-104);
addLine('継承ポイント +'+inheritPts+' を獲得（次回の割り振りプールへ）',30,SPEC.COLOR_GOLD_CSS,true);
// 素質ピップ開示 (P3: 開始2300ms / 間隔260ms)
const pipLbl=this.txt(X,Y+6,'素質 設定'+(G.talent+1)+' を判別中…',28,'#b9aec4'); this.ui.area.add(pipLbl); Y+=44;
for(let i=0;i<6;i++){
const pip=this.add.rectangle(X+16+i*52,Y+30,32,32,0x3a2f4d).setOrigin(0.5); this.ui.area.add(pip);
this.time.delayedCall(SPEC.T.PIP_START_MS+i*SPEC.T.PIP_GAP_MS,()=>{
if(i<G.talent+1){ pip.fillColor = topRainbow? RAINBOW[i%RAINBOW.length] : SPEC.COLOR_GOLD; Snd.pip(i, i===G.talent); }
if(i===5) pipLbl.setText('素質: 設定'+(G.talent+1)+' / 成長の型 '+TYPE_NAMES[G.gtype]);
});
}
Y+=64;
const prob=this.txt(X,Y,'確率: 素質 設定1-6 [25,30,25,13,5,2]% / フリーズ 0.008% / 復活 虹の月33% / RUSH継続率60%',26,'#8f86a3');
prob.setWordWrapWidth(W-104); this.ui.area.add(prob);
// 紙吹雪 (カード表示 +780ms)
this.time.delayedCall(SPEC.T.CARD_PARTY_DELAY_MS,()=>{
if(cls.id==='A'||cls.id==='S'){ this.burst(W/2,600, topRainbow? SPEC.RAIN.partyRainbow : SPEC.RAIN.partyGold, topRainbow? RAINBOW: GOLDS, 0.8); }
});
this.button(W/2,1606,560,104,'もう一周（'+(G.lifeNo+1)+'回目の人生へ）',{color:SPEC.COLOR_MAIN, fontSize:36, onTap:()=>{ const lt=G.typeKey; this.alloc=null;
// T8: 終了後は軽く (クロスフェード 250ms)
this.tweens.add({targets:this.ui.dark,alpha:1,duration:125,onComplete:()=>{ this.showAlloc(lt); this.tweens.add({targets:this.ui.dark,alpha:0,duration:125}); }});
}});
}
});

const __game = new Phaser.Game({
type: Phaser.AUTO, parent:'game', width:W, height:H,
backgroundColor: SPEC.COLOR_BG_CSS,
scale:{ mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH},
scene:[GameScene]
});

// テスト用デバッグフック (ゲーム動作には影響しない)
window.SLOT_DEBUG = { getG: ()=>G, starClassOf, starOutlook, suSamplingTables,
getScene: ()=> __game.scene.scenes[0] };
