'use strict';
/* 配信者人生スロット (Phaser 3)
* 土台ループ: 元ゲー「野球人生スロット」RE の実数値を移植。
* - ティア重み BASE[k]*mm^k / 伸び LO-HI / 素質 TAL_P,TAL_M / 成長型 TYPE_P
* - 色予告は最良リールから固定信頼度表で確率生成 (ガセ赤4%を含む)
* - RUSH 突入率表・継続率60% / フリーズ 0.008% / 復活 虹の月33%
* 状態・乱数・月次進行はこのファイルの G と GameScene が一元管理する。
* スターランク/メーターの数値は rank-config.js (仮置き) だけを参照する。
*/

// ---------- 定数 (RE実数) ----------
const BASE = [10, 42, 28, 13, 5, 1.7, 0.3];
const LO = [0, 1, 3, 5, 7, 10, 15], HI = [0, 2, 4, 6, 9, 13, 20];
const TAL_P = [0.25, 0.30, 0.25, 0.13, 0.05, 0.02];
const TAL_M = [0.80, 0.91, 1.00, 1.10, 1.22, 1.36];
const TYPE_P = [0.25, 0.50, 0.25];
const TYPE_NAMES = ['早熟', '普通', '晩成'];
const RUSH_IN = [ // [早熟,普通,晩成] x 12ヶ月
[3,1,0],[3,1,0],[12,4,2],[12,4,2],[25,12,5],[25,12,5],
[15,28,15],[15,28,15],[15,28,15],[5,12,30],[5,12,30],[5,12,30]];
const STAGE = [0.8,0.8,0.9,0.9,1.0,1.0,1.15,1.15,1.15,1.05,1.05,1.05];
const TIER_COLORS = [0x5a6687, 0xe6ecfb, 0x39aaff, 0x2fdc80, 0xff3b52, 0xffc93c, 0xffffff];
const TIER_NAMES = ['灰','白','青','緑','赤','金','虹'];
const RAINBOW = [0xff3d6e,0xff9a3d,0xffe14a,0x3dff9a,0x3dc8ff,0x9a6bff];
const GOLDS = [0xfff7c9,0xffe066,0xffc93c,0xffa20d,0xffffff];
const COHORT = 120000;
const MILESTONES = [100,300,1000,3000,10000,30000,100000];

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
function gradeColor(v){ return v>=90?'#ffc93c':v>=70?'#4dd8e6':v>=50?'#fff7ed':'#b9aec4';}

// 色予告: 最良表示ティアから固定信頼度表で生成 (RE §4.1 そのまま)
function yokokuLevel(best){
const r=Math.random();
if(best>=6) return 6;
if(best===5) return r<0.75?5: r<0.88?4: 0;
if(best===4) return r<0.50?4: r<0.70?3: 0;
if(best===3) return r<0.30?3: r<0.45?2: 0;
return r<0.04?4: r<0.12?2: 0; // ガセ赤4%
}

// ---------- 音 (WebAudioシンセ。rate階段付けの規則を周波数倍率で再現) ----------
const Snd = {
ctx:null,
ensure(){ if(!this.ctx){ try{ this.ctx=new (window.AudioContext||window.webkitAudioContext)();}catch(e){}} if(this.ctx&&this.ctx.state==='suspended') this.ctx.resume();},
tone(freq,dur,type,vol,delay=0,slideTo=null){
if(!this.ctx) return;
const t0=this.ctx.currentTime+delay, o=this.ctx.createOscillator(), g=this.ctx.createGain();
o.type=type||'square'; o.frequency.setValueAtTime(freq,t0);
if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo,t0+dur);
g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(vol||0.05,t0+0.01);
g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
o.connect(g); g.connect(this.ctx.destination); o.start(t0); o.stop(t0+dur+0.05);
},
stop(idx){ this.tone(300*(1+0.012*idx),0.07,'square',0.04);}, // 停止: 止まる順に +1.2%
countTick(k){ this.tone(500*(1+0.6*k),0.05,'square',0.03);}, // カウントアップ: 1+0.6k
pip(i){ this.tone(660*(1+0.12*i),0.12,'triangle',0.06);}, // ピップ: 1個ごとに +12%
yokoku(lv){ for(let i=0;i<Math.min(4,lv-1);i++) this.tone(400*(0.8+lv*0.12+i*0.12)*2,0.09,'sine',0.05,i*0.08);},
cut(){ this.tone(220,0.5,'sawtooth',0.06,0,40);},
boom(){ this.tone(80,0.5,'sawtooth',0.10); this.tone(1200,0.3,'square',0.05,0.26); this.tone(1800,0.4,'square',0.05,0.34);},
good(){ [523,659,784].forEach((f,i)=>this.tone(f,0.12,'triangle',0.05,i*0.07));},
bad(){ this.tone(200,0.25,'sawtooth',0.05);},
rush(){ [440,554,659,880].forEach((f,i)=>this.tone(f,0.15,'square',0.05,i*0.09));}
};

