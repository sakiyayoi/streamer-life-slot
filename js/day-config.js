// ============================================================
// 日次構造パラメータ (window.DAY_CONFIG) — v4
// ------------------------------------------------------------
// 構造変更 (本人の決定): 1タップ=1ヶ月×12 → 1タップ=1日×90 (3ヶ月)。
// スターメーターは実在仕様どおり「その日のゲージ」として毎日リセットし、
// 夜にボーダー判定で星が増減する。ボーダーは同期との相対値で日ごとに動く。
// 配置は 日次 (毎日スピン+夜の確定) / 週次 (土曜=試合) / 月次 (方針選択) の3層。
// 較正: tools/simulate-v4.mjs (40,000周, 継承なし初回)
//   PT倍率8 / ボーダー talk[16,22,30] song[14,19,26] / 星閾値[22,50,84,120]
//   → S到達率 実況0.25% / 歌0.22% (目標0.2〜0.4%)
//   クラス分布: D約35 / C約40 / B約20 / A約4.4 / S約0.25
// ============================================================
window.DAY_CONFIG = {
  totalDays: 90,
  daysPerMonth: 30,
  weekdayNames: ['月','火','水','木','金','土','日'], // 1日目=月曜
  gainScale: 12/90,          // 1日の伸び = 従来1ヶ月分の 12/90 (30日で同等総量)
  ptMul: 8,                  // 日次メーターpt = round(Σ伸び × 8) + イベントpt

  // ---- 配置表 (3層) ----
  // 日次: スピン → (舞台/試合/節目) → コメント → 夜の確定 (星±)
  // 週次: 土曜 (dow=5) は試合。ギフトバトルとランキング戦を交互
  //       水曜は隔週で舞台 (読み合い/一発勝負を交互)、日曜は軽い通常日
  // 月次: 各月1日目に方針選択 (d=0,30,60)、45日目に分かれ道 (中間節目)
  matchDow: 5,               // 土曜
  stageDays: [9, 23, 37, 51, 65, 79],  // 0-indexed (10,24,38,52,66,80日目・全て水曜)
  forkDay: 44,               // 45日目

  // ---- 月次方針 (月の初めに1つ選ぶ。効果は数値で提示する) ----
  // genreAbil: ジャンル集中の対象能力index (型別)
  policies: [
    { id:'genre',   en:'GENRE FOCUS', names:{talk:'実況集中', song:'歌集中'},
      genreAbil:{ talk:[0,2], song:[0,1] },
      genreMul: 1.25,        // 対応能力の伸び ×1.25
      genreJudgeBonus: 5,    // 対応舞台の判定 +5
      effectText(tk){ return tk==='talk'
        ? 'トーク/リアクションの伸び ×1.25\n対応する舞台の判定スコア +5'
        : '歌唱/表現の伸び ×1.25\n対応する舞台の判定スコア +5'; } },
    { id:'regulars', en:'REGULARS', names:{talk:'常連固め', song:'常連固め'},
      meterMul: 1.15,        // メーター効率 ×1.15 (pt換算)
      betrayalMul: 0.5,      // 裏切りの被害 ×0.5
      fanLoveMul: 1.5,       // 応援度の伸び +50%
      effectText(){ return 'その日のメーターpt ×1.15\n裏切りの被害 ×0.5（フォロワーを守る）'; } },
    { id:'buzz',    en:'BUZZ GAMBLE', names:{talk:'バズ狙い', song:'バズ狙い'},
      buzzMul: 4,            // 大バズ確率 ×4
      betrayalRateMul: 2,    // 裏切り確率 ×2
      effectText(){ return '大バズの確率 ×4（フォロワー大跳ね）\n裏切りの発生確率 ×2（ハイリスク）'; } },
    { id:'steady',  en:'STEADY', names:{talk:'地盤固め', song:'地盤固め'},
      growthMul: 0.90,       // 伸び ×0.90
      starGuardRate: 0.5,    // 星マイナスを50%で回避
      surgeSdMul: 0.5,       // ボーダー変動 半減
      effectText(){ return '能力の伸び ×0.90（控えめ）\n星マイナスを50%で回避 / ボーダー変動は半分'; } }
  ],

  // ---- 日次の確率 (月率からの換算: ÷7.5。実数の格は維持) ----
  giftInterruptRate: 0.025,  // 応援ギフト集中 (月18%相当)
  giftInterruptPt: 4,
  freezeRatePerDay: 0.00008/7.5,   // フリーズ 0.008%/月 → 日次換算
  freezeGain: 2,                   // フリーズ時の全能力+ (15/7.5)
  reviveRatePerRainbowDay: 0.33/7.5, // 復活: 虹の日 33%/月 → 日次換算
  betrayal: {
    smallRate: 0.08/7.5, smallLoss: [0.03, 0.08],
    midRate: 0.03/7.5, midFromDay: 44, midLoss: [0.10, 0.20],
    foreshadowRate: 0.40,
    buzzRate: 0.008/7.5, buzzGain: [0.8, 2.0]
  },

  // ---- 舞台 (型A 読み合い / 型C 一発勝負) ----
  // 報酬ptは従来の舞台判定と同一 (大成功6/成功3/無事1/復活2)
  stageRewardPt: { great: 6, good: 3, ok: 1, revive: 2 },
  stageVenues: {
    A: { // 読み合い (コラボ系)
      talk: [ { name:'凸待ちコラボ', main:0 }, { name:'ライバルと対談', main:4 } ],
      song: [ { name:'コラボ歌枠', main:0 }, { name:'デュエット企画', main:1 } ]
    },
    C: { // 一発勝負 (タイミング)
      talk: [ { name:'大型企画イベント', main:1 }, { name:'ライブゲーム実況', main:2 } ],
      song: [ { name:'歌枠ライブ', main:0 }, { name:'耐久歌枠', main:2 } ]
    }
  },

  // ---- 試合1: ギフトバトル (1対1) ----
  giftBattle: {
    durationMs: 24000,       // 体感20〜30秒枠
    tickMs: 120,
    boostCharges: 3,         // 盛り上げの回数
    boostMul: 2.3, boostMs: 3000, // 盛り上げ: 自分の集まり ×2.3 が3秒
    rewardPt: { win: 8, draw: 4, lose: 2 },
    followerRate: { win: [0.06, 20], draw: [0.02, 8], lose: [0.005, 0] }
  },
  // ---- 試合2: ランキング戦 (プチラン/ギフラン写像・多人数レース) ----
  ranking: {
    durationMs: 24000,
    tickMs: 120,
    checkpoints: [8000, 16000],  // ここで 攻め/堅実 を選ぶ
    finalRushMul: 1.3,           // 最終区間は全員 伸び率 ×1.3
    attackMul: 1.5,              // 攻め: レート ×1.5
    attackFailRateBase: 0.30,    // 攻めの失速判定 (能力で変動)
    entrants: 8,                 // 自分 + ライバル3 + 同期4
    // 報酬帯 (ゲーム内の帯名称。実在制度名・報酬額は転載しない)
    bands: [
      { name:'トップ帯', rankMax:1, pt:10, followerRate:0.08 },
      { name:'上位帯',   rankMax:3, pt:7,  followerRate:0.05 },
      { name:'中位帯',   rankMax:6, pt:4,  followerRate:0.02 },
      { name:'挑戦帯',   rankMax:8, pt:2,  followerRate:0.005 }
    ]
  }
};
