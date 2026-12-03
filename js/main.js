'use strict';
/* 配信者人生スロット v4 (Phaser 3)
 * v4 構造変更: 1タップ=1ヶ月×12 → 1タップ=1日×90 (3ヶ月)。
 *   スターメーターは実在仕様どおり日次ゲージ (毎日リセット、夜にボーダー判定で星±)。
 *   配置は 日次/週次 (土曜=試合) /月次 (方針選択) の3層 (day-config.js)。
 *   較正: tools/simulate-v4.mjs (実物ロジック移植。S到達率 実況0.23%/歌0.23%)。
 * v4 追加: UI再設計 (HUD/ステージ/能力カード/コメント専用枠/固定アクション),
 *   作画アセット (生成画像: KV/キャラ表情4種/背景2種/顔アイコン/ギフト),
 *   音 (BGMシンセループ2系統 + SE一式 + ミュート。audio.js),
 *   イベントのゲーム化 (battle.js: 型A読み合い/型C一発勝負/ギフトバトル/ランキング戦)。
 * 確率・時系列の実数 (ティア重み/予告信頼度/RUSH/フリーズ/復活) は従来どおり。
 * 演出パラメータは spec-config.js (SPEC)、予告確率は yokoku-config.js (YC)、
 * UI数値は ux-config.js (UX)、内容は content-config.js (CONTENT)、
 * 日次構造は day-config.js (DAY) を参照する。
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
const UX = window.UX, CONTENT = window.CONTENT, DAY = window.DAY_CONFIG, SC0 = window.STAR_CONFIG;
// Snd / BGM は audio.js のグローバル (script読込順: audio.js → main.js)
const TIER_COLORS = SPEC.COLOR_TIER.concat([0xffffff]);
const RAINBOW = SPEC.GRAD_RAINBOW, GOLDS = SPEC.PARTICLE_GOLDS;
const COHORT = 120000;
const MILESTONES = [100,300,1000,3000,10000,30000,100000];
const CROWD_WORDS = ['草','神回','きたああ','すご！','バズれ','8888','推し','天才','鳥肌','泣いた','伝説','見てるよ'];
const TOTAL_DAYS = DAY.totalDays;

const TYPES = {
talk: { label:'実況型', abilities:['トーク','企画力','リアクション','声','空気読み','メンタル'],
icons:['bubble','bulb','burst','wave','eye','heart'] },
song: { label:'歌型', abilities:['歌唱','表現','持久力','技術','メンタル'],
icons:['note','spark','battery','gear','heart'] }
};
const MENTAL_IDX = { talk:5, song:4};
const FACE_OF_RIVAL = { '星野ひかり':'face-hikari', 'DJ雷太':'face-raita', '新人みお':'face-mio' };

// ---------- ユーティリティ ----------
const rnd = (a,b)=> a + Math.floor(Math.random()*(b-a+1));
function pickW(w){ let u=Math.random()*w.reduce((x,y)=>x+y,0); for(let i=0;i<w.length;i++){ u-=w[i]; if(u<0) return i;} return w.length-1;}
function gauss(){ let u=0,v=0; while(!u)u=Math.random(); while(!v)v=Math.random(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}
function normCdf(z){ const t=1/(1+0.2316419*Math.abs(z)); const d=0.3989423*Math.exp(-z*z/2); let p=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274)))); return z>0?1-p:p;}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const fmt=n=>Math.round(n).toLocaleString('ja-JP');
function gradeOf(v){ v=Math.round(v); return v>=90?'S':v>=80?'A':v>=70?'B':v>=60?'C':v>=50?'D':v>=40?'E':v>=20?'F':'G';}
function gradeColor(v){ v=Math.round(v); return v>=90?'#ffc93c':v>=70?'#4dd8e6':v>=50?'#f5f2ea':'#b9aec4';}
// 能力バーの表示割合: /100固定だと序盤ずっと欠片になるため sqrt スケール (100→満タン, 25→半分, 最低4%)
function barFrac(v){ return clamp(Math.sqrt(Math.max(0,v))/10, 0.04, 1); }
const css=c=>'#'+c.toString(16).padStart(6,'0');
function vib(pattern){ if(pattern && navigator.vibrate){ try{ navigator.vibrate(pattern); }catch(e){} } }
function yokokuLevel(best){
const r=Math.random();
if(best>=6) return 6;
if(best===5) return r<0.75?5: r<0.88?4: 0;
if(best===4) return r<0.50?4: r<0.70?3: 0;
if(best===3) return r<0.30?3: r<0.45?2: 0;
return r<0.04?4: r<0.12?2: 0;
}
function suSamplingTables(typeKey){
const p = YC.engineGoldPlusRate[typeKey] || 0.28;
const a = YC.su.appearance, r = YC.su.reliability;
const sumAR = a.reduce((s,x,i)=>s+x*r[i],0);
const c = (1-p)/(1-sumAR);
const rp = r.map(x=>1-(1-x)*c);
return { whenGold: a.map((x,i)=>x*rp[i]/p), whenNot: a.map((x,i)=>x*(1-rp[i])/(1-p)), trustAdjusted: rp };
}
function sampleSUStage(goldPlus, yoko, typeKey){
const T = suSamplingTables(typeKey);
const dist = goldPlus? T.whenGold : T.whenNot;
let u = Math.random(), stage = 0;
for(let i=0;i<dist.length;i++){ u -= dist[i]; if(u<0){ stage=i; break; } stage=i; }
if(yoko>=5 && stage<3 && Math.random()<YC.suSampling.bumpProbWhenGoldYokoku) stage=3;
if(yoko>=6 && stage<4 && Math.random()<YC.suSampling.bumpProbWhenRainbowYokoku) stage=4;
if(yoko>=6 && stage>=4 && Math.random()<YC.su.su5RateWhenRainbowYokoku) stage=5;
return stage;
}

// ---------- ゲーム状態 ----------
let G = null;
function loadInherit(){ try{ const v=parseInt(localStorage.getItem(SC0.inheritStorageKey)||'0',10); return isNaN(v)?0:clamp(v,0,20); }catch(e){ return 0; } }
function saveInherit(v){ try{ localStorage.setItem(SC0.inheritStorageKey, String(v)); }catch(e){} }
const RUN_SAVE_KEY = 'streamerLifeSlot.runSave';
function saveRun(){
if(!G || G.finished || G.day>=TOTAL_DAYS) return;
try{
const s = Object.assign({}, G, { milestonesHit:[...G.milestonesHit], rivals: G.rivals.map(r=>({name:r.name, followers:r.followers, growth:r.growth})) });
localStorage.setItem(RUN_SAVE_KEY, JSON.stringify(s));
}catch(e){}
}
function loadRunSave(){ try{ const s=localStorage.getItem(RUN_SAVE_KEY); if(!s) return null; const o=JSON.parse(s); return (typeof o.day==='number')? o : null; }catch(e){ return null; } }
function clearRunSave(){ try{ localStorage.removeItem(RUN_SAVE_KEY); }catch(e){} }
function allocPool(){ return SC0.alloc.basePool + loadInherit(); }
function randomAlloc(n,pool){
const a=Array(n).fill(0); let left=pool;
while(left>0){ const i=rnd(0,n-1); if(a[i]<SC0.alloc.maxPerAbility){ a[i]++; left--; } }
return a;
}
function newLife(lifeNo, typeKey, alloc){
const n = TYPES[typeKey].abilities.length;
const strong = rnd(0,n-1); let weak = rnd(0,n-1); if(weak===strong) weak=(weak+1)%n;
return {
lifeNo, typeKey, day:0, alloc: alloc.slice(),
vals: alloc.map(a=>a*SC0.alloc.initMul),
talent: pickW(TAL_P), gtype: pickW(TYPE_P), strong, weak,
specBuffs: [], rush:false, boostNext:false,
followers: 3, venueBonus:0, venueLog:[], reviveCount:0, rushDays:0,
freezeSeen:false, bloomSeen:false, milestonesHit:new Set(),
cls:0, stars:0, dayPoints:0, starHistory:[], starTrail:[], borders:null,
holdColor:null, finished:false, finalScore:null, finalClass:null, finalRank:null,
lastRank: COHORT,
// ---- v4 日次構造 ----
policies:[null,null,null], policy:null, monthTrack:null,
matchCount:0, stageCount:0, usedVenues:[],
agency: null, forkShown: false,
roleShift: 0, betrayalPlan: null, betrayalLastDay: false,
betrayalSeen: false, midBetrayalSeen: false, recovered: false, buzzSeen: false,
bestTierSeen: 0, bestRainbowVenue: '',
fanLove: {},
rivals: CONTENT.rivals.map(r=>({ name:r.name, followers:r.start, growth:r.growth })),
rivalPassedAtFinal: false,
matchLog: []
};
}
function avg(){ return G.vals.reduce((a,b)=>a+b,0)/G.vals.length; }
const ROLE_NAMES = ['見習い','準レギュラー','レギュラー','人気者','看板級'];
const ROLE_BONUS = [-2, -2, 0, 1.5, 2.5];
function roleIdx(){ const a=avg(); const base = a>=55?4 : a>=45?3 : a>=32?2 : a>=20?1 : 0;
return clamp(base + (G? G.roleShift:0), 0, 4); }
function roleOf(){ return ROLE_NAMES[roleIdx()]; }
function roleBonus(){ return ROLE_BONUS[roleIdx()]; }
function monthIdxOf(d){ return Math.floor(d / DAY.daysPerMonth); }
function dowOf(d){ return d % 7; }
function currentRank(){
const t=(G.day+1)/7.5, mean=5.5+3.0*t, sd=3.5+0.55*t;
const pct=normCdf((avg()-mean)/sd);
return clamp(Math.round((1-pct)*COHORT),1,COHORT);
}
function specMul(i){ return G.specBuffs.some(b=>b.idx===i)? SC0.spec.growthMul : 1; }
function starClassOf(stars){ const th=SC0.starThresholds; let c=0; th.forEach((t,i)=>{ if(stars>=t) c=i+1; }); return c; }
function starOutlook(points,borders){ return points>=borders.b3?2 : points>=borders.b2?1 : points>=borders.b1?0 : -1; }
function rollBorders(){
const base=SC0.bordersByType[G.typeKey];
const sd = SC0.borderSurgeSd * ((G.policy && G.policy.id==='steady')? DAY.policies[3].surgeSdMul : 1);
const surge=clamp(1+gauss()*sd, SC0.borderSurgeMin, SC0.borderSurgeMax);
return { b1:Math.round(base[0]*surge), b2:Math.round(base[1]*surge), b3:Math.round(base[2]*surge) };
}
function meterMax(){ return SC0.meterMaxByType[G.typeKey]; }
function dayKind(d){
if(d===DAY.forkDay) return 'fork';
if(dowOf(d)===DAY.matchDow){ const mi=(d-DAY.matchDow)/7; return mi%2===0? 'giftbattle':'ranking'; }
const si=DAY.stageDays.indexOf(d);
if(si>=0) return si%2===0? 'stageA':'stageC';
return 'normal';
}

// ---------- メインシーン ----------
const W = 780, H = 1688;
class GameScene extends Phaser.Scene {
constructor(){ super('game'); }
preload(){
const A='assets/';
[['kv','kv.webp'],['chara-normal','chara-normal.webp'],['chara-joy','chara-joy.webp'],['chara-sad','chara-sad.webp'],['chara-buzz','chara-buzz.webp'],
['bg-room','bg-room.webp'],['bg-stage','bg-stage.webp'],['icon-gift','icon-gift.webp'],
['face-hikari','face-hikari.webp'],['face-raita','face-raita.webp'],['face-mio','face-mio.webp'],['face-fan','face-fan.webp']
].forEach(([k,f])=>this.load.image(k, A+f));
}
create(){
this.W=W; this.H=H;
window.__slotScene=this;
this.makeTextures();
this.add.rectangle(W/2,H/2,W,H,SPEC.COLOR_BG);
this.add.tileSprite(W/2,H/2,W,H,'halftone').setAlpha(0.06).setDepth(0);
const band1=this.add.rectangle(W-60,-30,560,64,SPEC.COLOR_MAIN).setRotation(-0.42).setDepth(1);
const band2=this.add.rectangle(30,H-40,420,26,SPEC.COLOR_PAPER).setRotation(-0.42).setDepth(1);
this.ui={};
this.comments=[];
this.buildLayout();
this.lastInput=Date.now();
this.baseScale=1; this._skipping=false; this.skipLocked=false; this.seqStart=0;
this._tapQueue=false; // 入力の先行受付 (最大1つ。消費は mainButton)
this.input.on('pointerdown',()=>{ this.lastInput=Date.now();
Snd.ensure(); if(window.BGM && G && !G.finished && BGM.mode==='off') BGM.start(G.rush? 'battle':'normal');
if(this.busy && !this.skipLocked && !this._skipping && this.seqStart && Date.now()-this.seqStart>UX.SKIP_UNLOCK_MS){
this._skipping=true; this.time.timeScale=10; this.tweens.timeScale=10;
}
// 先行受付: 演出中の「進みたい」タップを1つだけ貯め、演出明けの主要ボタンで消費する。
// 条件はスキップ解禁と同一 (開始直後のタップ=演出を開始したタップ自体は貯めない)。
// スキップ不可区間 (skipLocked) とイベント表示中 (evLayer) は受け付けない。
if(this.busy && !this.skipLocked && !this.evLayer && this.seqStart && Date.now()-this.seqStart>UX.SKIP_UNLOCK_MS){
this._tapQueue=true;
}
});
this.time.addEvent({delay:1000,loop:true,callback:()=>{ if(Date.now()-this.lastInput>SPEC.T.IDLE_STOP_MS){ if(this.ui.decorStar) this.ui.decorStar.setVisible(false); } else if(this.ui.decorStar) this.ui.decorStar.setVisible(true); }});
if(!this.tryRestore()) this.showTitle();
}
update(){
if(this._skipping && !this.busy){ this._skipping=false; this.time.timeScale=this.baseScale; this.tweens.timeScale=this.baseScale; }
}
setFF(on){
this.baseScale = on? 3: 1;
if(!this._skipping){ this.time.timeScale=this.baseScale; this.tweens.timeScale=this.baseScale; }
if(this.ui.ffLbl) this.ui.ffLbl.setText(on? '早送り ×3' : '早送り OFF');
if(this.ui.ffBtnG) this.ui.ffBtnG.clear(), this.drawSlash(this.ui.ffBtnG,-68,-48,136,96,16, on? SPEC.COLOR_MAIN:0x2a2140, 3, SPEC.COLOR_PAPER);
}
tryRestore(){
const s=loadRunSave();
if(!s || s.finished || s.day>=TOTAL_DAYS || !TYPES[s.typeKey]) return false;
G=s; G.milestonesHit=new Set(s.milestonesHit||[]);
G.policy = G.policies[monthIdxOf(G.day)] || null;
this.setChromeVisible(true);
this.refreshAbilities(); this.refreshHeader(); this.setChara('normal'); this.setStageBg('room');
this.pushComment(null,'▶ セーブから復帰（'+(G.day+1)+'日目の朝）','#4dd8e6');
if(G.day%DAY.daysPerMonth===0 && !G.policy) this.showPolicy();
else this.dayStart(true);
return true;
}
makeTextures(){
let g=this.make.graphics({x:0,y:0},false);
g.fillStyle(0xffffff,1); g.fillCircle(8,8,7); g.generateTexture('dot',16,16); g.clear();
g.fillStyle(0xffffff,1); g.fillCircle(15,15,3.5); g.generateTexture('halftone',30,30); g.clear();
const pts=[]; for(let i=0;i<24;i++){ const r=i%2?25:46, a=Math.PI*i/12-Math.PI/2; pts.push({x:48+r*Math.cos(a), y:48+r*Math.sin(a)}); }
g.fillStyle(0xffffff,1); g.fillPoints(pts,true); g.generateTexture('star',96,96); g.clear();
const P=VISUAL.pattern, T=P.tileSize;
g.fillStyle(P.baseColor,1); g.fillRect(0,0,T,T);
for(let c=0;c<8;c++){
const cx=rnd(30,T-30), cy=rnd(30,T-30), nBlob=rnd(3,5);
for(let b=0;b<nBlob;b++){ const bx=cx+rnd(-26,26), by=cy+rnd(-26,26), br=rnd(17,30);
g.fillStyle(0xffffff,1); g.fillCircle(bx,by,br+P.outlinePx);
g.fillStyle(P.inkColor,1); g.fillCircle(bx,by,br); }
}
g.generateTexture('pattern',T,T);
// 能力アイコン (ピクトグラムを白で描き、利用時に tint する)
const ICONS={
bubble(gr){ gr.fillRoundedRect(6,12,52,36,10); gr.fillTriangle(18,46,30,46,20,60); },
bulb(gr){ gr.fillCircle(32,26,17); gr.fillRect(26,42,12,8); gr.fillRect(27,52,10,4); },
burst(gr){ for(let i=0;i<8;i++){ const a=Math.PI*i/4; gr.fillTriangle(32+Math.cos(a)*8,32+Math.sin(a)*8, 32+Math.cos(a-0.32)*8,32+Math.sin(a-0.32)*8, 32+Math.cos(a)*27,32+Math.sin(a)*27);} gr.fillCircle(32,32,7); },
wave(gr){ [14,26,38].forEach(r=>{ gr.lineStyle(5,0xffffff,1); gr.beginPath(); gr.arc(20,32,r,-0.9,0.9,false); gr.strokePath(); }); gr.fillCircle(14,32,5); },
eye(gr){ gr.fillEllipse(32,32,52,30); gr.fillStyle(0x000000,1); gr.fillCircle(32,32,11); gr.fillStyle(0xffffff,1); },
heart(gr){ gr.fillCircle(22,24,11); gr.fillCircle(42,24,11); gr.fillTriangle(12,30,52,30,32,56); },
note(gr){ gr.fillEllipse(22,48,18,13); gr.fillRect(28,10,5,38); gr.fillTriangle(28,10,46,16,28,24); },
spark(gr){ gr.fillTriangle(32,4,38,26,60,32); gr.fillTriangle(60,32,38,38,32,60); gr.fillTriangle(32,60,26,38,4,32); gr.fillTriangle(4,32,26,26,32,4); },
battery(gr){ gr.lineStyle(5,0xffffff,1); gr.strokeRect(8,20,42,24); gr.fillRect(52,27,5,10); gr.fillRect(13,25,24,14); },
gear(gr){ for(let i=0;i<6;i++){ const a=Math.PI*i/3; gr.fillRect(27,4,10,14); const gg=gr; gg.save?.(); } gr.fillCircle(32,32,20); gr.fillStyle(0x000000,1); gr.fillCircle(32,32,8); gr.fillStyle(0xffffff,1); }
};
Object.keys(ICONS).forEach(name=>{
g.clear(); g.fillStyle(0xffffff,1); g.lineStyle(5,0xffffff,1);
if(name==='gear'){ // ギアは歯を回転描画できないので星型歯車で近似
const gp=[]; for(let i=0;i<16;i++){ const r=i%2?17:26, a=Math.PI*i/8; gp.push({x:32+r*Math.cos(a), y:32+r*Math.sin(a)}); }
g.fillPoints(gp,true); g.fillStyle(0x000000,1); g.fillCircle(32,32,9);
} else ICONS[name](g);
g.generateTexture('icon-'+name,64,64);
});
g.destroy();
}
txt(x,y,str,size,color,opts={}){
return this.add.text(x,y,str,Object.assign({fontFamily:VISUAL.font.family,fontSize:size+'px',color:color||SPEC.COLOR_PAPER_CSS,resolution:2},opts));
}
slashPts(x,y,w,h,cut){ return [{x:x+cut,y},{x:x+w,y},{x:x+w-cut,y:y+h},{x,y:y+h}]; }
drawSlash(g,x,y,w,h,cut,fill,strokeW,strokeColor){
const pts=this.slashPts(x,y,w,h,cut);
if(fill!=null){ g.fillStyle(fill,1); g.fillPoints(pts,true); }
if(strokeW){ g.lineStyle(strokeW,strokeColor==null?SPEC.COLOR_PAPER:strokeColor,1); g.strokePoints(pts,true); }
return pts;
}
fitText(t, maxW, minSize){ let s=parseInt(t.style.fontSize,10)||28; const min=minSize||22; while(t.width>maxW && s>min){ s-=2; t.setFontSize(s); } }

// ---------- レイアウト (UI再設計: HUD/ステージ/能力カード/コメント枠/固定アクション) ----------
buildLayout(){
const u=this.ui;
// ===== ステージ (196..692): 背景アート + 部屋シルエット + キャラ =====
this.drawRoomSilhouette();
u.bgRoom = this.textures.exists('bg-room')? this.add.image(W/2,444,'bg-room').setDisplaySize(820,540).setDepth(2) : null;
u.bgStage = this.textures.exists('bg-stage')? this.add.image(W/2,444,'bg-stage').setDisplaySize(820,540).setDepth(2).setAlpha(0) : null;
u.stageGlow = this.add.rectangle(W/2,444,W,496,SPEC.COLOR_MAIN).setAlpha(0).setDepth(3);
u.chara = this.textures.exists('chara-normal')? this.add.image(606,452,'chara-normal').setDepth(4) : null;
if(u.chara){ const s=492/u.chara.height; u.chara.setScale(s); }
u.charaFallback = this.add.graphics().setDepth(4);
if(!u.chara) this.drawCharaFallback('normal');
if(u.chara){ // 黒背景の矩形の左端の垂直な切り口を、斜めカットで意図のある形にする
const cmask=this.make.graphics({x:0,y:0},false);
cmask.fillStyle(0xffffff,1);
cmask.fillPoints([{x:548,y:196},{x:780,y:196},{x:780,y:692},{x:468,y:692}],true);
u.chara.setMask(cmask.createGeometryMask());
}
u.stageFrame = this.add.graphics().setDepth(8);
this.drawSlash(u.stageFrame,8,196,764,496,24,null,5,SPEC.COLOR_PAPER);
u.frameG = this.add.graphics().setDepth(9); // 予告枠フラッシュ (ステージ枠)
u.statusChip = this.add.graphics().setDepth(6);
u.status = this.txt(30,214,'',31,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setDepth(7);
u.status2 = this.txt(30,254,'',24,'#cfc4d8').setDepth(7);
u.decorStar = this.add.image(64,640,'star').setDisplaySize(46,46).setTint(SPEC.COLOR_MAIN).setDepth(5).setAlpha(0.85);
this.tweens.add({targets:u.decorStar,rotation:Math.PI*2,duration:30000,repeat:-1,ease:'Linear'});
// ===== HUD (8..196) =====
const hg=this.add.graphics().setDepth(10); u.hudG=hg;
hg.fillStyle(0x000000,0.45); hg.fillPoints(this.slashPts(18,16,748,184,26),true);
this.drawSlash(hg,10,8,748,184,26,0x14101d,3,SPEC.COLOR_PAPER);
u.dayTxt = this.txt(30,20,'',40,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setDepth(11);
u.daySub = this.txt(30,68,'',24,'#b9aec4').setDepth(11);
u.classTxt = this.txt(30,104,'―',56,'#f5f2ea',{fontStyle:'bold'}).setDepth(11);
u.holdStar = this.add.image(302,132,'star').setDisplaySize(54,54).setDepth(11).setTint(0xcccccc).setAlpha(0.55);
u.starTxt = this.txt(340,112,'',36,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setDepth(11);
u.meterLabel = this.txt(452,100,'STAR METER',20,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setDepth(11);
u.meterBarBg = this.add.rectangle(452,140,288,26,0x0d0d12).setOrigin(0,0.5).setDepth(11);
u.meterBar = this.add.rectangle(452,140,4,26,SPEC.COLOR_MAIN).setOrigin(0,0.5).setDepth(12);
u.meterTicks = this.add.graphics().setDepth(12);
u.meterSpark = this.add.particles(0,0,'dot',{speed:{min:30,max:120},lifespan:500,quantity:0,emitting:false,tint:[0xff2e9a,0xffffff,0xffc93c],scale:{start:0.7,end:0}}).setDepth(13);
u.bandLbl = this.txt(452,162,'',22,'#cfc4d8').setDepth(11);
// ミュート (HUD右上・固定位置)
u.muteG = this.add.graphics().setDepth(11);
this.drawSlash(u.muteG,648,20,104,52,12,0x2a2140,2,SPEC.COLOR_PAPER);
u.muteLbl = this.txt(700,32,'音 ON',24,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5,0).setDepth(12);
u.muteG.setInteractive(new Phaser.Geom.Polygon(this.slashPts(648,20,104,52,12)), Phaser.Geom.Polygon.Contains);
u.muteG.on('pointerdown',()=>{ Snd.ensure(); const m=window.AUDIO.toggleMute(); u.muteLbl.setText(m?'音 OFF':'音 ON'); if(!m) Snd.press(); });
if(window.AUDIO.isMuted()) u.muteLbl.setText('音 OFF');
// ===== 能力パネル (692..1172) =====
const pg=this.add.graphics().setDepth(10); u.panelG=pg;
pg.fillStyle(SPEC.COLOR_MAIN,0.9); pg.fillPoints(this.slashPts(26,702,748,478,30),true);
this.drawSlash(pg,16,692,748,478,30,0x17101f,4,SPEC.COLOR_PAPER);
u.abilLabel = this.txt(44,704,'ABILITY',22,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setDepth(11);
u.totalTxt = this.txt(736,700,'',32,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(1,0).setDepth(11);
u.rows=[];
// ===== コメント専用枠 (1172..1464): 文字は必ずこの無地面の上に置く =====
const cg=this.add.graphics().setDepth(10); u.commentG=cg;
cg.fillStyle(0x000000,0.5); cg.fillPoints(this.slashPts(26,1182,748,290,24),true);
this.drawSlash(cg,16,1172,748,290,24,0x120d18,4,SPEC.COLOR_PAPER);
u.commentHead = this.txt(38,1182,'COMMENTS',21,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setDepth(11);
u.commentRows=[];
for(let i=0;i<5;i++){
const y=1222+i*48;
const icon=this.add.image(62,y+20,'face-fan').setDisplaySize(40,40).setDepth(11).setVisible(false);
const t=this.txt(92,y,'',32,SPEC.COLOR_PAPER_CSS).setDepth(11);
u.commentRows.push({icon,t});
}
// ===== アクション帯 (1464..1688): 主要ボタンは常に同じ位置 =====
u.area=this.add.container(0,0).setDepth(20);
u.fx=this.add.container(0,0).setDepth(40);
u.dark=this.add.rectangle(W/2,H/2,W,H,0x000000).setAlpha(0).setDepth(50);
u.flash=this.add.rectangle(W/2,H/2,W,H,0xffffff).setAlpha(0).setDepth(51);
u.edgeL=this.add.rectangle(14,H/2,28,H,0xff3b52).setAlpha(0).setDepth(49);
u.edgeR=this.add.rectangle(W-14,H/2,28,H,0xff3b52).setAlpha(0).setDepth(49);
u.word=this.txt(W/2,444,'',96,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5).setAlpha(0).setDepth(60);
u.word.setStroke('#0d0d12',10);
// 固定サイドボタン (タイトルへ / 早送り): 画面が変わっても位置は動かない
u.titleBtn=this.fixedButton(84,1572,136,96,'タイトル',24,()=>{ saveRun(); if(window.BGM) BGM.setMode('normal'); this.showTitle(); });
u.ffBtnG=this.add.graphics().setDepth(21);
this.drawSlash(u.ffBtnG,628,1524,136,96,16,0x2a2140,3,SPEC.COLOR_PAPER);
u.ffLbl=this.txt(696,1552,'早送り OFF',24,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5,0).setDepth(22);
u.ffZone=this.add.zone(696,1572,136,96).setInteractive();
u.ffZone.on('pointerdown',()=>{ Snd.ensure(); Snd.press(); this.setFF(this.baseScale===1); });
this.busy=false;
}
setFixedVisible(v){
const u=this.ui;
[u.titleBtn,u.ffBtnG,u.ffLbl].forEach(o=>{ if(o) o.setVisible(v); });
if(u.ffZone){ if(v) u.ffZone.setInteractive(); else u.ffZone.disableInteractive(); }
}
// タイトルではステージのクローム (HUD・枠・コメント・能力行) を丸ごと出さない
setChromeVisible(v){ const u=this.ui;
[u.hudG,u.panelG,u.commentG,u.commentHead,u.reelsG,u.danmakuLayer,u.status,u.status2,u.abilLabel,u.totalTxt,u.meterFrame,u.starImg,u.starTxt,u.meterTxt,u.meterBar,u.dayTxt,u.daySub,u.classTxt,u.holdStar,u.meterLabel,u.meterBarBg,u.meterTicks,u.bandLbl].forEach(o=>{ if(o) o.setVisible(v); });
u.rows.forEach(r=>r.setVisible(v));
if(u.chara) u.chara.setVisible(v); if(u.charaFallback) u.charaFallback.setVisible(v);
if(!v){ u.statusChip.clear(); u.commentRows.forEach(r=>{ r.icon.setVisible(false); r.t.setVisible(false); }); }
else u.commentRows.forEach(r=>{ r.t.setVisible(true); });
}
// サブ画面 (割り振り/方針/分かれ道) の間だけ、見出しと競合するステージ要素を退避する
hideStageChrome(){ const u=this.ui;
[u.status,u.status2].forEach(o=>o.setVisible(false)); u.statusChip.clear();
u.commentG.setVisible(false); u.commentHead.setVisible(false);
u.commentRows.forEach(r=>{ r.icon.setVisible(false); r.t.setVisible(false); });
if(u.chara) u.chara.setVisible(false); if(u.charaFallback) u.charaFallback.setVisible(false);
}
fixedButton(x,y,w,h,label,size,onTap){
const cont=this.add.container(x,y).setDepth(21);
const g=this.add.graphics(); const pts=this.drawSlash(g,-w/2,-h/2,w,h,16,0x2a2140,3,SPEC.COLOR_PAPER);
const t=this.txt(0,-size/2-4,label,size,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5,0);
cont.add([g,t]);
g.setInteractive(new Phaser.Geom.Polygon(pts), Phaser.Geom.Polygon.Contains);
g.on('pointerdown',()=>{ Snd.ensure(); Snd.press(); if(onTap) onTap(); });
return cont;
}
drawRoomSilhouette(){
// 生成背景の下に常設する部屋シルエット (棚・モニタ・照明・マイクをベタ+ハーフトーンで)
const g=this.add.graphics().setDepth(1);
g.fillStyle(0x191223,1); g.fillRect(8,196,764,496);
g.fillStyle(0x241a33,1);
g.fillRect(36,250,180,10); g.fillRect(36,320,180,10); // 棚
g.fillRect(52,272,34,44); g.fillRect(100,268,26,48); g.fillRect(150,276,44,40); // 棚の小物
g.fillRect(300,300,220,140); // モニタ
g.fillStyle(SPEC.COLOR_MAIN,0.25); g.fillRect(312,312,196,116);
g.fillStyle(0x241a33,1);
g.fillRect(398,440,14,60); // モニタ脚
g.fillRect(120,470,520,16); // デスク
g.fillRect(560,330,10,120); g.fillCircle(566,322,16); // マイクアーム+マイク
g.fillStyle(SPEC.COLOR_MAIN,0.5); g.fillRect(36,214,300,6); // 照明ライン
g.fillStyle(0xffffff,0.05); for(let x=30;x<760;x+=30) for(let y=210;y<680;y+=30) g.fillCircle(x,y,3.5);
this.ui.roomSilhouette=g;
}
drawCharaFallback(expr){
const g=this.ui.charaFallback; g.clear();
g.fillStyle(0x0d0d12,0.9); g.fillCircle(606,330,86); g.fillRect(520,400,172,180); // 頭+体シルエット
g.fillStyle(SPEC.COLOR_MAIN,1); g.fillRect(538,392,136,10); // ネオンピンクの差し色
g.fillStyle(0xf5f2ea,1);
if(expr==='joy'){ g.fillCircle(576,326,7); g.fillCircle(636,326,7); }
else if(expr==='sad'){ g.fillRect(566,322,18,5); g.fillRect(628,322,18,5); }
else { g.fillCircle(576,326,6); g.fillCircle(636,326,6); }
}
setChara(expr){
const u=this.ui, key='chara-'+expr;
if(u.chara && this.textures.exists(key)){ u.chara.setTexture(key); u.chara.setVisible(true); u.charaFallback.clear();
u.chara.setScale(492/u.chara.height);
this.tweens.add({targets:u.chara,scale:u.chara.scale*1.04,duration:130,yoyo:true,ease:'Quad.easeOut'});
} else if(!u.chara){ this.drawCharaFallback(expr); }
}
setStageBg(which){
const u=this.ui;
if(which==='stage' && u.bgStage){ this.tweens.add({targets:u.bgStage,alpha:1,duration:400}); if(u.bgRoom) this.tweens.add({targets:u.bgRoom,alpha:0.25,duration:400}); }
else { if(u.bgStage) this.tweens.add({targets:u.bgStage,alpha:0,duration:400}); if(u.bgRoom) this.tweens.add({targets:u.bgRoom,alpha:1,duration:400}); }
}
stageFlicker(on){
if(this._flickerEv){ this._flickerEv.remove(); this._flickerEv=null; }
if(on){ this._flickerEv=this.time.addEvent({delay:180,loop:true,callback:()=>{ this.ui.stageGlow.setAlpha(Math.random()<0.5?0.10:0.22); }}); }
else this.ui.stageGlow.setAlpha(0);
}
// ---------- コメント (専用枠の中だけに流す) ----------
pushComment(faceKey, text, color){
this.comments.push({faceKey, text, color:color||'#f5f2ea'});
if(this.comments.length>40) this.comments.shift();
this.renderComments();
}
log(msg,color){ this.pushComment(null,'▶ '+msg, color||'#cfc4d8'); }
renderComments(){
const rows=this.ui.commentRows, list=this.comments.slice(-5);
rows.forEach((r,i)=>{
const c=list[i];
if(!c){ r.icon.setVisible(false); r.t.setText(''); return; }
if(c.faceKey && this.textures.exists(c.faceKey)){ r.icon.setTexture(c.faceKey); r.icon.setVisible(true); }
else r.icon.setVisible(false);
r.t.setFontSize(32); r.t.setText(c.text); r.t.setColor(c.color);
r.t.setX(c.faceKey? 92: 40);
const maxCW=W-70-r.t.x;
this.fitText(r.t, maxCW, 24);
if(r.t.width>maxCW){ let str=c.text; while(str.length>4 && r.t.width>maxCW){ str=str.slice(0,-1); r.t.setText(str+'…'); } }
});
}
refreshHeader(){
const u=this.ui;
if(!G){ u.dayTxt.setText(''); u.daySub.setText(''); return; }
const d=G.day, dow=dowOf(d);
u.dayTxt.setText('DAY '+(d+1)+' / '+TOTAL_DAYS);
const polName = G.policy? (G.policy.names[G.typeKey]) : '方針未定';
u.daySub.setText((monthIdxOf(d)+1)+'ヶ月目 ・ '+DAY.weekdayNames[dow]+'曜 ・ 方針: '+polName+' ・ あと'+(TOTAL_DAYS-d-1)+'日');
const rk=currentRank(); G.lastRank=rk;
u.status.setText('フォロワー '+fmt(G.followers)+'人　順位 '+fmt(rk)+'位');
const sw=u.status.width+44; u.statusChip.clear(); u.statusChip.fillStyle(0x0d0d12,0.82); u.statusChip.fillRect(20,206,sw,86);
const tags=[]; if(G.rush) tags.push('バズ期RUSH中'); if(G.boostNext) tags.push('応援ブースト');
u.status2.setText('立場: '+roleOf()+(tags.length?'　'+tags.join(' / '):''));
this.refreshMeter();
}
refreshMeter(){
if(!G) return;
const u=this.ui, cls=SC0.classes[G.cls];
u.classTxt.setText(cls.name);
u.classTxt.setColor(cls.id==='D'?'#8f86a3': cls.id==='S'?'#ffc93c':'#f5f2ea');
u.starTxt.setText('×'+G.stars);
const b=G.borders||{b1:SC0.bordersByType[G.typeKey][0],b2:SC0.bordersByType[G.typeKey][1],b3:SC0.bordersByType[G.typeKey][2]};
const out=starOutlook(G.dayPoints,b), mm=meterMax();
u.meterBar.width=Math.max(4,288*clamp(G.dayPoints/mm,0,1));
u.meterBar.fillColor= out>=2?SPEC.COLOR_GOLD : out===1?0x2fdc80 : out===0?0x39aaff : SPEC.COLOR_MAIN;
this.drawMeterTicks(b);
const hc=G.holdColor;
if(hc){ u.holdStar.setTint(hc.color); u.holdStar.setAlpha(1); } else { u.holdStar.setTint(0xcccccc); u.holdStar.setAlpha(0.55); }
const nextB = G.dayPoints<b.b1? b.b1 : G.dayPoints<b.b2? b.b2 : G.dayPoints<b.b3? b.b3 : null;
u.bandLbl.setFontSize(22);
u.bandLbl.setText(G.dayPoints+'pt ・ 星'+(out>=0?'+':'')+out+'見込み'+(nextB? ' ・ あと'+(nextB-G.dayPoints)+'pt':' ・ 確定圏'));
this.fitText(u.bandLbl, 292, 16);
}
drawMeterTicks(b){
const u=this.ui, mm=G?meterMax():40;
u.meterTicks.clear(); u.meterTicks.lineStyle(3,0xf5f2ea,0.9);
[b.b1,b.b2,b.b3].forEach(v=>{ const x=452+288*clamp(v/mm,0,1); u.meterTicks.lineBetween(x,124,x,156); });
}
animateMeterTicks(from,to,dur,done){
const t0=Date.now();
const ev=this.time.addEvent({delay:30,loop:true,callback:()=>{
const k=clamp((Date.now()-t0)/dur,0,1);
const cur={ b1:from.b1+(to.b1-from.b1)*k, b2:from.b2+(to.b2-from.b2)*k, b3:from.b3+(to.b3-from.b3)*k };
const mm=meterMax(), u=this.ui;
u.meterTicks.clear(); u.meterTicks.lineStyle(3,0xf5f2ea,0.9);
[cur.b1,cur.b2,cur.b3].forEach(v=>{ const x=452+288*clamp(v/mm,0,1); u.meterTicks.lineBetween(x,124,x,156); });
if(k>=1){ ev.remove(); this.drawMeterTicks(to); if(done) done(); }
}});
}
refreshAbilities(){
const names=TYPES[G.typeKey].abilities, icons=TYPES[G.typeKey].icons, u=this.ui;
u.rows.forEach(r=>r.destroy()); u.rows=[];
names.forEach((name,i)=>{
const y=752+i*70, v=G.vals[i], disp=Math.round(v);
const c=this.add.container(0,0).setDepth(11);
const chip=this.add.graphics(); chip.fillStyle(0x0d0d12,1); chip.fillRoundedRect(40,y+8,54,54,10);
chip.lineStyle(2,0x3a2f4d,1); chip.strokeRoundedRect(40,y+8,54,54,10);
const ic=this.add.image(67,y+35,'icon-'+icons[i]).setDisplaySize(38,38).setTint(specMul(i)>1? SPEC.COLOR_GOLD:0xf5f2ea);
const tags=[]; if(i===G.strong)tags.push('◎'); if(i===G.weak)tags.push('△'); if(specMul(i)>1)tags.push('特');
const nm=this.txt(104,y+16,name+(tags.length?' '+tags.join(''):''),31,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'});
this.fitText(nm,204,24);
const barBg=this.add.rectangle(316,y+26,148,20,0x0d0d12).setOrigin(0,0.5);
const bar=this.add.rectangle(316,y+26,Math.max(3,148*barFrac(v)),20, disp>=70?0x4dd8e6: SPEC.COLOR_MAIN).setOrigin(0,0.5);
const val=this.txt(478,y+2,String(disp),46,SPEC.COLOR_PAPER_CSS,{fontFamily:"'Courier New',monospace",fontStyle:'bold'});
const gr=this.txt(592,y+6,gradeOf(v),42,gradeColor(v),{fontStyle:'bold'});
const reelG=this.add.graphics(); this.drawSlash(reelG,640,y+9,116,52,12,0x0d0d12,2,0x3a2f4d);
const reel=this.txt(698,y+15,'―',32,'#8f86a3').setOrigin(0.5,0);
c.add([chip,ic,nm,barBg,bar,val,gr,reelG,reel]); u.rows.push(c);
c.reel=reel; c.reelG=reelG; c.valTxt=val; c.grTxt=gr; c.bar=bar; c.rowY=y+9; c.iconImg=ic;
});
u.totalTxt.setText('総合 '+Math.round(avg()*6));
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
const t=this.txt(0, lines.length>1? -30: -26, lines[0], opts.fontSize||42, opts.textColor||SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5,0);
cont.add([sh,g,t]);
{ let fs=opts.fontSize||42; while(t.width>w-24 && fs>20){ fs-=2; t.setFontSize(fs); } }
if(lines.length>1){ const t2=this.txt(0,24,lines[1],opts.subSize||27,opts.textColor||SPEC.COLOR_PAPER_CSS).setOrigin(0.5,0); cont.add(t2);
let fs2=opts.subSize||27; while(t2.width>w-24 && fs2>18){ fs2-=2; t2.setFontSize(fs2); } }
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
mainButton(label,opts={}){ this.setFixedVisible(true); const b=this.button(W/2,1572,460,132,label,Object.assign({fontSize:46},opts));
// 先行受付の消費: 演出中に貯めたタップがあれば、このボタンを1回だけ自動で実行する
// (発火前に手動タップでボタンが消えていたら実行しない — 二重進行の防止)
if(this._tapQueue && !opts.disabled && opts.onTap && G && !G.finished){
this._tapQueue=false;
const f=opts.onTap;
this.time.delayedCall(90,()=>{ if(b.active && G && !G.finished){ Snd.press(); f(); } });
}
return b; }
choiceButtons(items){ // items: [{label, sub, color, textColor, onTap}] 2〜3個を固定位置に
this.setFixedVisible(false); // 横並び選択肢と固定サイドボタンの重なりを避ける
const n=items.length, w= n===2? 352: 240, gap=(W-80-n*w)/(n-1||1);
items.forEach((it,i)=>{ const x= 40+w/2 + i*(w+gap); this.button(x,1572,w,150,it.label+(it.sub?'\n'+it.sub:''),{color:it.color, textColor:it.textColor, fontSize:it.fontSize||36, subSize:25, onTap:it.onTap}); });
}
showWord(str,opts={}){
const w=this.ui.word;
const len=[...str].length;
const size = opts.size || (len<=2? 300: len<=3? 170: len<=5? 115: 82);
w.setFontSize(size); w.setText(str);
w.setStroke('#0d0d12', Math.round(size*VISUAL.font.strokeRatioHuge));
w.setColor(opts.color||SPEC.COLOR_PAPER_CSS);
w.setRotation(Phaser.Math.DegToRad(opts.tilt!=null?opts.tilt:VISUAL.font.tiltHugeDeg));
const hold=opts.holdMs!=null?opts.holdMs:600;
const AN=SPEC.MOTION.ANTICIPATION_WORD, OV=SPEC.MOTION.OVERSHOOT_HIT;
w.setAlpha(0.9); w.setScale(AN.scale);
this.time.delayedCall(AN.ms,()=>{
w.setAlpha(1); w.setScale(OV.from);
this.tweens.add({targets:w,scale:OV.over,duration:VISUAL.slam.slamMs,ease:VISUAL.slam.ease});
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
edgeGlow(color,holdMs){
  // 緊張の減法: 点滅 (edgeFlash) でなく、画面端が弱く灯って静かに消える。
  // 裏切り・敗北の提示に使う (全面の赤や強いシェイクの代わり。情報は落とさない)
  const L=this.ui.edgeL,R=this.ui.edgeR; L.fillColor=color; R.fillColor=color;
  this.tweens.killTweensOf([L,R]);
  L.setAlpha(0); R.setAlpha(0);
  this.tweens.add({targets:[L,R],alpha:0.32,duration:140,ease:'Quad.easeOut'});
  this.tweens.add({targets:[L,R],alpha:0,duration:520,delay:140+(holdMs||500),ease:'Quad.easeIn'});
}
badMoment(){
  // 裏切り・敗北の共通提示: エッジグロー + BGMローパス半拍 (圧だけ下げる)
  this.edgeGlow(0xff3b52, 500);
  if(window.BGM) BGM.lowpassPulse(SPEC.SE.LOWPASS_MS);
}
// ---------- 画面遷移 (SPEC.T) ----------
showTitle(){
if(this.cleanupEvent) this.cleanupEvent();
this.busy=false; this._tapQueue=false; this.clearArea();
this.setChromeVisible(false);
const u=this.ui;
const cont=this.add.container(0,0); u.area.add(cont);
const dim=this.add.rectangle(W/2,900,W,1420,0x000000).setAlpha(0.42); cont.add(dim);
if(this.textures.exists('kv')){ const kv=this.add.image(W/2,760,'kv').setDisplaySize(760,760).setAlpha(0.96); cont.add(kv); }
else { const t0=this.txt(W/2,420,'配信者人生',118,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5,0); t0.setStroke('#0d0d12',12); cont.add(t0);
const t1=this.txt(W/2,548,'スロット',150,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setOrigin(0.5,0); t1.setStroke('#0d0d12',12); cont.add(t1); }
const head=this.txt(W/2,1180,'STREAMER LIFE SLOT',30,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5,0); cont.add(head);
const sub=this.txt(W/2,1222,'90日間の配信生活 ― スタークラス S 到達率 0.3%',31,'#cfc4d8').setOrigin(0.5,0); cont.add(sub);
const saved=loadRunSave();
if(saved && !saved.finished && saved.day<TOTAL_DAYS && TYPES[saved.typeKey]){
this.mainButton('つづきから（'+(saved.day+1)+'日目）',{onTap:()=>{ if(this.tryRestore()) return; }});
const nb=this.button(W/2,1460,400,84,'はじめから',{color:0x2a2140,fontSize:30,onTap:()=>{ clearRunSave(); this.wipe(()=>this.showAlloc(null)); }});
} else {
this.mainButton('はじめる',{onTap:()=>{ this.wipe(()=>this.showAlloc(null)); }});
}
if(loadInherit()>0){ const it=this.txt(W/2,1330,'継承ポイント '+loadInherit()+'pt 保有中（才能に+'+loadInherit()+'点）',26,SPEC.COLOR_MAIN_CSS).setOrigin(0.5,0); cont.add(it); }
}
showAlloc(typeKey, alloc){
this.busy=false; this._tapQueue=false; this.clearArea();
this.hideStageChrome();
const u=this.ui;
const pool=allocPool();
let initAlloc=typeKey? (alloc||randomAlloc(TYPES[typeKey].abilities.length,pool)) : null;
const draw=(tk,al)=>{
this.clearArea();
const usedPts = al? al.reduce((a,b)=>a+b,0): 0;
const head=this.txt(44,216,'才能割り振り',56,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}); u.area.add(head);
const sub=this.txt(44,282,'TYPE SELECT — タイプと才能を決める（残り '+Math.max(0,pool-usedPts)+' 点）',26,'#cfc4d8'); sub.setName('allocSub'); u.area.add(sub);
const mnote=this.txt(44,322,'試合（土曜）の主能力は週替わり ― 全能力が順に試される',25,SPEC.COLOR_MAIN_CSS); u.area.add(mnote);
['talk','song'].forEach((k,i)=>{
const y=356+i*86, sel=(tk===k);
const g=this.add.graphics(); this.drawSlash(g,44,y,692,74,16, sel?SPEC.COLOR_MAIN:0x2a2140, 3, SPEC.COLOR_PAPER);
const t=this.txt(74,y+16,TYPES[k].label+'（能力'+TYPES[k].abilities.length+'種）',36,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'});
u.area.add([g,t]);
g.setInteractive(new Phaser.Geom.Polygon(this.slashPts(44,y,692,74,16)), Phaser.Geom.Polygon.Contains);
g.on('pointerdown',()=>{ Snd.ensure(); Snd.press(); draw(k, randomAlloc(TYPES[k].abilities.length,pool)); });
});
if(!tk){ this.mainButton('タイプを選んでください',{disabled:true}); return; }
const names=TYPES[tk].abilities;
names.forEach((name,i)=>{
const y=556+i*128;
const g=this.add.graphics(); this.drawSlash(g,44,y,692,112,18,0x17101f,3,SPEC.COLOR_PAPER); u.area.add(g);
const ic=this.add.image(84,y+56,'icon-'+TYPES[tk].icons[i]).setDisplaySize(52,52).setTint(0xf5f2ea); u.area.add(ic);
const nm=this.txt(128,y+18,name,37,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}); u.area.add(nm);
const pv=this.txt(128,y+64,'初期値 '+(al[i]*SC0.alloc.initMul)+'　伸び +'+(al[i]*10)+'%',26,'#b9aec4'); u.area.add(pv);
const val=this.txt(430,y+26,'+'+al[i],56,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}); u.area.add(val);
const minus=this.button(548,y+56,84,84,'−',{color:0x2a2140,fontSize:44,onTap:()=>{ if(al[i]>0){ al[i]--; draw(tk,al); } }});
const plus=this.button(676,y+56,84,84,'＋',{color:SPEC.COLOR_MAIN,fontSize:44,onTap:()=>{ if(al[i]<SC0.alloc.maxPerAbility && al.reduce((a,b)=>a+b,0)<pool){ al[i]++; draw(tk,al); } }});
[this.longPress(plus,()=>{ if(al[i]<SC0.alloc.maxPerAbility && al.reduce((a,b)=>a+b,0)<pool){ al[i]++; draw(tk,al); } }),
this.longPress(minus,()=>{ if(al[i]>0){ al[i]--; draw(tk,al); } })].forEach(ev=>{ if(ev) ev.remove(); });
minus.setDepth(25); plus.setDepth(25);
});
const remain=pool-al.reduce((a,b)=>a+b,0);
if(remain>0){ const w=this.txt(W/2,556+names.length*128+6,'あと '+remain+' 点 割り振ってください',28,SPEC.COLOR_MAIN_CSS).setOrigin(0.5,0); u.area.add(w);
if(Date.now()-(this._allocBlinkT||0)>600){ this._allocBlinkT=Date.now(); }
this.mainButton('割り振り中…',{disabled:true});
} else {
this.mainButton('この才能で始める',{onTap:()=>{ this.wipe(()=>this.startLife(tk,al)); }});
}
const reroll=this.button(W/2,1418,320,76,'おまかせ再抽選',{color:0x2a2140,fontSize:28,onTap:()=>{ draw(tk, randomAlloc(names.length,pool)); }});
const reset=this.button(W/2,1330,320,76,'リセット',{color:0x2a2140,fontSize:28,onTap:()=>{ draw(tk, Array(names.length).fill(0)); }});
};
draw(typeKey||null, initAlloc);
}
longPress(btn,onFire){
const holder=btn.list? btn.list[1] : null;
if(!holder || !holder.on) return null;
let timer=null, rep=null;
holder.on('pointerdown',()=>{ const t0=Date.now();
timer=setTimeout(()=>{ rep=setInterval(()=>{ if(Date.now()-t0>3000){ clearInterval(rep); return; } onFire(); }, UX.LONGPRESS.repeatMs); }, UX.LONGPRESS.delayMs);
});
const clear=()=>{ if(timer) clearTimeout(timer); if(rep) clearInterval(rep); timer=null; rep=null; };
holder.on('pointerup',clear); holder.on('pointerout',clear);
return { remove:clear };
}
showPolicy(){
this.busy=false; this._tapQueue=false; this.clearArea();
this.hideStageChrome();
const u=this.ui, mi=monthIdxOf(G.day);
const head=this.txt(44,216,(mi+1)+'ヶ月目の方針',54,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}); u.area.add(head);
const sub=this.txt(44,282,'MONTHLY POLICY — 効果はこの月だけ。数値で選ぶ',27,'#cfc4d8'); u.area.add(sub);
const stats=this.txt(44,326,'現在: クラス'+SC0.classes[G.cls].short+' / 星 '+G.stars+' / フォロワー '+fmt(G.followers)+'人',28,'#f5f2ea'); u.area.add(stats);
// 前月の方針の成果レポート (1行)。方針の効果を実測で返す
if(mi>0 && G.monthTrack){
const tr=G.monthTrack;
let rep='';
if(tr.policyId==='genre') rep=tr.policyName+'の成果: 対象能力の伸び合計 +'+Math.round(tr.genreGain)+'（通常比+8%）';
else if(tr.policyId==='regulars') rep=tr.policyName+'の成果: メーター追加 +'+tr.meterBonus+'pt ／ 裏切り被害 '+tr.betrayalLoss+'人';
else if(tr.policyId==='buzz') rep=tr.policyName+'の成果: 切り抜きバズ +'+(tr.smallBuzzPt||0)+'pt ／ 大バズ '+tr.buzzDays+'回（+'+tr.buzzBonusPt+'pt）';
else if(tr.policyId==='steady') rep=tr.policyName+'の成果: 星マイナス回避 '+tr.starGuarded+'回 ／ 伸びは通常どおりで推移';
if(rep){ const rt=this.txt(44,362,rep,26,'#4dd8e6'); u.area.add(rt); }
}
DAY.policies.forEach((p,i)=>{
const y=404+i*244;
const g=this.add.graphics(); this.drawSlash(g,44,y,692,224,22,0x17101f,3,SPEC.COLOR_PAPER); u.area.add(g);
const t=this.txt(74,y+18,p.names[G.typeKey],40,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}); u.area.add(t);
const eff=this.txt(74,y+78,p.effectText(G.typeKey),27,'#cfc4d8',{wordWrap:{width:640},lineSpacing:5}); u.area.add(eff);
const tap=this.txt(74,y+190,'タップで選択',24,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}); u.area.add(tap);
g.setInteractive(new Phaser.Geom.Polygon(this.slashPts(44,y,692,224,22)), Phaser.Geom.Polygon.Contains);
g.on('pointerdown',()=>{ Snd.ensure(); Snd.press();
G.policies[mi]=p; G.policy=p;
// 月次方針の成果トラッキング (翌月の方針画面で1行レポートを出すため)
G.monthTrack={ policyId:p.id, policyName:p.names[G.typeKey], genreGain:0, meterBonus:0, buzzDays:0, buzzBonusPt:0, starGuarded:0, betrayalLoss:0 };
saveRun();
this.log((mi+1)+'ヶ月目の方針: '+p.names[G.typeKey],'#4dd8e6');
this.dayStart(true);
});
});
}
startLife(typeKey, alloc){
G=newLife((G?G.lifeNo:0)+1, typeKey, alloc);
G.borders=rollBorders();
this.comments=[];
this.setChromeVisible(true);
this.ui.status.setVisible(true); this.ui.status2.setVisible(true);
this.ui.commentHead.setVisible(true); this.ui.abilLabel.setVisible(true); this.ui.totalTxt.setVisible(true);
this.refreshAbilities(); this.refreshHeader(); this.setChara('normal'); this.setStageBg('room');
this.log(TYPES[typeKey].label+'で配信生活スタート！（才能は結果で判明）','#4dd8e6');
if(window.BGM) BGM.start('normal');
this.showPolicy();
}
// ---------- 日次フロー ----------
dayStart(restored){
if(G.day>=TOTAL_DAYS){ this.terminal(); return; }
G.dayPoints=0;
// RUSH継続とミルストーンブーストはここで消さない (消すと夜の継続判定60%と
// checkMilestones の boostNext が翌日のスピンに届かない死にコードになる)。
// rush は settleDay の継続判定、boostNext は spin の重み適用で消費される。
G.betrayalLastDay=false;
if(!G.borders) G.borders=rollBorders();
const mi=monthIdxOf(G.day);
if(G.day%DAY.daysPerMonth===0 && !G.policies[mi]){ G.policy=null; this.refreshHeader(); saveRun(); this.showPolicy(); return; }
G.policy=G.policies[mi];
this.ui.commentG.setVisible(true); this.ui.commentHead.setVisible(true);
this.ui.commentRows.forEach(r=>{ r.t.setVisible(true); });
this.refreshHeader(); this.refreshAbilities(); this.setChara('normal'); this.setStageBg('room');
saveRun();
const kind=dayKind(G.day);
if(kind==='fork' && !G.forkShown){ this.showFork(); return; }
this.clearArea();
const dow=dowOf(G.day);
let label='スピン（'+(G.day+1)+'日目）';
let sub='';
if(kind==='giftbattle'){ label='試合の日：スピン'; sub='土曜はギフトバトル ・ 試される能力: '+TYPES[G.typeKey].abilities[Math.floor(G.matchCount/2)%G.vals.length]; }
else if(kind==='ranking'){ label='試合の日：スピン'; sub='土曜はランキング戦 ・ 試される能力: '+TYPES[G.typeKey].abilities[Math.floor(G.matchCount/2)%G.vals.length]; }
else if(kind==='stageA'||kind==='stageC'){ label='舞台の日：スピン'; sub='スピンの後に舞台イベント'; }
if(dow===0 && G.day>0) sub=(sub? sub+' ・ ':'')+'新しい週';
this.mainButton(sub? label+'\n'+sub : label,{fontSize:40, subSize:24, onTap:()=>this.spin()});
}
showFork(){
G.forkShown=true;
this.clearArea(); this.busy=false; this._tapQueue=false;
this.hideStageChrome();
const u=this.ui;
const head=this.txt(44,216,'45日目 ― 分かれ道',52,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}); u.area.add(head);
const sub=this.txt(44,282,'FORK — 中間審査も兼ねる。今の実力で事務所の目に留まるか',27,'#cfc4d8'); u.area.add(sub);
const mid=this.txt(44,336,'現在: クラス'+SC0.classes[G.cls].short+' / 星 '+G.stars+' / 順位 '+fmt(currentRank())+'位',29,'#f5f2ea'); u.area.add(mid);
const cards=[
{title:'事務所に所属する', body:'舞台の成功率が上がり、伸び ×1.20。\n審査あり: 実力が足りないと\n舞台の報酬が下がる。', key:'agency'},
{title:'個人勢で続ける', body:'伸びはそのまま。裏切りの痛みが\n半分になり、大バズの取り分は\n全部自分のもの。', key:'solo'}];
cards.forEach((c,i)=>{
const y=420+i*300;
const g=this.add.graphics(); this.drawSlash(g,44,y,692,272,22,0x17101f,3,SPEC.COLOR_PAPER); u.area.add(g);
const t=this.txt(74,y+20,c.title,42,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}); u.area.add(t);
const b=this.txt(74,y+86,c.body,30,'#cfc4d8',{lineSpacing:10}); u.area.add(b);
g.setInteractive(new Phaser.Geom.Polygon(this.slashPts(44,y,692,272,22)), Phaser.Geom.Polygon.Contains);
g.on('pointerdown',()=>{ Snd.ensure(); Snd.press();
G.agency = c.key==='agency';
this.log(G.agency? '事務所所属を選んだ（伸び×1.20・舞台の審査あり）':'個人勢で続ける（裏切り半減）','#4dd8e6');
this.dayStart(true);
});
});
}
// ---------- スピン (日次) ----------
spin(){
this.busy=true; this.seqStart=Date.now(); this._skipping=false;
this.clearArea(); this.refreshHeader();
const u=this.ui;
if(!G.rush){
const t=TYPE_P.indexOf(G.gtype), rate=RUSH_IN[clamp(Math.round((G.day+1)/7.5)-1,0,11)][t]/100/7.5;
if(Math.random()<rate){ G.rush=true; G.rushDays++;
this.showWord('バズ期RUSH',{size:110,color:'#ffe14a',holdMs:SPEC.T.RUSH_WORD.inMs-300});
Snd.rushIn(); this.stageFlicker(true);
this.log('バズ期RUSH突入！（金・虹が出やすく／継続率60%）');
}
}
if(window.BGM) BGM.setMode(G.rush? 'battle':'normal');
const n=G.vals.length, mi=monthIdxOf(G.day);
const mmBase = STAGE[clamp(Math.round((G.day+1)/7.5)-1,0,11)] * TAL_M[G.talent] * (G.rush?1.6:1) * (G.agency? CONTENT.fork.agencyMul:1)
* ((G.policy && G.policy.id==='steady')? DAY.policies[3].growthMul : 1);
const tiers=[], gains=[];
for(let i=0;i<n;i++){
// 得意/不得意は mm への倍率で効かせる (重み全体への定数倍は正規化で相殺され不発になる)
const mm = mmBase * (i===G.strong? 1.25 : i===G.weak? 0.80 : 1);
let w=BASE.map((b,k)=>b*Math.pow(mm,k));
if(G.boostNext) w=w.map((x,k)=>x*(1+0.35*k));
let tier=pickW(w);
let genreMul=1;
if(G.policy && G.policy.id==='genre' && G.policy.genreAbil[G.typeKey].includes(i)) genreMul=DAY.policies[0].genreMul;
const gain=(LO[tier]+Math.random()*(HI[tier]-LO[tier]))*(1+0.10*G.alloc[i])*specMul(i)*genreMul*DAY.gainScale;
tiers.push(tier); gains.push(gain);
}
G.boostNext=false;
if(G.monthTrack && G.policy && G.policy.id==='genre'){
G.policy.genreAbil[G.typeKey].forEach(ai=>{ G.monthTrack.genreGain+=gains[ai]; });
}

const best=Math.max(...tiers);
let revivePending=false, freezePending=false;
const dayScale=1/7.5;
if(best===6 && Math.random()<DAY.reviveRatePerRainbowDay){ revivePending=true; }
else if(Math.random()<DAY.freezeRatePerDay){ freezePending=true; }
const yoko=yokokuLevel(best);
const goldPlus=tiers.some(t=>t>=5);
const suStage=sampleSUStage(goldPlus, yoko, G.typeKey);
const crowd = yoko>=5 && Math.random()<YC.crowdRateWhenGoldYokoku;
const cutinRoll=Math.random();
const cutin = goldPlus? cutinRoll<YC.cutinSampling.whenGoldPlus : cutinRoll<YC.cutinSampling.whenNot;
const cutinType = cutin? (Math.random() < (goldPlus? YC.cutinSampling.redTelopWhenGoldPlus : YC.cutinSampling.redTelopWhenNot)? 'red':'normal') : null;
const geki = goldPlus? Math.random()<YC.gekiatsuSampling.whenGoldPlus : Math.random()<YC.gekiatsuSampling.whenNot;
const btnGrade = yoko>=6? 'bigChance' : yoko>=5? 'chance' : yoko>=4? 'normal' : null;
const chanceBtn = !!btnGrade && Math.random() < YC.chanceButton[btnGrade].appearanceRate;
const spinData={tiers,gains,yoko,suStage,crowd,cutin,cutinType,geki,goldPlus,revivePending,freezePending,best,chanceBtn,btnGrade};
this.spinState=spinData;
this.presentYokoku(spinData, ()=>this.spinVisual(spinData));
}
spinVisual(sd){
const u=this.ui, tiers=sd.tiers, gains=sd.gains;
const n=tiers.length;
// 保留変化 (星アイコンの色変化): 見込み段階ごとの色分布で決まる (YC.holdChangeImpl)
// 見込みはスピン時点の dayPoints (=0) でなく、その日のスピン伸びからの投影ptで判定する
// (dayPoints を読むと outlook が常に -1 になり緑/無ししか出ない)
if(Math.random() < YC.holdChangeImpl.activeRatePerMonth/7.5){
const projPts = Math.round(sd.gains.reduce((a,b)=>a+b,0)*DAY.ptMul + gauss()*YC.holdChangeImpl.projNoiseSd);
const out = starOutlook(projPts, G.borders);
const dist = YC.holdChangeImpl.byOutlook[String(out)] || YC.holdChangeImpl.byOutlook['0'];
const cmap = { green:3, red:4, gold:5, rainbow:6 };
let u2=Math.random(), picked=null;
for(const k of Object.keys(dist)){ u2-=dist[k]; if(u2<0){ picked=k; break; } }
// 虹は b3 を rainbowMinMarginPt 以上 超えた見込みの時だけ候補に残す
if(picked==='rainbow' && projPts < G.borders.b3 + YC.holdChangeImpl.rainbowMinMarginPt) picked='gold';
// 色決定後の一段下げノイズ (見込みと最終結果の相関を弱め、信頼度を設計帯へ寄せる)
if(picked && Math.random()<YC.holdChangeImpl.noiseDowngrade){
const down={ rainbow:'gold', gold:'red', red:'green', green:'none' };
picked = down[picked] || 'none';
}
if(picked && cmap[picked]!=null){ G.holdColor={ tier:cmap[picked], color:TIER_COLORS[cmap[picked]] }; this.refreshMeter(); }
}
let idx=0;
const stepFn=()=>{
if(idx>=n){ this.time.delayedCall(80,()=>this.stopPhase(sd)); return; }
const i=idx++;
const row=u.rows[i]; if(!row){ stepFn(); return; }
row.reel.setText('▽'); row.reel.setColor('#f5f2ea');
const reelInt=this.time.addEvent({delay:40,loop:true,callback:()=>{ row.reel.setText('+'+rnd(0,20)); Snd.tick(); }});
const dur=SPEC.T.REEL_SPIN_CYCLE + i*SPEC.T.STOP_GAP_LOW;
this.time.delayedCall(dur,()=>{ reelInt.remove(); this.stopOne(i, tiers[i], gains[i]); stepFn(); });
};
stepFn();
}
stopOne(i,tier,gain){
const u=this.ui, row=u.rows[i];
const disp=Math.round(gain);
row.reel.setText('+'+disp);
row.reel.setColor(tier===6?'#ffffff':css(TIER_COLORS[tier]));
this.drawSlash(row.reelG,640,row.rowY,116,52,12, tier>=4? TIER_COLORS[tier]:0x0d0d12, tier>=4?3:2, tier>=4?SPEC.COLOR_PAPER:0x3a2f4d);
Snd.stop(tier,i);
if(tier>=4){ vib(tier===6? SPEC.VIB.RAINBOW : tier===5? SPEC.VIB.GOLD : SPEC.VIB.RED); this.cameras.main.shake(VISUAL.shake.small.ms, VISUAL.shake.small.ampPx/780); }
if(tier===6){ this.ring(row.x+698,row.y+row.rowY+26,VISUAL.rings.rainbow[1],0xffffff); }
if(tier>=5) this.burst(row.x+698,row.y+row.rowY+26, tier===6? 10:5, tier===6? RAINBOW: GOLDS);
const from=G.vals[i]; G.vals[i]+=gain;
const t0=Date.now(), dur=220;
const ev=this.time.addEvent({delay:30,loop:true,callback:()=>{
const k=clamp((Date.now()-t0)/dur,0,1), v=from+(G.vals[i]-from)*k;
row.valTxt.setText(String(Math.round(v)));
row.bar.width=Math.max(3,148*barFrac(v));
if(k>=1){ ev.remove(); row.valTxt.setText(String(Math.round(G.vals[i]))); row.grTxt.setText(gradeOf(G.vals[i])); row.grTxt.setColor(gradeColor(G.vals[i])); }
}});
if(gain>=2){ row.iconImg.setTint(SPEC.COLOR_GOLD); this.time.delayedCall(600,()=>row.iconImg.setTint(specMul(i)>1?SPEC.COLOR_GOLD:0xf5f2ea)); }
}
stopPhase(sd){
const totalEl=this.ui.totalTxt;
const fromAvg=parseInt((totalEl.text.match(/\d+/)||['0'])[0],10);
const toAvg=Math.round(avg()*6);
const t0=Date.now(), dur=SPEC.T.COUNTUP_TIME;
Snd.tone(440,0.05,'square',-24);
const ev=this.time.addEvent({delay:33,loop:true,callback:()=>{
const k=clamp((Date.now()-t0)/dur,0,1), v=Math.round(fromAvg+(toAvg-fromAvg)*k);
totalEl.setText('総合 '+v);
if(k>0 && k<1 && Math.random()<0.6) Snd.countTick(Math.floor(k*10));
if(k>=1){ ev.remove(); }
}});
if(sd.freezePending){ this.time.delayedCall(dur+120,()=>this.freezeSeq(sd)); return; }
if(sd.revivePending){ this.time.delayedCall(dur+120,()=>this.reviveSetup(sd)); return; }
this.afterReels(sd);
}
presentYokoku(sd, done){
const u=this.ui;
const frameFlash=(color,dur)=>{ const g=u.frameG; g.clear(); this.drawSlash(g,8,196,764,496,24,null,10,color);
this.tweens.add({targets:g,alpha:0,duration:dur,onComplete:()=>{ g.clear(); g.setAlpha(1); }}); };
const runSU=(stage,cb)=>{
if(stage<=0){ cb(); return; }
const V=VISUAL.su;
const labels={1:'いつも通り',2:'ざわつく気配',3:'ざわ…ざわ…',4:'ざわざわざわ！',5:'異様なざわつき'};
const counts={1:0,2:6,3:12,4:20,5:28};
const texts=[];
for(let i=0;i<counts[stage];i++){
const t=this.txt(rnd(40,560), rnd(230,640), CROWD_WORDS[rnd(0,CROWD_WORDS.length-1)], rnd(24,36), '#f5f2ea',{fontStyle:'bold'});
t.setDepth(55); t.setAlpha(0.85); u.fx.add(t); texts.push(t);
this.tweens.add({targets:t,y:t.y-40,alpha:0,duration:rnd(700,1200),delay:rnd(0,300)});
}
if(stage>=2){ const w=this.txt(W/2,300,labels[stage], stage>=4?64:44, stage>=4?'#ffc93c':'#f5f2ea',{fontStyle:'bold'}).setOrigin(0.5,0).setDepth(56);
w.setStroke('#0d0d12',8); u.fx.add(w);
this.tweens.add({targets:w,alpha:0,duration:900,delay:700,onComplete:()=>w.destroy()}); }
Snd.yokoku(Math.min(5,stage+1));
this.time.delayedCall(400+stage*V.stepIntervalMs,()=>{ texts.forEach(t=>t.destroy()); cb(); });
};
const runCutin=(type,cb)=>{
const V=VISUAL.cutin;
if(window.BGM) BGM.duck(SPEC.SE.DUCK_MS); // カットイン確定の直前: BGMを半拍落とす (帯の着地で戻る)
const bh=H*V.bandHeightRatio;
const cont=this.add.container(0,0).setDepth(57); u.fx.add(cont);
const g=this.add.graphics();
g.fillStyle(type==='red'?0xff3b52:0x0d0d12,0.96); g.fillPoints(this.slashPts(-40,444-bh/2,W+80,bh,40),true);
g.lineStyle(4,SPEC.COLOR_PAPER,1); g.strokePoints(this.slashPts(-40,444-bh/2,W+80,bh,40),true);
const mainTxt = type==='red'? '今、魅せるとき' : V.texts[rnd(0,V.texts.length-1)];
const t=this.txt(W/2,444-42,mainTxt,64,SPEC.COLOR_PAPER_CSS,{fontFamily:VISUAL.font.familyMincho,fontStyle:'bold'}).setOrigin(0.5);
t.setRotation(Phaser.Math.DegToRad(VISUAL.font.tiltBandDeg));
const sub=this.txt(W/2,444+58, type==='red'?'― 次回予告・赤 ―':'― 次回予告 ―',30, type==='red'? SPEC.COLOR_PAPER_CSS : SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setOrigin(0.5);
cont.add([g,t,sub]); cont.setX(-W);
Snd.gold();
this.tweens.add({targets:cont,x:0,duration:V.slideMs,ease:'Cubic.easeOut'});
this.cameras.main.shake(VISUAL.shake.xl.ms, VISUAL.shake.xl.ampPx/780);
this.time.delayedCall(V.timeMs,()=>{ this.tweens.add({targets:cont,x:W,duration:180,ease:'Cubic.easeIn',onComplete:()=>{ cont.destroy(); cb(); }}); });
};
const runCrowd=(cb)=>{
const V=VISUAL.crowd;
const golden = sd.yoko>=6;
const count=Math.round(rnd(V.count[0],V.count[1]) * (golden? V.goldCountMul:1));
for(let i=0;i<count;i++){
const word=CROWD_WORDS[rnd(0,CROWD_WORDS.length-1)];
const isGold=golden && Math.random()<0.3;
const t=this.txt(rnd(20,W-140), H+rnd(0,300), word, V.itemFontPx, isGold? SPEC.COLOR_GOLD_CSS : (Math.random()<0.4? SPEC.COLOR_MAIN_CSS : SPEC.COLOR_PAPER_CSS),{fontStyle:'bold'});
t.setBackgroundColor('rgba(13,13,18,0.65)'); t.setPadding(10,4,10,4); t.setDepth(56);
u.fx.add(t);
this.tweens.add({targets:t,y:-80,duration:V.traverseMs*(0.85+Math.random()*0.3),delay:Math.random()*500,ease:'Linear',onComplete:()=>t.destroy()});
}
Snd.fanfare();
this.time.delayedCall(V.traverseMs+500,cb);
};
const runChance=(cb)=>{
if(!sd.chanceBtn){ cb(); return; }
const V=VISUAL.chanceButton, grade=sd.btnGrade;
this.skipLocked=true; // ボタン表示中はスキップで飛ばさない (UX)
const cont=this.add.container(W/2,612).setDepth(58); u.fx.add(cont);
const g=this.add.graphics();
const pts=this.drawSlash(g,-V.sizePx/2,-75,V.sizePx,150,24,SPEC.COLOR_MAIN,4,SPEC.COLOR_PAPER);
const t=this.txt(0,-44, grade==='bigChance'? '押せ！！':'押せ！', V.fontPx, SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}).setOrigin(0.5,0);
cont.add([g,t]);
const pulse=this.tweens.add({targets:cont,scale:1.06,duration:V.pulseMs,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
let resolved=false;
const finish=(pressed)=>{
if(resolved) return; resolved=true; this.skipLocked=false; pulse.stop();
if(pressed){ Snd.press(); vib(SPEC.VIB.BUTTON);
if(Math.random()<YC.chanceButton.pressBoostRate){ // 演出専用パラメータ (当否には関与しない)
this.flashWhite(0.5,200); this.burst(W/2,612,40,GOLDS); Snd.gold(); this.showWord('熱い！',{holdMs:300,size:110}); }
}
this.tweens.add({targets:cont,alpha:0,scale:0.8,duration:160,onComplete:()=>{ cont.destroy(); cb(); }});
};
g.setInteractive(new Phaser.Geom.Polygon(pts), Phaser.Geom.Polygon.Contains);
g.on('pointerdown',()=>finish(true));
this.time.delayedCall(V.windowMs,()=>finish(false));
};
const seq=[];
if(sd.yoko>=2) seq.push(cb=>{ Snd.yokoku(sd.yoko); frameFlash(TIER_COLORS[sd.yoko], 900);
if(sd.yoko>=4){ this.showWord(sd.yoko===6?'虹の予感':'熱い予感！',{size:sd.yoko===6?110:92,color:sd.yoko===6?'#ffffff':css(TIER_COLORS[sd.yoko]),holdMs:520}); }
this.time.delayedCall(650,cb); });
seq.push(cb=>runSU(sd.suStage,cb));
if(sd.crowd) seq.push(cb=>runCrowd(cb));
else if(sd.cutin) seq.push(cb=>runCutin(sd.cutinType,cb));
if(sd.geki) seq.push(cb=>{ const pt=this.add.tileSprite(W/2,444,W,496,'pattern').setAlpha(0).setDepth(6); u.fx.add(pt);
this.tweens.add({targets:pt,alpha:0.85,duration:150});
this.showWord('激アツ柄！',{size:96,color:SPEC.COLOR_MAIN_CSS,holdMs:420});
Snd.yokoku(5); this.time.delayedCall(800,()=>{ this.tweens.add({targets:pt,alpha:0,duration:250,onComplete:()=>pt.destroy()}); cb(); }); });
seq.push(cb=>runChance(cb));
let i=0; const next=()=>{ if(i>=seq.length){ done(); return; } const f=seq[i++]; f(next); };
next();
}
freezeSeq(sd){
const F=SPEC.T.FREEZE_SEQ, u=this.ui;
// 回転 → 電源落ち+黒+停止1700ms (無音が信号) → 爆発 → 余韻 (RE §4.3 / SPEC.T.FREEZE_SEQ)
Snd.cut();
BGM.duckSilence(true);
this.skipLocked=true;
this.tweens.add({targets:u.dark,duration:60,alpha:1});
this.time.delayedCall(F.stillMs,()=>{
this.skipLocked=false;
G.freezeSeen=true;
const gain=DAY.freezeGain;
G.vals=G.vals.map(v=>v+gain);
this.refreshAbilities();
u.dark.setAlpha(0);
BGM.duckSilence(false);
this.time.delayedCall(F.boomDelayMs,()=>{
Snd.boom();
this.flashWhite(SPEC.FLASH_ALPHA.white, 300);
this.cameras.main.shake(VISUAL.shake.xl.ms, VISUAL.shake.xl.ampPx/780*1.6);
vib(SPEC.VIB.REVIVE_BOOM);
this.burst(W/2,444,140,RAINBOW,1.6);
this.ring(W/2,444,VISUAL.rings.rainbow[0],0xffffff);
this.showWord('フリーズ',{size:170,holdMs:900});
});
this.setChara('buzz'); this.stageFlicker(true);
this.log('フリーズ発生！ 全能力 +'+gain+'（伝説級）','#ffc93c');
this.time.delayedCall(F.afterglowMs,()=>this.afterReels(sd,true));
});
}
reviveSetup(sd){
const n=G.vals.length;
const ri=sd.tiers.indexOf(6);
if(ri<0){ this.afterReels(sd); return; }
G.vals[ri]-=sd.gains[ri];
const row=this.ui.rows[ri];
if(row){ row.reel.setText('+0'); row.reel.setColor('#8f86a3'); }
this.refreshAbilities();
this.time.delayedCall(300,()=>this.reviveSeq(sd,ri));
}
reviveSeq(sd,ri){
const R=SPEC.T.REVIVE_SEQ, u=this.ui;
// フリッカー520 → プツン560 → 暗転無音1350 → 爆発 → 表示 (RE §4.3 / SPEC.T.REVIVE_SEQ)
this.setChara('sad');
for(let i=0;i<3;i++) this.time.delayedCall(i*(R.flickerMs/3),()=>{ u.dark.setAlpha(i%2?0.5:0.15); });
this.time.delayedCall(R.flickerMs,()=>{
Snd.cut(); BGM.duckSilence(true);
this.time.delayedCall(R.cutMs,()=>{
this.skipLocked=true;
this.tweens.add({targets:u.dark,duration:80,alpha:1});
this.time.delayedCall(R.darkMs,()=>{
this.skipLocked=false;
G.reviveCount++;
const gain=sd.gains[ri];
G.vals[ri]+=gain;
this.refreshAbilities();
u.dark.setAlpha(0);
BGM.duckSilence(false);
Snd.boom();
this.flashWhite(SPEC.FLASH_ALPHA.white, 300);
this.cameras.main.shake(VISUAL.shake.xl.ms, VISUAL.shake.xl.ampPx/780*1.6);
vib(SPEC.VIB.REVIVE_BOOM);
this.burst(W/2,444,240,RAINBOW,1.5);
[0,110,220].forEach((d,i)=>this.ring(W/2,444, i===0? VISUAL.rings.rainbow[0]:VISUAL.rings.rainbow[1], RAINBOW[i%7], d));
this.showWord('復活',{size:200,holdMs:900});
this.setChara('buzz'); this.stageFlicker(true);
this.log('復活！ 虹が戻ってきた','#ffc93c');
this.showComments('rainbow');
this.time.delayedCall(R.displayMs-1300,()=>this.afterReels(sd,true));
});
});
});
}
afterReels(sd, legendary){
if(this.stageFlicker && !G.rush) this.stageFlicker(false);
let pts=Math.round(sd.gains.reduce((a,b)=>a+b,0)*DAY.ptMul);
if(Math.random()<DAY.giftInterruptRate){ pts+=DAY.giftInterruptPt; Snd.gift(2); this.log('応援ギフトが届いた +'+DAY.giftInterruptPt+'pt'); }
// バズ狙いの日次レバー: 切り抜きバズ (小) でメーターが跳ねる日がある
if(G.policy && G.policy.id==='buzz' && Math.random()<DAY.policies[2].smallBuzzRate){
pts+=DAY.policies[2].smallBuzzPt;
if(G.monthTrack) G.monthTrack.smallBuzzPt=(G.monthTrack.smallBuzzPt||0)+DAY.policies[2].smallBuzzPt;
this.log('切り抜きが伸びている +'+DAY.policies[2].smallBuzzPt+'pt',SPEC.COLOR_MAIN_CSS);
}
if(G.policy && G.policy.id==='regulars'){ const before=pts; pts=Math.round(pts*DAY.policies[1].meterMul);
if(G.monthTrack) G.monthTrack.meterBonus+=pts-before; }
G.dayPoints+=pts;
this.refreshMeter();
if(sd.best>=4) this.setChara(sd.best>=6?'buzz':'joy');
else if(sd.best<=1) this.setChara('sad');
const kind=dayKind(G.day);
const cont=()=>{
if(kind==='giftbattle'||kind==='ranking') this.matchEvent(kind);
else if(kind==='stageA'||kind==='stageC') this.stageEvent(kind);
else this.settleDay();
};
if(kind==='normal'||kind==='fork'){ cont(); return; }
this.clearArea();
this.busy=false;
this.mainButton('イベントへ進む',{onTap:()=>{ this.busy=true; cont(); }});
}

// ---------- 夜の確定 (日次メーター判定) ----------
settleDay(){
this.busy=true; this.seqStart=Date.now(); this._skipping=false;
this.clearArea();
this.resolveBetrayal();
this.showComments(null);
this.updateRivals();
this.checkMilestones();
const from=G.borders;
const to=rollBorders();
this.time.delayedCall(260,()=>{
this.log('ボーダー最終更新（今夜の予告）','#cfc4d8');
this.animateMeterTicks(from,to,300,()=>{
G.borders=to;
let delta=starOutlook(G.dayPoints,to);
if(delta<0 && G.policy && G.policy.id==='steady' && Math.random()<DAY.policies[3].starGuardRate){
delta=0; if(G.monthTrack) G.monthTrack.starGuarded++;
this.log('地盤固めが効いた ― 星は減らなかった','#4dd8e6');
}
G.stars=Math.max(0,G.stars+delta);
G.starHistory.push(delta); G.starTrail.push(G.stars);
const oldCls=G.cls; G.cls=starClassOf(G.stars);
if(delta>0) Snd.starPlus(); else if(delta<0) Snd.starMinus();
this.refreshMeter();
const endDay=()=>{
if(G.rush){
if(Math.random()<0.6){ this.log('バズ期RUSH継続！（継続率60%）'); }
else { G.rush=false; this.stageFlicker(false); if(window.BGM) BGM.setMode('normal'); this.log('バズ期RUSH終了'); }
}
G.day++;
this.busy=false;
if(G.day>=TOTAL_DAYS){ this.terminal(); return; }
this.dayStart();
};
if(G.cls>oldCls){ // 最格の確定の直前: BGMを半拍落として空白を作ってから昇格演出に入る
if(window.BGM) BGM.duck(SPEC.SE.DUCK_MS);
this.time.delayedCall(SPEC.SE.DUCK_MS,()=>this.classFx(true,endDay)); }
else if(G.cls<oldCls){ this.classFx(false,endDay); }
else this.time.delayedCall(300,endDay);
});
});
}
classFx(up,done){
const cls=SC0.classes[G.cls];
if(up){
Snd.fanfare();
this.showWord(cls.short+'クラス昇格！',{size:104,color: cls.id==='S'? '#ffc93c':SPEC.COLOR_MAIN_CSS,holdMs:700});
const pt=this.add.tileSprite(W/2,444,W,496,'pattern').setAlpha(0).setDepth(6); this.ui.fx.add(pt);
this.tweens.add({targets:pt,alpha:0.7,duration:200});
this.burst(W/2,444,60,GOLDS,1.2);
this.setChara('joy');
this.time.delayedCall(1100,()=>{ this.tweens.add({targets:pt,alpha:0,duration:300,onComplete:()=>pt.destroy()}); if(done)done(); });
} else {
Snd.bad();
this.showWord('クラス降格…',{size:88,color:'#8f86a3',holdMs:600});
this.setChara('sad');
this.time.delayedCall(800,()=>{ if(done)done(); });
}
}
resolveBetrayal(){
if(G.betrayalLastDay) return;
const B=DAY.betrayal;
const rateMul = (G.policy && G.policy.id==='buzz')? DAY.policies[2].betrayalRateMul : 1;
let happened=null;
if(G.day>=B.midFromDay && !G.midBetrayalSeen && Math.random()<B.midRate*rateMul){ happened='mid'; G.midBetrayalSeen=true; }
else if(Math.random()<B.smallRate*rateMul){ happened='small'; }
if(happened){
G.betrayalSeen=true; G.betrayalLastDay=true;
const foreshadow = G.betrayalPlan==='foreshadow';
if(foreshadow) G.betrayalPlan=null;
let lossRate = happened==='mid'? B.midLoss[0]+Math.random()*(B.midLoss[1]-B.midLoss[0]) : B.smallLoss[0]+Math.random()*(B.smallLoss[1]-B.smallLoss[0]);
if(G.policy && G.policy.id==='regulars') lossRate*=DAY.policies[1].betrayalMul;
if(!G.agency) lossRate*=CONTENT.fork.soloBetrayalMul;
const loss=Math.floor(G.followers*lossRate);
G.followers=Math.max(1,G.followers-loss);
if(G.monthTrack) G.monthTrack.betrayalLoss+=loss;
Snd.bad(); this.badMoment(); this.setChara('sad');
this.log('裏切り発生（'+(happened==='mid'?'大':'小')+'）: フォロワー -'+fmt(loss)+'人'+(foreshadow?'（予兆どおり）':''),'#ff3b52');
if(Math.random()<0.7) this.pushComment('face-fan', CONTENT.defenseWords[rnd(0,CONTENT.defenseWords.length-1)], '#4dd8e6');
return;
}
if(!G.buzzSeen && Math.random()<B.buzzRate*((G.policy && G.policy.id==='buzz')? DAY.policies[2].buzzMul : 1)){
G.buzzSeen=true;
const gainRate=B.buzzGain[0]+Math.random()*(B.buzzGain[1]-B.buzzGain[0]);
const gain=Math.floor(G.followers*gainRate)+10;
G.followers+=gain; G.venueBonus+=Math.round(gain*0.3);
Snd.rainbow(); this.setChara('buzz');
this.log('大バズ！ フォロワー +'+fmt(gain)+'人',SPEC.COLOR_MAIN_CSS);
// バズ狙いの星レバー: 大バズ発生日はメーターにも +buzzStarPt (方針に星への作用を持たせる)
if(G.policy && G.policy.id==='buzz'){ const bp=DAY.policies[2].buzzStarPt; G.dayPoints+=bp; if(G.monthTrack){ G.monthTrack.buzzDays++; G.monthTrack.buzzBonusPt+=bp; }
this.log('バズ狙い的中 ― メーター +'+bp+'pt',SPEC.COLOR_MAIN_CSS); }
return;
}
if(Math.random()<B.foreshadowRate && !G.betrayalPlan){ G.betrayalPlan='foreshadow'; this.pushComment('face-fan', CONTENT.foreshadowLine, '#b9aec4'); }
}
updateRivals(){
G.rivals.forEach(r=>{ const g=r.growth[0]+Math.random()*(r.growth[1]-r.growth[0]); r.followers=Math.round(r.followers*Math.pow(g,DAY.gainScale)); });
}
checkMilestones(){
MILESTONES.forEach(m=>{
if(G.followers>=m && !G.milestonesHit.has(m)){
G.milestonesHit.add(m);
G.boostNext=true;
Snd.gold();
this.log('フォロワー'+fmt(m)+'人突破！ 次の日ブースト');
this.pushComment('face-fan','フォロワー'+fmt(m)+'人おめでとう！');
}
});
const bestRival=Math.max(...G.rivals.map(r=>r.followers));
G.rivalPassedAtFinal = G.followers>bestRival;
}
// ---------- コメント生成 ----------
showComments(forceKind){
const C=CONTENT;
let kind=forceKind;
if(!kind){
const bt=this.spinState? this.spinState.best:0;
kind = bt>=6?'rainbow': bt>=5?'gold': bt>=4?'good':'normal';
if(G.betrayalLastDay) kind='defense';
}
const counts=C.commentCount[kind]||C.commentCount.normal;
let num=rnd(counts[0],counts[1]);
const temp = G.betrayalLastDay? 0 : (avg()>=55?3: avg()>=42?2: avg()>=28?1:0);
const speakers=[];
const regN=Math.round(num*C.fanRegularShare), quasiN=Math.round(num*0.15);
for(let i=0;i<regN;i++) speakers.push({name:C.fansRegular[rnd(0,C.fansRegular.length-1)],face:'face-fan'});
for(let i=0;i<quasiN;i++) speakers.push({name:C.fansQuasi[rnd(0,C.fansQuasi.length-1)],face:'face-fan'});
while(speakers.length<num) speakers.push({name:C.fansOther[rnd(0,C.fansOther.length-1)],face:'face-fan'});
speakers.sort(()=>Math.random()-0.5);
const shown=speakers.slice(-5);
shown.forEach(sp=>{
const words = G.betrayalLastDay? C.defenseWords : C.commentWords[temp];
const w=words[rnd(0,words.length-1)];
this.pushComment(sp.face, sp.name+': '+w, G.betrayalLastDay? '#4dd8e6':'#f5f2ea');
});
if(G.betrayalLastDay && !shown.some(s=>C.fansRegular.includes(s.name))){
this.pushComment('face-fan', C.fansRegular[0]+': '+C.defenseWords[0], '#4dd8e6');
}
}
// ---------- 終端・結果 ----------
terminal(){
this.busy=true; this._tapQueue=false; this.clearArea();
const finalAvg=avg();
const score=finalAvg*6 + roleBonus()*8 + Math.min(40, Math.log10(Math.max(1,G.followers))*10);
const rank=currentRank();
G.finalScore=Math.round(score); G.finalRank=rank; G.finalClass=G.cls; G.finished=true;
clearRunSave();
const inherit=SC0.inheritPointsByClass[G.cls];
saveInherit(loadInherit()+inherit);
if(G.finalClass===4 && window.BGM) BGM.duck(SPEC.SE.DUCK_MS); // 結果カード最高評価 (S) の直前の空白
this.time.delayedCall(400,()=>this.bandWipeResult());
}
bandWipeResult(){
const band=this.add.rectangle(-420,H/2,340,2600,SPEC.COLOR_MAIN).setRotation(-0.14).setDepth(70);
const band2=this.add.rectangle(-560,H/2,180,2600, G.finalClass===4? SPEC.COLOR_GOLD: SPEC.COLOR_PAPER).setRotation(-0.14).setDepth(70);
this.tweens.add({targets:[band,band2],x:'+=1500',duration:380,ease:'Cubic.easeIn'});
this.time.delayedCall(380,()=>{ this.showResult();
this.tweens.add({targets:[band,band2],x:'+=1500',duration:380,ease:'Cubic.easeOut',onComplete:()=>{ band.destroy(); band2.destroy(); }}); });
}
showResult(){
this.clearArea(); this.busy=false;
this.setChromeVisible(false);
this.stageFlicker(false);
// 結果画面では能力行・コメント・ステータスを隠し、結果の面だけを見せる
this.ui.rows.forEach(r=>r.setVisible(false));
this.ui.commentRows.forEach(r=>{ r.icon.setVisible(false); r.t.setText(''); });
this.ui.status.setVisible(false); this.ui.status2.setVisible(false); this.ui.statusChip.clear();
this.ui.commentHead.setVisible(false); this.ui.abilLabel.setVisible(false); this.ui.totalTxt.setVisible(false);
if(window.BGM) BGM.setMode('normal');
const u=this.ui, cls=SC0.classes[G.finalClass];
const rainbowTop = G.finalClass===4 && G.finalRank<=SC0.rainbowRankWithin;
if(rainbowTop){ this.setChara('buzz'); this.stageFlicker(true); }
else this.setChara(G.finalClass>=2?'joy': G.finalClass===0?'sad':'normal');
const cont=this.add.container(0,0); u.area.add(cont);
{ const topG=this.add.graphics(); this.drawSlash(topG,32,200,716,204,18,0x120d18,3,SPEC.COLOR_PAPER); cont.add(topG); }
const head=this.txt(44,214,'RESULT ― 90日間の記録',34,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}); cont.add(head);
const big=this.txt(44,252,cls.name+' 到達',96, rainbowTop?'#ffffff': (cls.id==='S'?'#ffc93c':'#f5f2ea'),{fontStyle:'bold'}); cont.add(big);
const line=this.txt(44,368,'最終順位 '+fmt(G.finalRank)+'位 / 120,000人 ・ フォロワー '+fmt(G.followers)+'人 ・ 星 '+G.stars,31,'#f5f2ea'); cont.add(line);
// ハイライト枠
const hl=this.highlightLine();
const hg=this.add.graphics(); this.drawSlash(hg,44,428,692,118,18,0x17101f,3, rainbowTop? SPEC.COLOR_GOLD: SPEC.COLOR_PAPER); cont.add(hg);
const hlt=this.txt(66,452,'ハイライト\n'+hl,30, rainbowTop? '#ffc93c':'#f5f2ea',{wordWrap:{width:648},lineSpacing:6}); cont.add(hlt);
// 星の推移グラフ枠
const gg=this.add.graphics(); this.drawSlash(gg,44,570,692,240,18,0x120d18,3,SPEC.COLOR_PAPER); cont.add(gg);
const gt=this.txt(66,584,'星の推移（90日）',26,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}); cont.add(gt);
const lineG=this.add.graphics(); cont.add(lineG);
const trail=G.starTrail.length? G.starTrail: [G.stars];
const maxS=Math.max(10,...trail);
const graphCol= G.finalClass===4? 0xffc93c: SPEC.COLOR_MAIN;
lineG.lineStyle(4,graphCol,1); lineG.beginPath();
trail.forEach((s,i)=>{ const x=66+i*(648/Math.max(1,trail.length-1)), y=786-(s/maxS)*160; if(i===0) lineG.moveTo(x,y); else lineG.lineTo(x,y); });
lineG.strokePath();
lineG.fillStyle(graphCol,1); trail.forEach((s,i)=>{ if(i%15===0||i===trail.length-1){ const x=66+i*(648/Math.max(1,trail.length-1)), y=786-(s/maxS)*160; lineG.fillCircle(x,y,5); } });
// 詳細枠
const dg=this.add.graphics(); this.drawSlash(dg,44,834,692,300,18,0x17101f,3,SPEC.COLOR_PAPER); cont.add(dg);
const plus2=G.starHistory.filter(x=>x===2).length, plus1=G.starHistory.filter(x=>x===1).length, zero=G.starHistory.filter(x=>x===0).length, minus=G.starHistory.filter(x=>x===-1).length;
const specNames=G.specBuffs.map(b=>b.name).join('、')||'なし';
const det=[
'星の日次内訳: +2が'+plus2+'日 / +1が'+plus1+'日 / ±0が'+zero+'日 / -1が'+minus+'日',
G.matchLog.length? '試合: '+G.matchLog.slice(0,2).join(' / ') : '試合記録なし',
'特殊能力: '+specNames,
'フォロワー節目: '+(G.milestonesHit.size? [...G.milestonesHit].map(fmt).join(' / ')+'人 突破':'なし'),
'復活 '+G.reviveCount+'回 ・ バズ期RUSH '+G.rushDays+'日 ・ フリーズ '+(G.freezeSeen?'あり':'なし'),
'継承ポイント +'+SC0.inheritPointsByClass[G.finalClass]+'（累計 '+loadInherit()+'pt）'
].join('\n');
const dt=this.txt(66,852,det,25,'#cfc4d8',{wordWrap:{width:648},lineSpacing:7}); cont.add(dt);
// 設定判別 (ピップ開示)
const pipLbl=this.txt(44,1160,'素質設定（開示）',28,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}); cont.add(pipLbl);
for(let i=0;i<6;i++){
const on=i<=G.talent;
const c=this.add.circle(70+i*64,1224,22, on? TIER_COLORS[i+1>6?6:i+1]: 0x3a2f4d).setAlpha(on?1:0.4); cont.add(c);
if(on) this.time.delayedCall(600+i*260,()=>{ Snd.pip(i, i===G.talent); c.setScale(1.25); this.time.delayedCall(120,()=>c.setScale(1)); });
}
const note=this.txt(44,1272,'S到達率は較正で約0.2%（40,000周シミュレーション）。\nこの結果は実在の配信活動とは連動しません。',24,'#8f86a3',{lineSpacing:6}); cont.add(note);
if(rainbowTop){ Snd.rainbow(); this.burst(W/2,444,120,RAINBOW,1.4); }
else if(G.finalClass===4) Snd.fanfare();
this.mainButton('もう一周',{onTap:()=>{ this.stageFlicker(false); this.wipe(()=>this.showAlloc(G.typeKey)); }});
}
highlightLine(){
const C=CONTENT;
if(G.reviveCount>0) return '虹を失いかけた日から '+G.reviveCount+'回 復活した';
if(G.buzzSeen) return '大バズでフォロワーが跳ねたシーズンだった';
const best=Math.max(...G.milestonesHit.size? [...G.milestonesHit]:[0]);
if(best>=10000) return 'フォロワー'+fmt(best)+'人突破のシーズンだった';
if(G.matchLog.length) return G.matchLog[0];
return '静かに実力を積んだ90日だった';
}
}

// ---------- 起動 ----------
window.addEventListener('pointerdown',()=>{ Snd.ensure(); },{once:false});
new Phaser.Game({
type: Phaser.AUTO, parent:'game', backgroundColor:'#0d0d12',
scale:{ mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, width:W, height:H },
render:{ antialias:true, roundPixels:false },
scene:[GameScene]
});
window.SLOT_DEBUG = { getG:()=>G, starClassOf, starOutlook, suSamplingTables, getScene:()=>window.__slotScene||null };