// ---------- ゲーム状態 (一元管理) ----------
let G = null;
function newLife(lifeNo, typeKey){
const n = TYPES[typeKey].abilities.length;
const strong = rnd(0,n-1); let weak = rnd(0,n-1); if(weak===strong) weak=(weak+1)%n;
return {
lifeNo, typeKey, month:0, // 0..11
vals: Array.from({length:n},()=>rnd(3,8)),
talent: pickW(TAL_P), gtype: pickW(TYPE_P), strong, weak,
rush:0, boostNext:false, giftBoostUsed:0,
followers: 3, venueBonus:0, venueLog:[], reviveCount:0, rushMonths:0,
freezeSeen:false, bloomSeen:false, milestonesHit:new Set(),
cls:0, stars:0, monthPoints:0, starHistory:[], borders:null,
frameStyle:0, finished:false, finalScore:null, finalClass:null, finalRank:null,
lastRank: COHORT, role:'見習い'
};
}
function avg(){ return G.vals.reduce((a,b)=>a+b,0)/G.vals.length;}
function roleOf(){
const a=avg();
return a>=55?'看板級':a>=45?'人気者':a>=32?'レギュラー':a>=20?'準レギュラー':'見習い';
}
function roleBonus(){ const a=avg(); return a>=55?2.5:a>=45?1.5:a>=32?0:-2;}
function currentRank(){
const m=G.month+1, mean=5.5+3.0*m, sd=3.5+0.55*m;
const pct=normCdf((avg()-mean)/sd);
return clamp(Math.round((1-pct)*COHORT),1,COHORT);
}
// ---------- スタークラス/スターメーター (STAR_CONFIG) ----------
function starClassOf(stars){ const th=window.STAR_CONFIG.starThresholds; let c=0; th.forEach((t,i)=>{ if(stars>=t) c=i+1; }); return c; }
function starOutlook(points,borders){ return points>=borders.b3?2 : points>=borders.b2?1 : points>=borders.b1?0 : -1; }
function rollBorders(){ const SC=window.STAR_CONFIG; const surge=clamp(1+gauss()*SC.borderSurgeSd, SC.borderSurgeMin, SC.borderSurgeMax); return { b1:Math.round(SC.borders.b1*surge), b2:Math.round(SC.borders.b2*surge), b3:Math.round(SC.borders.b3*surge) }; }

