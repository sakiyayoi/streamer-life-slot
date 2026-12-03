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
evBegin(title, sub, dimAlpha){
this.cleanupEvent();
this.busy=true; this.seqStart=Date.now(); this._skipping=false;
this.evToken=(this.evToken||0)+1;
this.evLayer=this.add.container(0,0).setDepth(30);
this.evEvents=[]; this.evTweens=[];
const bgRect=this.add.rectangle(W/2,441,748,470,0x0d0d12).setAlpha(dimAlpha!=null? dimAlpha: 0.93);
this.evLayer.add(bgRect);
const g=this.add.graphics();
this.drawSlash(g,16,206,748,470,24,null,4,SPEC.COLOR_PAPER);
g.fillStyle(0x0d0d12, dimAlpha!=null? 0.55: 0.88); g.fillRect(24,560,732,110);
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
// 序盤救済: 30日目までの舞台は「まずまず」ラインを 32→22 に引き下げる
const okLine = G.day<30? 22 : F.ok;
const thr = G.agency? {great:F.agencyGreat, good:F.agencyGood, ok:okLine} : {great:F.great, good:F.good, ok:okLine};
let bonus=0;
if(G.policy && G.policy.id==='genre' && G.policy.genreAbil[G.typeKey].includes(mainIdx)) bonus=DAY.policies[0].genreJudgeBonus;
const score = G.vals[mainIdx] + roleBonus()*2 + bonus + (extra||0) + rnd(-6,6);
const result = score>=thr.great? 'great' : score>=thr.good? 'good' : score>=thr.ok? 'ok' : 'fail';
return { score: Math.round(score), result, bonus, goodLine: thr.good };
},
stageReward(result, mainIdx, venueName, cause, scoreInfo){
const R=DAY.stageRewardPt;
const pt = result==='great'? R.great : result==='good'? R.good : result==='ok'? R.ok : 0;
let fGain=0;
if(result==='great'){ fGain=Math.max(8, Math.round(G.followers*0.05)); Snd.fanfare(); }
else if(result==='good'){ fGain=Math.max(3, Math.round(G.followers*0.02)); Snd.good(); }
else if(result==='fail'){ Snd.bad(); this.badMoment(); }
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
if(scoreInfo){ const lack=scoreInfo.goodLine - scoreInfo.score;
// スコア開示: 成功ラインと「成功まであと○」を併記する
this.log('スコア '+scoreInfo.score+' ／ 成功ライン '+scoreInfo.goodLine+(lack>0? '（成功まであと '+lack+'）':' 達成'),'#cfc4d8'); }
this.finishEvent({ pt, title: venueName+' ― '+(result==='great'?'大成功！':result==='good'?'成功':result==='ok'?'まずまず':'失敗…'),
cause, specMsg, chara: result==='great'?'buzz': result==='good'?'joy': result==='fail'?'sad':'normal' });
},
finishEvent(o){
this.cleanupEvent();
this.refreshAbilities();
if(o.pt) { G.dayPoints+=o.pt; }
this.refreshMeter(); this.refreshHeader();
if(o.chara) this.setChara(o.chara);
this.log(o.title+'（+'+(o.pt||0)+'pt）', (o.pt||0)>=6? SPEC.COLOR_MAIN_CSS :'#cfc4d8');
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
this.evTxt(200,360,'相手の構え: 「'+A.moves[moveIdx]+'」',34,'#f5f2ea',{fontStyle:'bold'});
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
const {score, result, goodLine} = this.judgeStageScore(choice.abil, rel);
const abilName=TYPES[G.typeKey].abilities[choice.abil];
const abilVal=Math.round(G.vals[choice.abil]);
// 色予告 → リール式判定 (選んだ能力の行で短く演出)
const yokoCol = result==='great'? 0xff2e9a : result==='good'? 0x2fdc80 : result==='ok'? 0xe6ecfb : 0x5a6687;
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
this.stageReward(result, venue.main, venue.name, cause, { score, goodLine });
});
},
// ---------- 型C: 一発勝負 (タイミングバー) ----------
stageTimingGame(){
const venue=this.pickVenue('C');
const token=this.evBegin('一発勝負 ― '+venue.name, 'バーを止める精度 × 能力で決まる。入力が効くのはこの型だけ');
const mainIdx=venue.main, abilName=TYPES[G.typeKey].abilities[mainIdx];
this.evTxt(390,320,abilName+' '+Math.round(G.vals[mainIdx])+' で勝負',34,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setOrigin(0.5,0);
const barX=70, barW=640, barY=430;
const g=this.add.graphics(); this.evLayer.add(g);
g.fillStyle(0x2a2140,1); g.fillRect(barX,barY,barW,48);
g.fillStyle(0x2fdc80,0.55); g.fillRect(barX+barW*0.30,barY,barW*0.40,48); // good帯 (中心±0.20)
g.fillStyle(0xff2e9a,1); g.fillRect(barX+barW*0.41,barY,barW*0.18,48); // perfect帯 (中心±0.09) はピンク発光 (金は信号色のため使わない)
g.fillStyle(0xffffff,0.4); g.fillRect(barX+barW*0.47,barY,barW*0.06,48);
g.lineStyle(3,0xf5f2ea,1); g.strokeRect(barX,barY,barW,48);
const marker=this.add.rectangle(barX,barY+24,10,72,0xff2e9a); this.evLayer.add(marker);
const state={ t: Math.random()*6, stopped:false };
const speed=2.6; // rad/s
const ev=this.evEvery(16,()=>{ state.t+=0.016*speed; const p=0.5+0.5*Math.sin(state.t); marker.x=barX+barW*p; });
this.evTxt(390,520,'真ん中のピンクがベスト。タイミングは自分で止める',27,'#cfc4d8').setOrigin(0.5,0);
this.clearArea();
this.busy=false; // タイミング入力待ち
this.mainButton('ここで止める！',{onTap:()=>{
if(state.stopped || this.evToken!==token) return;
state.stopped=true; this.busy=true; ev.remove();
const p=(marker.x-barX)/barW, dist=Math.abs(p-0.5);
const quality = dist<=0.09? 2 : dist<=0.20? 1 : 0;
Snd.timingStop(quality);
const extra = quality===2? 12 : quality===0? -10 : 0;
const {result, score, goodLine}=this.judgeStageScore(mainIdx, extra);
const qWord = quality===2?'精度◎': quality===1?'精度○':'精度△…止め損ねた';
this.evTxt(390,580,qWord,40, quality===2? SPEC.COLOR_MAIN_CSS :'#f5f2ea',{fontStyle:'bold'}).setOrigin(0.5,0);
this.evLater(650,()=>{
const cause = (result==='great'||result==='good')
? qWord+' × '+abilName+' '+Math.round(G.vals[mainIdx])+'。止めた位置と能力の両方が効いた'
: qWord+'。'+abilName+' '+Math.round(G.vals[mainIdx])+' では届かなかった';
this.stageReward(result, mainIdx, venue.name, cause, { score, goodLine });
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
{ const tg=this.add.graphics(); tg.lineStyle(2,0xf5f2ea,0.35); tg.strokeRect(170,335,560,34); tg.strokeRect(170,415,560,34); this.evLayer.add(tg); }
o.diffTxt=this.evTxt(390,472,'',36,'#f5f2ea',{fontStyle:'bold'}).setOrigin(0.5,0);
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
// 対戦相手は GB の通し番号で弱い順に一巡する (格下→互角→格上)。
// 試合通し番号で回すと中盤に格上が集中し、育成段階で勝率が大きく崩れるため
const GB_RIVAL_ORDER=['新人みお','DJ雷太','星野ひかり'];
const rivalName=GB_RIVAL_ORDER[Math.floor(G.matchCount/2) % GB_RIVAL_ORDER.length];
const rival=G.rivals.find(r=>r.name===rivalName) || G.rivals[G.matchCount % G.rivals.length];
const token=this.evBegin('ギフトバトル vs '+rival.name, '応援メーターの競り合い。盛り上げの使いどころが勝敗を分ける', 0.45);
this.clearArea(); // 前画面の「イベントへ進む」を残すと、対戦中のタップが貫通して試合が再起動してしまう (型Aと同処理)
if(window.BGM) BGM.setMode('battle');
this.setStageBg('stage');
// 試合の主能力は週替わり (試合ペアごとに全能力を一巡する。dayStart の予告表示と同式)
const mainIdx = Math.floor(G.matchCount/2) % G.vals.length;
const mainName=TYPES[G.typeKey].abilities[mainIdx], mentalName=TYPES[G.typeKey].abilities[MENTAL[G.typeKey]];
const bars=this.battleBars('あなた（'+mainName+'）', rival.name);
if(this.textures.exists(FACE_OF_RIVAL[rival.name]||'face-fan')){ const im=this.add.image(92,432,FACE_OF_RIVAL[rival.name]||'face-fan').setDisplaySize(96,96); this.evLayer.add(im); bars.foeLbl.setX(150); }
// 相手はプレイヤー相対: 自分の主能力・メンタルから導く (絶対値だと序盤は絶望、終盤は消化試合になる)。
// ライバル係数は名前と強さの一致 (ひかり=格上 1.15 / 雷太=互角 1.0 / みお=格下 0.85)。
// ギフトは勝っている側に集まる増幅構造のため、レート差が数%でも勝敗は大きく傾く。
// 係数1.0 の相手が自分のレートとほぼ互角 (約-0.9) になるよう定数を較正した
// (tools/simulate-v4.mjs 実測: ブーストなし勝率40%級 / 使用時65%級)。
const RIVAL_COEF={ '星野ひかり':1.15, 'DJ雷太':1.0, '新人みお':0.85 };
const rivalCoef = RIVAL_COEF[rival.name]!=null? RIVAL_COEF[rival.name] : 1.0;
const S={ you:0, foe:0, elapsed:0, charges:GB.boostCharges, boostUntil:0, yokokuDone:false, finalDone:false, done:false, mainIdx,
youRate: 6 + G.vals[mainIdx]*0.55 + G.vals[MENTAL[G.typeKey]]*0.30,
foeRate: rivalCoef * (3 + (G.vals[mainIdx]*1.0 + 3 + G.matchCount*0.2 + rnd(0,6))*0.55 + G.vals[MENTAL[G.typeKey]]*0.30), nextGift: 900,
giftChain: 0, giftChainAt: 0 };
// 1ステップ分の蓄積 (通常ループとスキップ時の早送りシミュレーションで共用する)
const stepBattle=(dt)=>{
S.elapsed+=dt;
const boostMul = Date.now()<S.boostUntil? GB.boostMul : 1;
const finalMul = S.elapsed>=GB.durationMs*0.85? 1.3: 1;
// 劣勢時の隠れた救済 (公表しない): 累積差の比率が開いた分だけ自分の伸びを裏で底上げする。
// 式と定数は simulate-v4.mjs の移植と一致させること
const RB=GB.rubberBand;
let rbMul=1;
const tot=S.you+S.foe;
if(tot>0){ const deficitR=(S.foe-S.you)/tot;
if(deficitR>RB.minDeficit){ const timeK=RB.timeBase + (1-RB.timeBase)*(S.elapsed/GB.durationMs);
rbMul=1+Math.min(RB.maxMul-1, (deficitR-RB.minDeficit)*RB.slope)*timeK; } }
S.you += S.youRate * (dt/1000) * boostMul * finalMul * rbMul * (0.7+Math.random()*0.6);
S.foe += S.foeRate * (dt/1000) * finalMul * (0.7+Math.random()*0.6);
if(S.elapsed>=S.nextGift){ S.nextGift=S.elapsed+rnd(1100,2400);
const toYou=Math.random()< S.youRate/(S.youRate+S.foeRate);
const size=rnd(1,3); const gain=(toYou? S.youRate: S.foeRate)*0.35*size;
if(toYou) S.you+=gain; else S.foe+=gain;
return { toYou, size };
}
return null;
};
// 盛り上げボタン (アクション帯の固定位置に自前で置く)
const bg=this.add.graphics(); this.evLayer.add(bg);
this.drawSlash(bg,170,1506,440,132,22,SPEC.COLOR_MAIN,3,SPEC.COLOR_PAPER);
const bt=this.evTxt(390,1540,'盛り上げ！',44,'#f5f2ea',{fontStyle:'bold'}).setOrigin(0.5,0);
const bc=this.evTxt(390,1596,'残り '+S.charges+' 回（'+(GB.boostMs/1000)+'秒ブースト）',26,'#f5f2ea').setOrigin(0.5,0);
bg.setInteractive(new Phaser.Geom.Polygon(this.slashPts(170,1506,440,132,22)), Phaser.Geom.Polygon.Contains);
bg.on('pointerdown',()=>{ if(S.done||S.charges<=0||Date.now()<S.boostUntil) return;
S.charges--; S.boostUntil=Date.now()+GB.boostMs; Snd.boostOn(); bc.setText('残り '+S.charges+' 回（ブースト中！）');
this.showWord('盛り上げ！',{size:80,holdMs:300});
});
const skip=this.evTxt(736,222,'結果へ ≫',26,'#8f86a3',{fontStyle:'bold'}).setOrigin(1,0);
skip.setInteractive(); skip.on('pointerdown',()=>{ if(S.done) return;
// スキップ抜け道の封鎖: 残り時間を正規の蓄積式で最後までシミュレートしてから結果を出す
// (経過のまま確定させると「引分+4pt」が保証されてしまうため)
while(S.elapsed<GB.durationMs) stepBattle(GB.tickMs);
S.done=true; loop.remove();
this.giftBattleResult(rival, S, mainName, mentalName);
});
const loop=this.evEvery(GB.tickMs,()=>{
if(S.done) return;
const giftEv=stepBattle(GB.tickMs);
if(Date.now()>=S.boostUntil && bc.text.includes('ブースト中')) bc.setText('残り '+S.charges+' 回（'+(GB.boostMs/1000)+'秒ブースト）');
if(giftEv){
if(giftEv.toYou){ // 自分の連続ギフト取得で音程が逐級上がる (上限 maxStep、resetMs 無取得でリセット)
const nowMs=Date.now();
S.giftChain = (nowMs - S.giftChainAt <= GB.giftChain.resetMs)? Math.min(S.giftChain+1, GB.giftChain.maxStep+1) : 1;
S.giftChainAt=nowMs;
Snd.gift(giftEv.size, S.giftChain-1);
} else Snd.gift(giftEv.size);
this.giftFly(giftEv.toYou,giftEv.size); }
const maxV=Math.max(40,S.you,S.foe);
bars.youBar.width=4+556*(S.you/maxV); bars.foeBar.width=4+556*(S.foe/maxV);
bars.youVal.setText(fmt(S.you)); bars.foeVal.setText(fmt(S.foe));
const diff=Math.round(S.you-S.foe);
bars.diffTxt.setText(diff>0? '+'+fmt(diff)+' リード': diff<0? fmt(diff)+' 追い上げ中':'互角');
bars.diffTxt.setColor(diff>0?'#ff2e9a': diff<0?'#39aaff':'#f5f2ea');
bars.timerTxt.setText('残り '+Math.max(0,Math.ceil((GB.durationMs-S.elapsed)/1000))+'秒');
if(!S.yokokuDone && S.elapsed>=GB.durationMs*0.72){ S.yokokuDone=true;
const total=S.you+S.foe, close=Math.abs(diff)<total*0.15;
if(close){ Snd.yokoku(4); this.edgeFlash(0xff3b52,2); this.showWord('接戦！',{size:110,color:'#ff3b52',holdMs:500}); }
else if(diff>0){ Snd.yokoku(5); this.showWord('リード！',{size:100,color:'#ff2e9a',holdMs:500}); }
else { Snd.yokoku(2); this.showWord('劣勢…',{size:100,color:'#39aaff',holdMs:500}); }
}
if(!S.finalDone && S.elapsed>=GB.durationMs*0.9){ S.finalDone=true; Snd.surge(); this.evTxt(390,540,'最終盤！ ギフトの伸び率アップ',30,SPEC.COLOR_MAIN_CSS,{fontStyle:'bold'}).setOrigin(0.5,0); }
if(S.elapsed>=GB.durationMs){ S.done=true; loop.remove(); this.giftBattleResult(rival, S, mainName, mentalName); }
});
},
giftBattleResult(rival, S, mainName, mentalName){
const GB=DAY.giftBattle;
const diff=S.you-S.foe;
// 引分窓は固定ptでなく最終総量の±3% (序盤の小差と終盤の大差を同じ物差しにしない)
const drawWindow=(S.you+S.foe)*0.03;
const res = diff>drawWindow? 'win' : diff<-drawWindow? 'lose':'draw';
const pt = GB.rewardPt[res];
const fr=GB.followerRate[res];
const fGain=Math.max(fr[1], Math.round(G.followers*fr[0]));
G.followers+=fGain; G.matchCount++;
G.matchLog.unshift('ギフトバトル '+(res==='win'?'勝利':res==='draw'?'引分':'敗北')+' vs '+rival.name);
if(res==='win'){ Snd.winJingle(); this.burst(390,444,50,[0xff2e9a,0xffffff,0x4dd8e6],1.1); }
else if(res==='lose'){ Snd.loseJingle(); this.badMoment(); } else Snd.good();
// 因果行は定型文でなく実測ベース: 相手レートと自分のレートの差から逆算する
const needed = Math.max(1, Math.ceil((S.foeRate - S.youRate)/0.55));
const cause = res==='win'
? mainName+' '+Math.round(G.vals[S.mainIdx])+' の集客ペースが相手を上回った（'+mentalName+'の粘りも効いた）'
: res==='lose'? mainName+' あと約'+needed+' 伸ばせば競れる相手だった'+(S.charges>0? '。盛り上げを'+S.charges+'回残したのも響いた':'（盛り上げは使い切った）')
: '互角の競り合い。'+mainName+'の伸びが勝敗を分けなかった';
this.evLater(500,()=>{ this.finishEvent({ pt, title:'ギフトバトル '+(res==='win'?'勝利！':res==='draw'?'引き分け':'敗北…')+'（フォロワー+'+fmt(fGain)+'）',
cause, chara: res==='win'?'joy': res==='lose'?'sad':'normal' }); });
},
// ---------- ランキング戦 (プチラン/ギフラン写像) ----------
rankingBattle(){
const RK=DAY.ranking;
const token=this.evBegin('ランキング戦', '応援ptレース ― 順位は報酬帯で区切られる。区間ごとに攻め/堅実を選べる', 0.45);
this.clearArea(); // 前画面の「イベントへ進む」を残すと、レース中のタップが貫通して試合が再起動してしまう (型Aと同処理)
if(window.BGM) BGM.setMode('battle');
this.setStageBg('stage');
// 主能力はギフトバトルと週替わりで共通 (試合ペアごとに一巡)
const mainIdx=Math.floor(G.matchCount/2) % G.vals.length, mainName=TYPES[G.typeKey].abilities[mainIdx];
const npcNames=['星野ひかり','DJ雷太','新人みお','月詠ルナ','カズマックス','ぽむ','電脳タロウ'];
const entrants=[{name:'あなた', you:true, pts:0, skill: 6 + G.vals[mainIdx]*0.55 + G.vals[MENTAL[G.typeKey]]*0.30}];
// NPCもプレイヤー相対: 自分の skill に係数を掛けて導く (格下3人・互角1人・格上3人の梯子)
npcNames.forEach((n,i)=>entrants.push({name:n, pts:0, skill: entrants[0].skill*(0.72 + i*0.075) + rnd(0,4), surge:1}));
const S={ elapsed:0, seg:0, paused:false, done:false, stanceMul:1, stallUntil:0, finalFx:false, stances:[] };
// 順位表 (ステージ内)
const rowsG=this.add.graphics(); this.evLayer.add(rowsG);
const rowObjs=entrants.map((e,i)=>{
const nameT=this.evTxt(70,310+i*43,'',27,'#f5f2ea');
const ptsT=this.evTxt(560,310+i*43,'',27,'#f5f2ea').setOrigin(1,0);
return {nameT, ptsT};
});
const bandLbl=this.evTxt(390,648,'',28,'#f5f2ea',{fontStyle:'bold'}).setOrigin(0.5,0);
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
RK.bands.forEach(b=>{ const y=306+b.rankMax*43-6; rowsG.lineStyle(3,0xf5f2ea,0.55); rowsG.lineBetween(44,y,736,y); });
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
// 劣勢時の隠れた救済 (公表しない): 上位帯ボーダー (3位) との差の比率に応じて自分の伸びを底上げする。
// 式と定数は simulate-v4.mjs の移植と一致させること
const RBd=RK.rubberBand;
const borderPts=[...entrants].sort((a,b)=>b.pts-a.pts)[2].pts;
let youRbMul=1;
const myPts=entrants[0].pts;
if(borderPts>0 && myPts<borderPts){ const deficitR=(borderPts-myPts)/borderPts;
const timeK=RBd.timeBase + (1-RBd.timeBase)*(S.elapsed/RK.durationMs);
youRbMul=1+Math.min(RBd.maxMul-1, deficitR*RBd.slope)*timeK; }
entrants.forEach(e=>{
let r=e.skill*mul*(0.7+Math.random()*0.6);
if(e.you){ r*=S.stanceMul*youRbMul; if(S.elapsed<S.stallUntil) r*=0.3; }
else r*=e.surge;
e.pts += r*(RK.tickMs/1000);
});
if(Math.random()<0.012){ Snd.gift(rnd(1,2)); }
timerT.setText('残り '+Math.max(0,Math.ceil((RK.durationMs-S.elapsed)/1000))+'秒');
if(S.seg<RK.checkpoints.length && S.elapsed>=RK.checkpoints[S.seg]){ S.seg++; this.rankingCheckpoint(entrants, S, renderTable, mainName); return; }
if(inFinal && !S.finalFx){ S.finalFx=true; Snd.surge();
entrants.forEach(e=>{ if(!e.you && Math.random()<0.06) e.surge=1.5; if(!e.you && Math.random()<0.05) e.surge=0.5; });
this.showWord('最終区間！',{size:72,holdMs:500,color:'#ff2e9a'});
}
const finalRank=renderTable();
if(S.elapsed>=RK.durationMs){ S.done=true; loop.remove();
// 因果行用の実測情報: 自分のpt / 上位帯 (3位) との差 / 区間の判断履歴
const sorted=[...entrants].sort((a,b)=>b.pts-a.pts);
const info={ myPts: entrants[0].pts, gapToTopBand: Math.max(0, Math.round(sorted[2].pts - entrants[0].pts)),
stances: S.stances.slice(), mainIdx };
this.rankingResult(finalRank, mainName, info); }
});
},
rankingCheckpoint(entrants, S, renderTable, mainName){
S.paused=true; this.busy=false; Snd.checkpoint();
S.stanceMul=1; // 倍率は区間限定: チェックポイントを越えたら自動で戻る
this.showWord('チェックポイント',{size:64,holdMs:400});
renderTable();
this.clearArea();
const mainVal=G.vals[Math.floor(G.matchCount/2) % G.vals.length];
const failRate=Math.round(clamp(DAY.ranking.attackFailRateBase - mainVal*0.002, 0.10, 0.30)*100);
// 失速はこの区間の残り全部に効く (次のチェックポイント or ゴールまで)
const segEnd = S.seg<DAY.ranking.checkpoints.length? DAY.ranking.checkpoints[S.seg] : DAY.ranking.durationMs;
this.choiceButtons([
{label:'攻める', sub:'この区間 伸び×1.5 / 失速率'+failRate+'%', onTap:()=>{
this.busy=true;
S.stanceMul=DAY.ranking.attackMul;
if(Math.random()<failRate/100){ S.stallUntil=segEnd; S.stances.push('攻め→失速'); this.log('攻めが裏目… この区間の残りは失速する','#ff3b52'); }
else { S.stances.push('攻め'); this.log('攻めを選択（この区間 伸び×1.5）',SPEC.COLOR_MAIN_CSS); }
S.paused=false; this.clearArea();
}},
{label:'堅実', sub:'伸び×1.0 / 首位ptの4%を即加算', onTap:()=>{
this.busy=true;
S.stanceMul=1;
const leaderPts=Math.max(...entrants.map(e=>e.pts));
const add=Math.max(1, Math.round(leaderPts*0.04));
entrants[0].pts+=add; S.stances.push('堅実');
this.log('堅実を選択（首位ptの4% = +'+add+'pt）','#4dd8e6');
S.paused=false; this.clearArea();
}}
]);
},
rankingResult(rank, mainName, info){
const RK=DAY.ranking;
const band=RK.bands.find(b=>rank<=b.rankMax) || RK.bands[RK.bands.length-1];
const fGain=Math.max(3, Math.round(G.followers*band.followerRate));
G.followers+=fGain; G.matchCount++;
G.matchLog.unshift('ランキング戦 '+rank+'位（'+band.name+'）');
if(rank<=3){ Snd.winJingle(); this.burst(390,444,50,[0xff2e9a,0xffffff,0x4dd8e6],1.1); }
else if(rank>=7){ Snd.loseJingle(); this.badMoment(); } else Snd.good();
// 因果行は実測ベース: 上位帯までのpt差と、自分の区間判断に触れる
const stanceTxt = info && info.stances.length? ' 区間の判断は '+info.stances.join(' → ')+' だった' : '';
const cause = rank<=3? mainName+' '+Math.round(G.vals[info? info.mainIdx:0])+' の集客が効いて上位帯に入った。'+stanceTxt
: rank>=7? '上位帯まであと約'+(info? info.gapToTopBand:0)+'pt届かなかった。'+stanceTxt
: '中位帯で踏みとどまった。上位帯まであと約'+(info? info.gapToTopBand:0)+'pt。'+stanceTxt;
this.evLater(500,()=>{ this.finishEvent({ pt: band.pt, title:'ランキング戦 '+rank+'位・'+band.name+'（フォロワー+'+fmt(fGain)+'）',
cause, chara: rank<=3?'joy': rank>=7?'sad':'normal' }); });
}
});
})();
