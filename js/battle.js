'use strict';
/* イベントのゲーム化 (v4) — GameScene.prototype へメソッドを追加する。
 * 型A 読み合い / 型C 一発勝負 (タイミングバー) / 試合: ギフトバトル (1対1) /
 * 試合: ランキング戦 (プチラン/ギフラン写像・多人数レース+型B押し引き統合)。
 * 報酬ptは day-config.js の較正値 (simulate-v4) と一致させる。
 * 入力が結果に効くのは型Cと試合の操作 (盛り上げ/攻め堅実) だけ。
 */
(function(){
const DAY = window.DAY_CONFIG, CONTENT = window.CONTENT, SC0 = window.STAR_CONFIG, SPEC = window.SPEC;
const Snd = window.Snd, BGM = window.BGM;
const W = 780;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rnd = (a,b)=> a + Math.floor(Math.random()*(b-a+1));
const fmt=n=>Math.round(n).toLocaleString('ja-JP');
const MENTAL = { talk:5, song:4 };

Object.assign(GameScene.prototype, {
// ---------- イベント共通 ----------
evBegin(title, sub){
this.cleanupEvent();
this.busy=true; this.seqStart=Date.now(); this._skipping=false;
this.evToken=(this.evToken||0)+1;
this.evLayer=this.add.container(0,0).setDepth(30);
this.evEvents=[]; this.evTweens=[];
const bgRect=this.add.rectangle(W/2,441,748,470,0x0d0d12).setAlpha(0.93);
this.evLayer.add(bgRect);
const g=this.add.graphics();
this.drawSlash(g,16,206,748,470,24,null,4,SPEC.COLOR_PAPER);
g.fillStyle(0x0d0d12,0.88); g.fillRect(24,560,732,110);
this.evLayer.add(g);
const t=this.txt(40,222,title,44,SPEC.COLOR_PAPER_CSS,{fontStyle:'bold'}); this.evLayer.add(t);
if(sub){ const s=this.txt(40,276,sub,27,'#cfc4d8'); this.evLayer.add(s); this.fitText(s,690,20); }
return this.evToken;
},
evTxt(x,y,str,size,color,opts){ const t=this.txt(x,y,str,size,color,opts); this.evLayer.add(t); return t; },
evEvery(delay,cb){ const ev=this.time.addEvent({delay,loop:true,callback:cb}); this.evEvents.push(ev); return ev; },
evLater(ms,cb){ const ev=this.time.delayedCall(ms,cb); this.evEvents.push(ev); return ev; },
cleanupEvent(){
this.evToken=(this.evToken||0)+1;
if(this.evEvents){ this.evEvents.forEach(e=>{ try{e.remove();}catch(_){} }); this.evEvents=[]; }
if(this.evLayer){ this.evLayer.destroy(); this.evLayer=null; }
if(window.BGM && G) BGM.setMode(G.rush? 'battle':'normal');
},
judgeStageScore(mainIdx, extra){
const F=CONTENT.fork;
const thr = G.agency? {great:F.agencyGreat, good:F.agencyGood, ok:F.ok} : {great:F.great, good:F.good, ok:F.ok};
let bonus=0;
if(G.policy && G.policy.id==='genre' && G.policy.genreAbil[G.typeKey].includes(mainIdx)) bonus=DAY.policies[0].genreJudgeBonus;
const score = G.vals[mainIdx] + roleBonus()*2 + bonus + (extra||0) + rnd(-6,6);
const result = score>=thr.great? 'great' : score>=thr.good? 'good' : score>=thr.ok? 'ok' : 'fail';
return { score: Math.round(score), result, bonus };
},
stageReward(result, mainIdx, venueName, cause){
const R=DAY.stageRewardPt;
const pt = result==='great'? R.great : result==='good'? R.good : result==='ok'? R.ok : 0;
let fGain=0;
if(result==='great'){ fGain=Math.max(8, Math.round(G.followers*0.05)); Snd.fanfare(); }
else if(result==='good'){ fGain=Math.max(3, Math.round(G.followers*0.02)); Snd.good(); }
else if(result==='fail'){ Snd.bad(); }
G.followers+=fGain;
let specMsg='';
if((result==='great' && Math.random()<SC0.spec.rateOnGreat) || (result==='good' && Math.random()<SC0.spec.rateOnGood)){
if(G.specBuffs.length<SC0.spec.max && !G.specBuffs.some(b=>b.idx===mainIdx)){
const nm=SC0.spec.names[G.typeKey][mainIdx];
G.specBuffs.push({idx:mainIdx, name:nm});
specMsg='特殊能力「'+nm+'」を獲得！（'+TYPES[G.typeKey].abilities[mainIdx]+'の伸び+10%）';
Snd.rainbow();
}
}
this.finishEvent({ pt, title: venueName+' ― '+(result==='great'?'大成功！':result==='good'?'成功':result==='ok'?'まずまず':'失敗…'),
cause, specMsg, chara: result==='great'?'buzz': result==='good'?'joy': result==='fail'?'sad':'normal' });
},
finishEvent(o){
this.cleanupEvent();
this.refreshAbilities();
if(o.pt) { G.dayPoints+=o.pt; }
this.refreshMeter(); this.refreshHeader();
if(o.chara) this.setChara(o.chara);
this.log(o.title+'（+'+(o.pt||0)+'pt）', (o.pt||0)>=6?'#ffc93c':'#cfc4d8');
if(o.cause) this.pushComment('face-fan', o.cause, '#f5f2ea');
if(o.specMsg) this.log(o.specMsg,'#ffc93c');
this.clearArea();
this.busy=false;
this.mainButton('結果を受け取る',{onTap:()=>{ this.settleDay(); }});
},
pickVenue(listKey){
const list=DAY.stageVenues[listKey][G.typeKey];
const fresh=list.filter(v=>!G.usedVenues.includes(v.name));
const v=(fresh.length? fresh: list)[rnd(0,(fresh.length?fresh:list).length-1)];
G.usedVenues.push(v.name); G.stageCount++;
return v;
},
stageEvent(kind){ if(kind==='stageA') this.stageReadGame(); else this.stageTimingGame(); },
// ---------- 型A: 読み合い ----------
stageReadGame(){
const venue=this.pickVenue('A');
const token=this.evBegin('読み合い ― '+venue.name, '相手の出方を読んで、対応を選ぶ');
const A = G.typeKey==='talk'
? { moves:['強気の割り込み','様子見','急な話題転換'],
    choices:[{label:'正面から受ける', abil:0},{label:'空気を読んで流す', abil:4},{label:'粘って盛り返す', abil:5}] }
: { moves:['高音勝負','しっとり魅せ','急なアレンジ'],
    choices:[{label:'高音で押し切る', abil:0},{label:'表現で魅せる', abil:1},{label:'粘り強く歌う', abil:4}] };
const foeFace = venue.name.includes('ライバル')? 'face-raita':'face-hikari';
if(this.textures.exists(foeFace)){ const im=this.add.image(120,420,foeFace).setDisplaySize(130,130); this.evLayer.add(im); }
const moveIdx=rnd(0,2);
this.evTxt(200,360,'相手の構え: 「'+A.moves[moveIdx]+'」',34,'#ffc93c',{fontStyle:'bold'});
this.evTxt(200,412,'どの対応で受ける？ 選んだ能力で判定する',28,'#cfc4d8');
this.evTxt(44,580,'因果は結果に1行で返る。対応と相手の出方の相性も効く。',26,'#8f86a3');
this.clearArea();
this.setFixedVisible(false);
const w3=224, gap=(780-80-3*w3)/2;
A.choices.forEach((c,i)=>{
const abilName=TYPES[G.typeKey].abilities[c.abil];
const x=40+w3/2+i*(w3+gap);
this.button(x,1572,w3,150, c.label+'\n'+abilName+' '+Math.round(G.vals[c.abil]), {fontSize:30, subSize:24, onTap:()=>{
if(this.evToken!==token) return;
this.resolveReadGame(venue, A, c, moveIdx, token);
}});
});
this.busy=false; // 対応の選択待ち
},
resolveReadGame(venue, A, choice, moveIdx, token){
this.busy=true;
this.clearArea();
const ci=A.choices.indexOf(choice);
const rel = (ci===(moveIdx+1)%3)? 8 : (ci===(moveIdx+2)%3)? -8 : 0;
const {score, result} = this.judgeStageScore(choice.abil, rel);
const abilName=TYPES[G.typeKey].abilities[choice.abil];
const abilVal=Math.round(G.vals[choice.abil]);
// 色予告 → リール式判定 (選んだ能力の行で短く演出)
const yokoCol = result==='great'? 0xffc93c : result==='good'? 0x2fdc80 : result==='ok'? 0xe6ecfb : 0x5a6687;
Snd.yokoku(result==='great'?5: result==='good'?3:1);
const row=this.ui.rows[choice.abil];
this.evTxt(390,330,'判定中…',36,'#f5f2ea',{fontStyle:'bold'}).setOrigin(0.5,0);
if(row){
const spinEv=this.time.addEvent({delay:45,loop:true,callback:()=>{ row.reel.setText('+'+rnd(0,20)); Snd.tick(); }});
this.evLater(650,()=>{ spinEv.remove();
row.reel.setText(result==='great'?'◎':result==='good'?'○':result==='ok'?'△':'×');
row.reel.setColor('#'+yokoCol.toString(16).padStart(6,'0'));
Snd.stop(result==='great'?5:result==='good'?4:2, choice.abil);
});
}
this.evLater(800,()=>{
const cause = result==='great'||result==='good'
? abilName+' '+abilVal+' が効いた。相手の「'+A.moves[moveIdx]+'」を'+choice.label+'で制した'
: abilName+' '+abilVal+' では押し切れなかった。相手の「'+A.moves[moveIdx]+'」に飲まれた';
this.stageReward(result, venue.main, venue.name, cause);
});
},
// ---------- 型C: 一発勝負 (タイミングバー) ----------
stageTimingGame(){
const venue=this.pickVenue('C');
const token=this.evBegin('一発勝負 ― '+venue.name, 'バーを止める精度 × 能力で決まる。入力が効くのはこの型だけ');
const mainIdx=venue.main, abilName=TYPES[G.typeKey].abilities[mainIdx];
this.evTxt(390,320,abilName+' '+Math.round(G.vals[mainIdx])+' で勝負',34,'#ffc93c',{fontStyle:'bold'}).setOrigin(0.5,0);
const barX=70, barW=640, barY=430;
const g=this.add.graphics(); this.evLayer.add(g);
g.fillStyle(0x2a2140,1); g.fillRect(barX,barY,barW,48);
g.fillStyle(0x2fdc80,0.55); g.fillRect(barX+barW*0.34,barY,barW*0.32,48); // good帯
g.fillStyle(0xffc93c,1); g.fillRect(barX+barW*0.44,barY,barW*0.12,48); // perfect帯
g.lineStyle(3,0xf5f2ea,1); g.strokeRect(barX,barY,barW,48);
const marker=this.add.rectangle(barX,barY+24,10,72,0xff2e9a); this.evLayer.add(marker);
const state={ t: Math.random()*6, stopped:false };
const speed=2.6; // rad/s
const ev=this.evEvery(16,()=>{ state.t+=0.016*speed; const p=0.5+0.5*Math.sin(state.t); marker.x=barX+barW*p; });
this.evTxt(390,520,'真ん中の金色がベスト。タイミングは自分で止める',27,'#cfc4d8').setOrigin(0.5,0);
this.clearArea();
this.busy=false; // タイミング入力待ち
this.mainButton('ここで止める！',{onTap:()=>{
if(state.stopped || this.evToken!==token) return;
state.stopped=true; this.busy=true; ev.remove();
const p=(marker.x-barX)/barW, dist=Math.abs(p-0.5);
const quality = dist<=0.06? 2 : dist<=0.16? 1 : 0;
Snd.timingStop(quality);
const extra = quality===2? 12 : quality===0? -10 : 0;
const {result}=this.judgeStageScore(mainIdx, extra);
const qWord = quality===2?'精度◎': quality===1?'精度○':'精度△…止め損ねた';
this.evTxt(390,580,qWord,40, quality===2?'#ffc93c':'#f5f2ea',{fontStyle:'bold'}).setOrigin(0.5,0);
this.evLater(650,()=>{
const cause = (result==='great'||result==='good')
? qWord+' × '+abilName+' '+Math.round(G.vals[mainIdx])+'。止めた位置と能力の両方が効いた'
: qWord+'。'+abilName+' '+Math.round(G.vals[mainIdx])+' では届かなかった';
this.stageReward(result, mainIdx, venue.name, cause);
});
}});
},
// ---------- 試合 共通 ----------
matchEvent(kind){ if(kind==='giftbattle') this.giftBattle(); else this.rankingBattle(); },
battleBars(youLabel, foeLabel){
const o={};
o.youBarBg=this.add.rectangle(170,352,560,34,0x0d0d12).setOrigin(0,0.5); this.evLayer.add(o.youBarBg);
o.youBar=this.add.rectangle(170,352,4,34,0xff2e9a).setOrigin(0,0.5); this.evLayer.add(o.youBar);
o.foeBarBg=this.add.rectangle(170,432,560,34,0x0d0d12).setOrigin(0,0.5); this.evLayer.add(o.foeBarBg);
o.foeBar=this.add.rectangle(170,432,4,34,0x39aaff).setOrigin(0,0.5); this.evLayer.add(o.foeBar);
o.youLbl=this.evTxt(44,312,youLabel,28,'#f5f2ea',{fontStyle:'bold'});
o.foeLbl=this.evTxt(44,392,foeLabel,28,'#cfc4d8',{fontStyle:'bold'});
o.youVal=this.evTxt(736,312,'0',30,'#ff2e9a',{fontStyle:'bold'}).setOrigin(1,0);
o.foeVal=this.evTxt(736,392,'0',30,'#39aaff',{fontStyle:'bold'}).setOrigin(1,0);
o.diffTxt=this.evTxt(390,472,'',36,'#ffc93c',{fontStyle:'bold'}).setOrigin(0.5,0);
o.timerTxt=this.evTxt(390,524,'',28,'#cfc4d8').setOrigin(0.5,0);
return o;
},
giftFly(toYou, size){
if(!this.textures.exists('icon-gift')) return;
const im=this.add.image(rnd(120,660), 640, 'icon-gift').setDisplaySize(34+size*10,34+size*10).setDepth(35);
this.tweens.add({targets:im, y: toYou? 352:432, x: rnd(200,700), alpha:0.4, duration:420, ease:'Quad.easeIn', onComplete:()=>im.destroy()});
},
// ---------- ギフトバトル (1対1) ----------
giftBattle(){
const GB=DAY.giftBattle;
const rival=G.rivals[G.matchCount % G.rivals.length];
const token=this.evBegin('ギフトバトル vs '+rival.name, '応援メーターの競り合い。盛り上げの使いどころが勝敗を分ける');
if(window.BGM) BGM.setMode('battle');
this.setStageBg('stage');
const mainIdx = G.typeKey==='talk'? 0:0;
const mainName=TYPES[G.typeKey].abilities[mainIdx], mentalName=TYPES[G.typeKey].abilities[MENTAL[G.typeKey]];
const bars=this.battleBars('あなた（'+mainName+'）', rival.name);
if(this.textures.exists(FACE_OF_RIVAL[rival.name]||'face-fan')){ const im=this.add.image(96,432,FACE_OF_RIVAL[rival.name]||'face-fan').setDisplaySize(56,56); this.evLayer.add(im); bars.foeLbl.setX(128); }
const S={ you:0, foe:0, elapsed:0, charges:GB.boostCharges, boostUntil:0, yokokuDone:false, finalDone:false, done:false,
youRate: 6 + G.vals[mainIdx]*0.55 + G.vals[MENTAL[G.typeKey]]*0.30,
foeRate: 6 + (42 + G.matchCount*7 + rnd(0,10))*0.55 + 30*0.30, nextGift: 900 };
// 盛り上げボタン (アクション帯の固定位置に自前で置く)
const bg=this.add.graphics(); this.evLayer.add(bg);
this.drawSlash(bg,170,1506,440,132,22,SPEC.COLOR_MAIN,3,SPEC.COLOR_PAPER);
const bt=this.evTxt(390,1540,'盛り上げ！',44,'#f5f2ea',{fontStyle:'bold'}).setOrigin(0.5,0);
const bc=this.evTxt(390,1596,'残り '+S.charges+' 回（3秒ブースト）',26,'#f5f2ea').setOrigin(0.5,0);
bg.setInteractive(new Phaser.Geom.Polygon(this.slashPts(170,1506,440,132,22)), Phaser.Geom.Polygon.Contains);
bg.on('pointerdown',()=>{ if(S.done||S.charges<=0||Date.now()<S.boostUntil) return;
S.charges--; S.boostUntil=Date.now()+GB.boostMs; Snd.boostOn(); bc.setText('残り '+S.charges+' 回（ブースト中！）');
this.showWord('盛り上げ！',{size:80,holdMs:300});
});
const skip=this.evTxt(736,222,'結果へ ≫',26,'#8f86a3',{fontStyle:'bold'}).setOrigin(1,0);
skip.setInteractive(); skip.on('pointerdown',()=>{ if(!S.done){ S.elapsed=GB.durationMs; } });
const loop=this.evEvery(GB.tickMs,()=>{
if(S.done) return;
S.elapsed+=GB.tickMs;
const now=Date.now();
const boostMul = now<S.boostUntil? GB.boostMul : 1;
if(now>=S.boostUntil && bc.text.includes('ブースト中')) bc.setText('残り '+S.charges+' 回（3秒ブースト）');
const finalMul = S.elapsed>=GB.durationMs*0.85? 1.3: 1;
S.you += S.youRate * (GB.tickMs/1000) * boostMul * finalMul * (0.7+Math.random()*0.6);
S.foe += S.foeRate * (GB.tickMs/1000) * finalMul * (0.7+Math.random()*0.6);
if(S.elapsed>=S.nextGift){ S.nextGift=S.elapsed+rnd(1100,2400);
const toYou=Math.random()< S.youRate/(S.youRate+S.foeRate);
const size=rnd(1,3); const gain=(toYou? S.youRate: S.foeRate)*0.35*size;
if(toYou) S.you+=gain; else S.foe+=gain;
Snd.gift(size); this.giftFly(toYou,size);
}
const maxV=Math.max(100,S.you,S.foe);
bars.youBar.width=4+556*(S.you/maxV); bars.foeBar.width=4+556*(S.foe/maxV);
bars.youVal.setText(fmt(S.you)); bars.foeVal.setText(fmt(S.foe));
const diff=Math.round(S.you-S.foe);
bars.diffTxt.setText(diff>0? '+'+fmt(diff)+' リード': diff<0? fmt(diff)+' 追い上げ中':'互角');
bars.diffTxt.setColor(diff>0?'#ffc93c': diff<0?'#39aaff':'#f5f2ea');
bars.timerTxt.setText('残り '+Math.max(0,Math.ceil((GB.durationMs-S.elapsed)/1000))+'秒');
if(!S.yokokuDone && S.elapsed>=GB.durationMs*0.72){ S.yokokuDone=true;
const total=S.you+S.foe, close=Math.abs(diff)<total*0.15;
if(close){ Snd.yokoku(4); this.edgeFlash(0xff3b52,2); this.showWord('接戦！',{size:110,color:'#ff3b52',holdMs:500}); }
else if(diff>0){ Snd.yokoku(5); this.showWord('リード！',{size:100,color:'#ffc93c',holdMs:500}); }
else { Snd.yokoku(2); this.showWord('劣勢…',{size:100,color:'#39aaff',holdMs:500}); }
}
if(!S.finalDone && S.elapsed>=GB.durationMs*0.9){ S.finalDone=true; Snd.surge(); this.evTxt(390,540,'最終盤！ ギフトの伸び率アップ',30,'#ffc93c',{fontStyle:'bold'}).setOrigin(0.5,0); }
if(S.elapsed>=GB.durationMs){ S.done=true; loop.remove(); this.giftBattleResult(rival, S, mainName, mentalName); }
});
},
giftBattleResult(rival, S, mainName, mentalName){
const GB=DAY.giftBattle;
const diff=S.you-S.foe;
const res = diff>5? 'win' : diff<-5? 'lose':'draw';
const pt = GB.rewardPt[res];
const fr=GB.followerRate[res];
const fGain=Math.max(fr[1], Math.round(G.followers*fr[0]));
G.followers+=fGain; G.matchCount++;
G.matchLog.unshift('ギフトバトル '+(res==='win'?'勝利':res==='draw'?'引分':'敗北')+' vs '+rival.name);
if(res==='win'){ Snd.winJingle(); this.burst(390,444,50,[0xff2e9a,0xffc93c,0xffffff],1.1); }
else if(res==='lose') Snd.loseJingle(); else Snd.good();
const cause = res==='win'
? mainName+' '+Math.round(G.vals[G.typeKey==='talk'?0:0])+' の集客と'+mentalName+'の粘りでギフトが集まった'
: res==='lose'? '終盤に'+mentalName+'が持たず失速。'+rival.name+'の盛り上げに飲まれた'
: '互角の競り合い。'+mainName+'の伸びが勝敗を分けなかった';
this.evLater(500,()=>{ this.finishEvent({ pt, title:'ギフトバトル '+(res==='win'?'勝利！':res==='draw'?'引き分け':'敗北…')+'（フォロワー+'+fmt(fGain)+'）',
cause, chara: res==='win'?'joy': res==='lose'?'sad':'normal' }); });
},
// ---------- ランキング戦 (プチラン/ギフラン写像) ----------
rankingBattle(){
const RK=DAY.ranking;
const token=this.evBegin('ランキング戦', '応援ptレース ― 順位は報酬帯で区切られる。区間ごとに攻め/堅実を選べる');
if(window.BGM) BGM.setMode('battle');
this.setStageBg('stage');
const mainIdx=0, mainName=TYPES[G.typeKey].abilities[mainIdx];
const npcNames=['星野ひかり','DJ雷太','新人みお','月詠ルナ','カズマックス','ぽむ','電脳タロウ'];
const entrants=[{name:'あなた', you:true, pts:0, skill: 6 + G.vals[mainIdx]*0.55 + G.vals[MENTAL[G.typeKey]]*0.30}];
npcNames.forEach((n,i)=>entrants.push({name:n, pts:0, skill: 20 + i*3.2 + rnd(0,8) + G.matchCount*1.5, surge:1}));
const S={ elapsed:0, seg:0, paused:false, done:false, stanceMul:1, stallUntil:0, finalFx:false };
// 順位表 (ステージ内)
const rowsG=this.add.graphics(); this.evLayer.add(rowsG);
const rowObjs=entrants.map((e,i)=>{
const nameT=this.evTxt(70,310+i*43,'',27,'#f5f2ea');
const ptsT=this.evTxt(560,310+i*43,'',27,'#f5f2ea').setOrigin(1,0);
return {nameT, ptsT};
});
const bandLbl=this.evTxt(390,648,'',28,'#ffc93c',{fontStyle:'bold'}).setOrigin(0.5,0);
const timerT=this.evTxt(736,222,'',27,'#cfc4d8').setOrigin(1,0);
const renderTable=()=>{
const sorted=[...entrants].sort((a,b)=>b.pts-a.pts);
rowsG.clear();
sorted.forEach((e,i)=>{
const y=306+i*43;
if(e.you){ rowsG.fillStyle(0xff2e9a,0.25); rowsG.fillRect(44,y-4,692,38); }
rowObjs[i].nameT.setText((i+1)+'位 '+e.name+(e.you?'（'+mainName+'）':''));
rowObjs[i].nameT.setColor(e.you?'#ff2e9a':'#f5f2ea');
rowObjs[i].nameT.setY(y); rowObjs[i].ptsT.setY(y);
rowObjs[i].ptsT.setText(fmt(e.pts)+'pt');
});
RK.bands.forEach(b=>{ const y=306+b.rankMax*43-6; rowsG.lineStyle(3,0xffc93c,0.8); rowsG.lineBetween(44,y,736,y); });
const myRank=sorted.findIndex(e=>e.you)+1;
const myBand=RK.bands.findIndex(b=>myRank<=b.rankMax);
if(myBand<RK.bands.length-1){ const borderPts=sorted[RK.bands[myBand].rankMax-1].pts;
bandLbl.setText('現在 '+myRank+'位（'+RK.bands[myBand].name+'） ・ あと '+fmt(Math.max(0,borderPts-entrants[0].pts+1))+'ptで上の帯');
} else bandLbl.setText('現在 '+myRank+'位（'+RK.bands[myBand].name+'）');
return myRank;
};
renderTable();
const loop=this.evEvery(RK.tickMs,()=>{
if(S.paused||S.done) return;
S.elapsed+=RK.tickMs;
const inFinal = S.elapsed>=RK.durationMs*0.66;
const mul = inFinal? RK.finalRushMul: 1;
entrants.forEach(e=>{
let r=e.skill*mul*(0.7+Math.random()*0.6);
if(e.you){ r*=S.stanceMul; if(Date.now()<S.stallUntil) r*=0.3; }
else r*=e.surge;
e.pts += r*(RK.tickMs/1000);
});
if(Math.random()<0.012){ Snd.gift(rnd(1,2)); }
timerT.setText('残り '+Math.max(0,Math.ceil((RK.durationMs-S.elapsed)/1000))+'秒');
if(S.seg<RK.checkpoints.length && S.elapsed>=RK.checkpoints[S.seg]){ S.seg++; this.rankingCheckpoint(entrants, S, renderTable, mainName); return; }
if(inFinal && !S.finalFx){ S.finalFx=true; Snd.surge();
entrants.forEach(e=>{ if(!e.you && Math.random()<0.06) e.surge=1.5; if(!e.you && Math.random()<0.05) e.surge=0.5; });
this.showWord('最終区間！',{size:72,holdMs:500,color:'#ffc93c'});
}
renderTable();
if(S.elapsed>=RK.durationMs){ S.done=true; loop.remove(); this.rankingResult(renderTable(), mainName); }
});
},
rankingCheckpoint(entrants, S, renderTable, mainName){
S.paused=true; this.busy=false; Snd.checkpoint();
this.showWord('チェックポイント',{size:64,holdMs:400});
renderTable();
this.clearArea();
const mainVal=G.vals[0];
const failRate=Math.round(clamp(DAY.ranking.attackFailRateBase - mainVal*0.002, 0.10, 0.30)*100);
this.choiceButtons([
{label:'攻める', sub:'伸び×1.5 / 失速率'+failRate+'%', onTap:()=>{
this.busy=true;
S.stanceMul=DAY.ranking.attackMul;
if(Math.random()<failRate/100){ S.stallUntil=Date.now()+6000; this.log('攻めが裏目… この区間は失速する','#ff3b52'); }
else this.log('攻めを選択（伸び×1.5）','#ffc93c');
S.paused=false; this.clearArea();
}},
{label:'堅実', sub:'伸び×1.0 / 確実に+2pt', onTap:()=>{
this.busy=true;
S.stanceMul=1; entrants[0].pts+=2; this.log('堅実を選択（+2pt保証）','#4dd8e6');
S.paused=false; this.clearArea();
}}
]);
},
rankingResult(rank, mainName){
const RK=DAY.ranking;
const band=RK.bands.find(b=>rank<=b.rankMax) || RK.bands[RK.bands.length-1];
const fGain=Math.max(3, Math.round(G.followers*band.followerRate));
G.followers+=fGain; G.matchCount++;
G.matchLog.unshift('ランキング戦 '+rank+'位（'+band.name+'）');
if(rank<=3){ Snd.winJingle(); this.burst(390,444,50,[0xff2e9a,0xffc93c,0xffffff],1.1); }
else if(rank>=7) Snd.loseJingle(); else Snd.good();
const cause = rank<=3? mainName+' '+Math.round(G.vals[0])+' の集客が効いて上位帯に入った'
: rank>=7? 'ギフトの集まりが足りなかった。'+mainName+'の伸びが順位を押し上げなかった'
: '中位帯で踏みとどまった。あと一歩は'+mainName+'の伸び次第';
this.evLater(500,()=>{ this.finishEvent({ pt: band.pt, title:'ランキング戦 '+rank+'位・'+band.name+'（フォロワー+'+fmt(fGain)+'）',
cause, chara: rank<=3?'joy': rank>=7?'sad':'normal' }); });
}
});
})();