// ---------- メインシーン ----------
class GameScene extends Phaser.Scene {
constructor(){ super('game');}
create(){
const W=390,H=720;
this.W=W; this.H=H;
// 粒子用テクスチャ
const g=this.make.graphics({x:0,y:0},false); g.fillStyle(0xffffff,1); g.fillCircle(4,4,4); g.generateTexture('dot',8,8); g.destroy();
this.add.rectangle(W/2,H/2,W,H,0x141018);
this.ui={};
this.buildStaticUI();
this.showTitle();
}
txt(x,y,str,size,color,opts={}){ const t=this.add.text(x,y,str,Object.assign({fontFamily:'sans-serif',fontSize:size+'px',color:color||'#fff7ed'},opts)); return t;}
buildStaticUI(){
const W=this.W,H=this.H;
this.ui.title=this.txt(14,10,'配信者人生スロット',20,'#fff7ed',{fontStyle:'bold'});
this.ui.month=this.txt(W-14,12,'',14,'#b9aec4').setOrigin(1,0);
// スターランク・メーター (常設)
this.add.rectangle(W/2,86,W-20,74,0x241b30).setStrokeStyle(1,0x3a2f4d);
this.ui.meterLabel=this.txt(18,58,'クラス',12,'#b9aec4');
this.ui.meterRank=this.txt(110,52,'―',20,'#fff7ed',{fontStyle:'bold'});
this.ui.meterTag=this.txt(0,58,'星 ★×0',11,'#141018',{backgroundColor:'#ffc93c',padding:{x:4,y:2}});
this.ui.meterNote=this.txt(W-18,58,'メーターは毎月リセット',10,'#b9aec4').setOrigin(1,0);
this.ui.meterBarBg=this.add.rectangle(18,104,W-36,10,0x141018).setOrigin(0,0.5);
this.ui.meterBar=this.add.rectangle(18,104,2,10,0xff5c8a).setOrigin(0,0.5);
this.ui.meterTicks=this.add.graphics();
this.ui.meterBandLbl=this.txt(18,116,'',10,'#b9aec4');
// ステータス行
this.ui.status=this.txt(14,138,'',13,'#fff7ed');
this.ui.status2=this.txt(14,158,'',12,'#b9aec4');
// 能力パネル + 予告枠
this.ui.frame=this.add.rectangle(W/2,252,W-16,176,0x000000,0).setStrokeStyle(3,0x241b30);
this.ui.panel=this.add.rectangle(W/2,252,W-20,172,0x241b30);
this.ui.rows=[];
// ログ
this.ui.log=[];
for(let i=0;i<4;i++) this.ui.log.push(this.txt(14,352+i*19,'',12,'#b9aec4'));
// 操作エリア
this.ui.area=this.add.container(0,0);
// 暗転オーバーレイ (フリーズ/復活の一元管理)
this.ui.dark=this.add.rectangle(W/2,H/2,W,H,0x000000).setAlpha(0).setDepth(50);
this.ui.word=this.txt(W/2,300,'',40,'#fff7ed',{fontStyle:'bold'}).setOrigin(0.5).setAlpha(0).setDepth(60);
this.busy=false;
}
log(msg,color){
this.logLines=this.logLines||[];
this.logLines.push({msg,color:color||'#b9aec4'});
if(this.logLines.length>4) this.logLines.shift();
this.ui.log.forEach((t,i)=>{ const L=this.logLines[i]; t.setText(L?L.msg:''); t.setColor(L?L.color:'#b9aec4');});
}
refreshHeader(){
this.ui.month.setText(G? (G.month+1)+'ヶ月目 / 12 ・ '+G.lifeNo+'回目の人生': '');
if(!G) return;
const rk=currentRank(); G.lastRank=rk;
const tags=[];
if(G.rush>0) tags.push('バズ期RUSH中(継続率60%)');
if(G.boostNext) tags.push('応援ギフトで次月ブースト');
this.ui.status.setText('フォロワー '+fmt(G.followers)+'人　順位 '+fmt(rk)+'位 / '+fmt(COHORT));
this.ui.status2.setText('立場: '+roleOf()+(tags.length?'　'+tags.join(' / '):''));
this.refreshMeter();
}
refreshMeter(){
if(!G) return;
const SC=window.STAR_CONFIG, cls=SC.classes[G.cls];
this.ui.meterRank.setText(cls.name);
this.ui.meterRank.setColor('#'+cls.color.toString(16).padStart(6,'0'));
this.ui.meterTag.setX(this.ui.meterRank.x+this.ui.meterRank.width+8);
this.ui.meterTag.setText('星 ★×'+G.stars);
const b=G.borders||SC.borders;
const out=starOutlook(G.monthPoints,b);
this.ui.meterBar.width=Math.max(2,(this.W-36)*clamp(G.monthPoints/SC.meterMaxPoints,0,1));
this.ui.meterBar.fillColor= out>=2?0xffc93c : out===1?0x2fdc80 : out===0?0x39aaff : 0xff5252;
this.ui.meterTicks.clear(); this.ui.meterTicks.lineStyle(1,0xb9aec4,0.7);
[b.b1,b.b2,b.b3].forEach(v=>{ const x=18+(this.W-36)*clamp(v/SC.meterMaxPoints,0,1); this.ui.meterTicks.lineBetween(x,99,x,109); });
this.ui.meterBandLbl.setText('スターメーター 今月 '+G.monthPoints+'pt　星 '+(out>=0?'+':'')+out+' 見込み（ボーダー '+b.b1+' / '+b.b2+' / '+b.b3+'）');
}
refreshAbilities(){
const names=TYPES[G.typeKey].abilities;
this.ui.rows.forEach(r=>r.destroy()); this.ui.rows=[];
names.forEach((name,i)=>{
const y=186+i*27, v=G.vals[i];
const c=this.add.container(0,0);
const nm=this.txt(22,y,name+(i===G.strong?' ◎':i===G.weak?' △':''),14,'#fff7ed');
const gr=this.txt(120,y,gradeOf(v),15,gradeColor(v),{fontStyle:'bold'});
const val=this.txt(148,y,String(v),15,'#fff7ed');
const reelBg=this.add.rectangle(300,y+8,150,22,0x141018).setStrokeStyle(1,0x3a2f4d);
const reel=this.txt(300,y,'―',14,'#b9aec4').setOrigin(0.5,0);
c.add([nm,gr,val,reelBg,reel]); this.ui.rows.push(c);
c.reel=reel; c.reelBg=reelBg; c.valTxt=val; c.grTxt=gr;
});
}
clearArea(){ this.ui.area.removeAll(true);}
button(x,y,w,h,label,color,onTap,txtSize=16){
const bg=this.add.rectangle(x,y,w,h,color||0xff5c8a).setInteractive({useHandCursor:true});
const t=this.txt(x,y,label,txtSize,'#141018',{fontStyle:'bold'}).setOrigin(0.5);
bg.on('pointerdown',()=>{ Snd.ensure(); onTap();});
this.ui.area.add([bg,t]); return bg;
}
showTitle(){
G=null; this.clearArea();
this.ui.month.setText(''); this.ui.status.setText(''); this.ui.status2.setText('');
this.ui.rows.forEach(r=>r.destroy()); this.ui.rows=[];
this.txt(0,0,'',1).destroy();
const t1=this.add.text(this.W/2,470,'同年デビュー 120,000人の1人。\n1タップ=1ヶ月、12ヶ月で人生が決まる。',{fontFamily:'sans-serif',fontSize:'14px',color:'#fff7ed',align:'center'}).setOrigin(0.5);
const t2=this.add.text(this.W/2,512,'どちらの型で生きる？',{fontFamily:'sans-serif',fontSize:'13px',color:'#b9aec4'}).setOrigin(0.5);
this.ui.area.add([t1,t2]);
this.button(100,566,150,64,'実況型\n(6能力)',0xff5c8a,()=>this.startLife('talk'),15);
this.button(290,566,150,64,'歌型\n(5能力)',0x4dd8e6,()=>this.startLife('song'),15);
this.ui.meterRank.setText('―'); this.ui.meterBar.width=2;
}
startLife(typeKey){
G=newLife((G?G.lifeNo:0)+1, typeKey);
this.logLines=[];
this.refreshAbilities(); this.refreshHeader();
this.log(TYPES[typeKey].label+'でデビュー。素質は…結果が出るまで分からない。');
this.monthStart();
}
monthStart(){
if(G.month>=12){ this.terminal(); return;}
this.busy=false; this.clearArea();
G.monthPoints=0; G.borders=rollBorders();
this.refreshHeader();
// 外部ブースト: 常連ギフト (能力競争ではない外部層)
if(G.month>0 && Math.random()<0.18){
G.boostNext=true; G.monthPoints+=4;
this.log('常連からの応援ギフト集中！ メーター+4pt / 次のスピンの伸び×1.6','#ffc93c');
this.refreshHeader();
}
const pool=TYPES[G.typeKey].venues.slice();
const picks=[]; while(picks.length<2){ const v=pool.splice(rnd(0,pool.length-1),1)[0]; picks.push(v);}
G.venueChoices=picks;
const p=this.add.text(this.W/2,452,'今月の舞台を2択から選ぶ（主能力が予告と判定に効く）',{fontFamily:'sans-serif',fontSize:'12px',color:'#b9aec4',align:'center'}).setOrigin(0.5);
this.ui.area.add(p);
picks.forEach((v,i)=>{
const x=100+i*190;
this.button(x,516,168,72,v.name+'\n'+v.desc, i?0x4dd8e6:0xff5c8a, ()=>this.chooseVenue(v),14);
});
}
chooseVenue(v){
if(this.busy) return;
G.venue=v; this.clearArea();
this.button(this.W/2,540,240,72,'1ヶ月を回す',0xff5c8a,()=>this.spin(),20);
const p=this.add.text(this.W/2,470,'舞台: '+v.name+'（'+v.desc+'）',{fontFamily:'sans-serif',fontSize:'13px',color:'#fff7ed'}).setOrigin(0.5);
this.ui.area.add(p);
}
// ---------- スピン本体 ----------
spin(){
if(this.busy) return; this.busy=true; Snd.ensure(); this.clearArea();
const n=G.vals.length, m=G.month;
// RUSH 判定
let rushEvent=null;
if(G.rush>0){ if(Math.random()<0.60 && G.rush<4){ G.rush++; rushEvent='keep';} else { G.rush=0; rushEvent='end';}}
else if(Math.random()*100 < RUSH_IN[m][G.gtype]){ G.rush=1; rushEvent='in';}
const inRush=G.rush>0; if(inRush) G.rushMonths++;
const boost=G.boostNext; G.boostNext=false;
// フリーズ抽選 (0.008%/月)
const freeze = Math.random() < 0.00008;
// ティア抽選
const tiers=[], gains=[];
for(let i=0;i<n;i++){
let mm=TAL_M[G.talent]*STAGE[m]*(inRush?1.6:1)*(boost?1.6:1)*(i===G.strong?1.25:i===G.weak?0.8:1)*(G.vals[i]>=85?0.6:G.vals[i]>=70?0.8:1);
mm=Math.min(mm, TAL_M[G.talent]*2.0); // ブースト積み重ね上限 (検証 直し4-3)
const w=BASE.map((b,k)=>b*Math.pow(mm,k));
const t=pickW(w); tiers.push(t);
gains.push(t===0?0:LO[t]+Math.floor(Math.random()*(HI[t]-LO[t]+1)));
}
if(freeze){ for(let i=0;i<n;i++){ tiers[i]=6; gains[i]=15;} G.freezeSeen=true;}
// 復活: 虹が出た月 (フリーズ以外) に33%で1つを+0表示に化けさせる
let reviveIdx=-1; const shown=gains.slice();
if(!freeze && tiers.includes(6) && Math.random()<0.33){
const idxs=tiers.map((t,i)=>t===6?i:-1).filter(i=>i>=0);
reviveIdx=idxs[rnd(0,idxs.length-1)]; shown[reviveIdx]=0;
}
const shownTiers=tiers.map((t,i)=> i===reviveIdx?0:t);
const bestShown=Math.max(...shownTiers);
const yoko=yokokuLevel(bestShown);
G.lastSpin={tiers,gains,shown,reviveIdx,freeze};
// 全開花
const bloom=!freeze && tiers.every(t=>t>=4); if(bloom) G.bloomSeen=true;

const begin=()=>{
if(rushEvent==='in'){ Snd.rush(); this.showWord('バズ期RUSH',true); this.log('バズ期RUSH突入！ 金と虹が出やすくなる','#ffc93c');}
if(rushEvent==='keep') this.log('バズ期RUSH継続（継続率60%）','#ffc93c');
if(rushEvent==='end') this.log('バズ期RUSH終了');
this.refreshHeader();
// 色予告 (停止前)
if(yoko>0){
Snd.yokoku(yoko);
const col = yoko===6? null: TIER_COLORS[yoko];
if(yoko===6){ this.flashFrameRainbow();}
else { this.ui.frame.setStrokeStyle(4,col); this.time.delayedCall(1200,()=>this.ui.frame.setStrokeStyle(3,0x241b30));}
if(yoko>=4) this.log((yoko===5?'金':'赤')+'予告！ …でも確定ではない','#ffc93c');
}
const afterYoko = freeze? 300: (yoko>=4?520:260);
this.time.delayedCall(afterYoko,()=>this.stopReels(tiers,shown,reviveIdx,freeze,bloom));
};
if(freeze){ this.freezeSeq(begin);} else begin();
}
flashFrameRainbow(){
let i=0; const ev=this.time.addEvent({delay:120,repeat:9,callback:()=>{ this.ui.frame.setStrokeStyle(4,RAINBOW[i++%RAINBOW.length]);}});
this.time.delayedCall(1300,()=>{ this.ui.frame.setStrokeStyle(3,0x241b30);});
}
freezeSeq(next){
// 回転650ms → 電源落ち+黒+停止1700ms → 爆発 (時系列はRE §4.3)
this.time.delayedCall(650,()=>{
Snd.cut();
this.tweens.add({targets:this.ui.dark,duration:60,alpha:1});
this.time.delayedCall(1700,()=>{
this.ui.dark.setAlpha(0); Snd.boom();
this.cameras.main.flash(300,255,255,255); this.cameras.main.shake(300,0.01);
this.showWord('覚醒',true);
this.burst(this.W/2,250,160,true);
this.log('配信が止まった――と思ったら伝説の切り抜きで大バズ（全能力+15）','#ffc93c');
this.time.delayedCall(600,next);
});
});
}
stopReels(tiers,shown,reviveIdx,freeze,bloom){
const n=tiers.length;
// 停止順: 低ティア先行、金以上は最後にリーチで引っ張る
const order=tiers.map((t,i)=>i).sort((a,b)=>tiers[a]-tiers[b]);
let delay=200;
order.forEach((idx,pos)=>{
const t=tiers[idx];
const isReach = t>=5 && pos>=n-2;
const spinDur = isReach? (t===6?1250:950): 300+pos*60;
// 回転表示 (数字が流れる)
const row=this.ui.rows[idx];
const iv=this.time.addEvent({delay:60,repeat:Math.floor(spinDur/60),callback:()=>{
row.reel.setText('+'+rnd(0,20)); row.reel.setColor('#b9aec4');
}});
this.time.delayedCall(delay+spinDur,()=>{
iv.remove();
Snd.stop(pos);
row.reel.setText('+'+shown[idx]);
row.reel.setColor('#'+TIER_COLORS[tiers[idx]].toString(16).padStart(6,'0'));
row.reelBg.fillColor=TIER_COLORS[tiers[idx]]; row.reelBg.setAlpha(0.85);
if(t>=3) this.burst(300,186+idx*27+8, t===3?10:t===4?30:t===5?80:130, t===6);
if(t>=4) this.cameras.main.shake(120, t>=5?0.006:0.003);
// 能力即時更新 (復活分は表示0のまま、後で覆る)
if(idx!==reviveIdx){ G.vals[idx]=Math.min(100, G.vals[idx]+shown[idx]); }
// ↑ shown と gains は復活以外一致するので shown を加算
row.valTxt.setText(String(G.vals[idx]));
row.grTxt.setText(gradeOf(G.vals[idx])); row.grTxt.setColor(gradeColor(G.vals[idx]));
});
delay += spinDur + (t<=3?135: t===4?230: t===5?700: 1500)/3;
});
this.time.delayedCall(delay+150,()=>{
if(reviveIdx>=0){ this.reviveSeq(reviveIdx,()=>this.afterReels(bloom));}
else this.afterReels(bloom);
});
}
reviveSeq(idx,done){
const row=this.ui.rows[idx];
// フリッカー520 → プツン560 → 暗転無音1350 → 爆発 (RE §4.3)
let c=0; const fl=this.time.addEvent({delay:120,repeat:4,callback:()=>{ row.reelBg.setAlpha(c++%2?0.2:0.9);}});
this.time.delayedCall(520,()=>{
fl.remove(); Snd.cut();
this.time.delayedCall(560,()=>{
this.tweens.add({targets:this.ui.dark,duration:80,alpha:1});
this.time.delayedCall(1350,()=>{
this.ui.dark.setAlpha(0); Snd.boom();
this.cameras.main.flash(350,255,255,255); this.cameras.main.shake(350,0.012);
const real=G.lastSpin.gains[idx];
row.reel.setText('+'+real); row.reel.setColor('#ffc93c'); row.reelBg.fillColor=0xffc93c; row.reelBg.setAlpha(0.9);
G.vals[idx]=Math.min(100,G.vals[idx]+real);
row.valTxt.setText(String(G.vals[idx])); row.grTxt.setText(gradeOf(G.vals[idx])); row.grTxt.setColor(gradeColor(G.vals[idx]));
this.burst(this.W/2,250,240,true);
this.showWord('復活',true);
G.reviveCount++;
this.log('終わったと思ったのに…復活！ '+TYPES[G.typeKey].abilities[idx]+' +'+real,'#ffc93c');
this.time.delayedCall(700,done);
});
});
});
}
afterReels(bloom){
G.monthPoints += G.lastSpin.gains.reduce((a,b)=>a+b,0);
const outBefore=starOutlook(G.monthPoints, G.borders);
G.borders=rollBorders();
const outAfter=starOutlook(G.monthPoints, G.borders);
if(outAfter!==outBefore){
this.log('ボーダー更新: 同期の伸びでボーダーが動いた（星 '+(outAfter>=0?'+':'')+outAfter+' 見込み）', outAfter>outBefore?'#ffc93c':'#ff5252');
this.ui.frame.setStrokeStyle(4, outAfter>outBefore?0xffc93c:0xff5252);
this.time.delayedCall(900,()=>this.ui.frame.setStrokeStyle(3,0x241b30));
}
this.refreshMeter();
if(bloom){ this.showWord('全開花',true); this.burst(this.W/2,250,150,true); G.followers=Math.round(G.followers*1.1)+20; this.log('全開花！ 全能力が赤以上に揃った','#ffc93c');}
// 総合カウントアップ 520ms + 音程 1+0.6k
const total=Math.round(avg()*6);
let k=0; const totalTxt=this.add.text(this.W/2,452,'総合 '+total,{fontFamily:'sans-serif',fontSize:'26px',color:'#fff7ed',fontStyle:'bold'}).setOrigin(0.5);
this.ui.area.add(totalTxt);
const iv=this.time.addEvent({delay:65,repeat:7,callback:()=>{ Snd.countTick(k++/8);}});
this.time.delayedCall(600,()=>{ iv.remove(); this.venueJudge();});
this.refreshMeter();
}
venueJudge(){
const v=G.venue, mainIdx=v.main, mental=G.vals[MENTAL_IDX[G.typeKey]];
const tier=G.lastSpin.tiers[mainIdx];
const perf=G.vals[mainIdx] + tier*3 + gauss()*4;
let result, dF=0, vpts=0;
if(perf>=80){ result='大成功'; G.venueBonus+=5; vpts=6; dF=Math.round(G.followers*0.08)+30;}
else if(perf>=55){ result='成功'; G.venueBonus+=2; vpts=3; dF=Math.round(G.followers*0.03)+10;}
else if(perf>=32){ result='無事'; vpts=1; dF=3;}
else { result='不発'; dF=-Math.round(G.followers*0.02);}
const finish=()=>{
G.monthPoints+=vpts; this.refreshMeter();
G.followers=Math.max(1,G.followers+dF);
G.venueLog.push(v.name+':'+result);
this.log(''+result+'（主能力 '+TYPES[G.typeKey].abilities[mainIdx]+'） フォロワー '+(dF>=0?'+':'')+fmt(dF), result==='大成功'?'#ffc93c':result==='不発'?'#ff5252':'#fff7ed');
if(result==='大成功') Snd.good(); if(result==='不発') Snd.bad();
this.checkMilestones(()=>this.endMonth());
};
if(result==='不発'){
// メンタル復活判定 (敗北は人生を終わらせない。失うのは会場報酬だけ)
const chance=clamp(mental/220,0.05,0.5);
if(Math.random()<chance){
this.tweens.add({targets:this.ui.dark,duration:80,alpha:0.85});
this.time.delayedCall(650,()=>{
this.ui.dark.setAlpha(0); this.cameras.main.flash(200,255,255,255);
this.showWord('復活',false);
result='復活'; G.venueBonus+=1; vpts=2; dF=Math.round(G.followers*0.02); G.reviveCount++;
this.log('メンタルで立て直した！ 会場が復活に転じた','#ffc93c');
this.time.delayedCall(500,finish);
});
return;
}
}
this.time.delayedCall(400,finish);
}
checkMilestones(next){
const hit=MILESTONES.filter(ms=>G.followers>=ms &&!G.milestonesHit.has(ms));
if(!hit.length){ next(); return;}
hit.forEach(ms=>G.milestonesHit.add(ms));
const big=Math.max(...hit);
this.showWord(fmt(big)+'人突破',false);
this.log('フォロワー '+fmt(big)+'人突破！','#4dd8e6');
if(big>=1000 && G.frameStyle===0){ G.frameStyle=1; this.log('記念の衣装ガチャ（模し）で枠の色が変わった ※順位には影響しない'); this.ui.panel.fillColor=0x2e2140;}
if(big>=10000 && G.frameStyle===1){ G.frameStyle=2; this.log('記念の背景ガチャ（模し） ※順位には影響しない'); this.ui.panel.fillColor=0x14303a;}
this.time.delayedCall(900,next);
}
endMonth(){
// 最終ボーダー更新 (月末確定の直前。色予告の最終変化として扱う)
const outBefore=starOutlook(G.monthPoints, G.borders);
G.borders=rollBorders();
const outAfter=starOutlook(G.monthPoints, G.borders);
this.ui.frame.setStrokeStyle(4, outAfter>=outBefore?0xffc93c:0xff5252);
this.log('最終ボーダー更新: 星 '+(outAfter>=0?'+':'')+outAfter+' で月末確定へ', outAfter<outBefore?'#ff5252':'#ffc93c');
this.refreshMeter();
this.busy=true;
this.time.delayedCall(1000,()=>{
this.ui.frame.setStrokeStyle(3,0x241b30);
const oldCls=G.cls;
G.stars=Math.max(0, G.stars+outAfter);
G.starHistory.push(outAfter);
G.cls=starClassOf(G.stars);
if(G.cls>oldCls){ this.showWord('クラスアップ',true); Snd.good(); this.burst(this.W/2,120,120,true); this.log('星が貯まって '+window.STAR_CONFIG.classes[G.cls].name+' にクラスアップ！','#ffc93c'); }
else if(G.cls<oldCls){ this.showWord('クラスダウン',false); Snd.bad(); this.log('星を全て失い '+window.STAR_CONFIG.classes[G.cls].name+' にクラスダウン','#ff5252'); }
else if(outAfter!==0){ this.log('月末確定: 星 '+(outAfter>0?'+':'')+outAfter+'（現在 ★×'+G.stars+'）', outAfter>0?'#ffc93c':'#ff5252'); }
else this.log('月末確定: 星 ±0（現在 ★×'+G.stars+'）');
G.month++;
this.ui.rows.forEach(r=>{ r.reel.setText('―'); r.reel.setColor('#b9aec4'); r.reelBg.fillColor=0x141018; r.reelBg.setAlpha(1); });
this.refreshHeader(); this.busy=false;
if(G.month>=12) this.terminal(); else this.monthStart();
});
}
// ---------- 終端: スターランク審査 ----------
terminal(){
this.busy=true; this.clearArea(); this.refreshHeader();
const score = avg() + 0.35*(Math.max(...G.vals)-avg()) + roleBonus() + Math.min(G.venueBonus,12) + 2.0*gauss();
G.finalScore=score;
const cls=window.STAR_CONFIG.classes[G.cls]; G.finalClass=cls;
const SC=window.STAR_CONFIG;
const pct=normCdf((score-SC.scoreMean)/SC.scoreSd);
G.finalRank=clamp(Math.round((1-pct)*SC.cohortSize),1,SC.cohortSize);
const head=this.add.text(this.W/2,452,'12ヶ月が終わった。最終クラス確定…',{fontFamily:'sans-serif',fontSize:'17px',color:'#fff7ed',fontStyle:'bold'}).setOrigin(0.5);
this.ui.area.add(head);
let c=0; const iv=this.time.addEvent({delay:90,repeat:14,callback:()=>{ this.ui.meterBar.width=Math.max(2,(this.W-36)*clamp(G.monthPoints/SC.meterMaxPoints,0,1)+(Math.random()-0.5)*8); Snd.countTick(c++/14); }});
this.time.delayedCall(1500,()=>{ iv.remove(); this.refreshMeter(); Snd.boom(); this.showResult(cls,score); });
}
showResult(cls,score){
this.clearArea();
G.finished=true;
const titles = G.freezeSeen? '覚醒した凡人': cls.id==='S'?'時代の顔': G.reviveCount>=2?'不死鳥': cls.id==='A'?'トップ配信者': cls.id==='B'?'人気の立役者': '声出し番長';
const lines=[
'― 結果 ―',
'称号: '+titles,
'最終クラス: '+cls.name+'（確定）',
'同期デビュー '+fmt(COHORT)+'人中 '+fmt(G.finalRank)+'位',
'総合 '+Math.round(avg()*6)+' / フォロワー '+fmt(G.followers)+'人',
'成長の型: '+TYPE_NAMES[G.gtype]
];
const hist=G.venueLog.slice(-3);
let vhStr=hist.length?hist.join(' / '):'なし'; if(vhStr.length>33) vhStr=vhStr.slice(0,32)+'…';
lines.push('会場履歴: '+vhStr);
lines.push('復活 '+G.reviveCount+'回 / バズ期 '+G.rushMonths+'ヶ月'+(G.freezeSeen?' / フリーズ覚醒あり':''));
lines.push('星の推移: '+G.starHistory.map(d=>(d>0?'+':'')+d).join(' ')+' → ★×'+G.stars);
const card=this.add.rectangle(this.W/2,568,this.W-24,248, cls.id==='S'?0x3a2f10:0x241b30).setStrokeStyle(2,cls.color);
this.ui.area.add(card);
lines.forEach((s,i)=>{
const t=this.add.text(24,446+i*18,s,{fontFamily:'sans-serif',fontSize: i===2?'17px':'13px',color: i===2?'#ffc93c':'#fff7ed',fontStyle: i<=2?'bold':'normal'});
this.ui.area.add(t);
});
// 素質ピップ開示: 表示開始2300msから260ms間隔 (RE実数)
const pipY=446+lines.length*18+10;
const pipLbl=this.add.text(24,pipY,'素質 設定'+(G.talent+1)+' を判別中…',{fontFamily:'sans-serif',fontSize:'13px',color:'#b9aec4'});
this.ui.area.add(pipLbl);
for(let i=0;i<6;i++){
const pip=this.add.rectangle(30+i*26,pipY+28,16,16,0x3a2f4d).setOrigin(0,0.5);
this.ui.area.add(pip);
this.time.delayedCall(2300+i*260,()=>{
if(i<G.talent+1){ pip.fillColor = cls.id==='S'||cls.id==='A'? RAINBOW[i%RAINBOW.length]: 0xffc93c; Snd.pip(i);}
if(i===5) pipLbl.setText('素質: 設定'+(G.talent+1)+' / 成長の型 '+TYPE_NAMES[G.gtype]);
});
}
const prob=this.add.text(24,pipY+44,'確率: 素質 設定1-6 [25,30,25,13,5,2]% / フリーズ 0.008% / 復活 虹の月33% / RUSH継続率60%',{fontFamily:'sans-serif',fontSize:'9px',color:'#b9aec4',wordWrap:{width:this.W-48}});
this.ui.area.add(prob);
this.button(this.W/2,700,240,36,'もう一周（'+(G.lifeNo+1)+'回目の人生へ）',0xff5c8a,()=>{ const lt=G.typeKey; this.startLife(lt); },13);
}
showWord(str,rainbow){
const w=this.ui.word; w.setText(str);
w.setColor(rainbow?'#ffe14a':'#fff7ed'); w.setAlpha(1); w.setScale(2.2);
this.tweens.add({targets:w,scale:1,duration:220,ease:'Quad.easeOut'});
this.tweens.add({targets:w,alpha:0,delay:1000,duration:400});
}
burst(x,y,count,rainbow){
const em=this.add.particles(x,y,'dot',{ speed:{min:80,max:rainbow?500:300}, lifespan:700, quantity:0, emitting:false,
tint: rainbow? RAINBOW: GOLDS, scale:{start:1,end:0}});
em.explode(count,x,y);
this.time.delayedCall(1200,()=>em.destroy());
}
}

new Phaser.Game({
type: Phaser.AUTO, parent:'game', width:390, height:720,
backgroundColor:'#141018',
scale:{ mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH},
scene:[GameScene]
});

// テスト用デバッグフック (ゲーム動作には影響しない)
window.SLOT_DEBUG = { getG: ()=>G, starClassOf, starOutlook };
