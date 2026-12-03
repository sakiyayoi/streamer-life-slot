// ============================================================
// 日次構造パラメータ (window.DAY_CONFIG) — v4
// ------------------------------------------------------------
// 構造変更 (本人の決定): 1タップ=1ヶ月×12 → 1タップ=1日×90 (3ヶ月)。
// スターメーターは実在仕様どおり「その日のゲージ」として毎日リセットし、
// 夜にボーダー判定で星が増減する。ボーダーは同期との相対値で日ごとに動く。
// 配置は 日次 (毎日スピン+夜の確定) / 週次 (土曜=試合) / 月次 (方針選択) の3層。
// 較正: tools/simulate-v4.mjs (実物ロジック移植, 2026-12-03 再較正)
//   PT倍率8 / ボーダー talk[24,30,37] song[20,26,32] / 星閾値[10,32,58,95]
//   → S到達率 実況0.23% / 歌0.23% (目標0.2〜0.4%)
//   クラス分布: 実況 D34/C40/B21/A5.4/S0.2 ・ 歌 D28/C42/B23/A6.1/S0.2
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
      genreMul: 1.08,        // 対応能力の伸び ×1.08 (再平衡: S率は裾事象で過敏なため平均pt/日で揃える)
      genreJudgeBonus: 2,    // 対応舞台の判定 +2
      effectText(tk){ return tk==='talk'
        ? 'トーク/リアクションの伸び ×1.08\n対応する舞台の判定スコア +2'
        : '歌唱/表現の伸び ×1.08\n対応する舞台の判定スコア +2'; } },
    { id:'regulars', en:'REGULARS', names:{talk:'常連固め', song:'常連固め'},
      meterMul: 1.03,        // メーター効率 ×1.03 (pt換算。再平衡: 1.15は支配的だった)
      betrayalMul: 0.5,      // 裏切りの被害 ×0.5
      fanLoveMul: 1.5,       // 応援度の伸び +50%
      effectText(){ return 'その日のメーターpt ×1.03\n裏切りの被害 ×0.5（フォロワーを守る）'; } },
    { id:'buzz',    en:'BUZZ GAMBLE', names:{talk:'バズ狙い', song:'バズ狙い'},
      buzzMul: 4,            // 大バズ確率 ×4
      betrayalRateMul: 2,    // 裏切り確率 ×2
      buzzStarPt: 6,         // 星レバー: 大バズ発生日にメーター +6pt
      smallBuzzRate: 0.07,   // 日次レバー: 切り抜きバズ (小) の発生率
      smallBuzzPt: 20,       // 切り抜きバズ発生日のメーター +20pt (分散を広げて星の上限側を伸ばす)
      effectText(){ return '大バズの確率 ×4（フォロワー大跳ね）\n切り抜きバズが日々7%で +20pt ／ 裏切りの発生確率 ×2'; } },
    { id:'steady',  en:'STEADY', names:{talk:'地盤固め', song:'地盤固め'},
      growthMul: 0.99,       // 伸び ×0.99 (ほぼ通常)
      starGuardRate: 0.55,   // 星マイナスを55%で回避 (再平衡: 65%+伸び通常では守りが勝ちすぎた)
      surgeSdMul: 1.0,       // ボーダー変動は通常 (再平衡: 圧縮すると分散が潰れ S率が沈むため撤廃)
      effectText(){ return '能力の伸び ×0.99（ほぼ通常）\n星マイナスを55%で回避（守り中心）'; } }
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
    boostMul: 1.6, boostMs: 2000, // 盛り上げ: 自分の集まり ×1.6 が2秒
    // 較正 (simulate-v4 実測): ×2.3×3秒では使用時勝率が98%になり「押せば勝ち」だった。
    // ×1.6×2秒で ブーストなし勝率40%級 / 使用時60%級 (好プレイのご褒美として機能する帯)
    rewardPt: { win: 8, draw: 4, lose: 2 },
    followerRate: { win: [0.06, 20], draw: [0.02, 8], lose: [0.005, 0] },
    // 劣勢時の隠れた救済 (ラバーバンド。公表しない: UI・ログには出さない)
    // 累積ptの差の比率 deficitR=(foe-you)/(you+foe) が minDeficit を超えた分だけ、
    // 自分の伸びに slope を掛けて底上げする (上限 maxMul)。時間係数は
    // timeBase→1.0 と経過割合で線形に強まる (残り時間が少ないほど効く)。
    rubberBand: { minDeficit: 0.03, slope: 0.75, maxMul: 1.18, timeBase: 0.55 },
    // 連続ギフト取得の音程階段 (audio.js の Snd.gift が step を受ける)
    giftChain: { maxStep: 8, resetMs: 3000 }
  },
  // ---- 試合2: ランキング戦 (プチラン/ギフラン写像・多人数レース) ----
  ranking: {
    durationMs: 24000,
    tickMs: 120,
    checkpoints: [8000, 16000],  // ここで 攻め/堅実 を選ぶ
    finalRushMul: 1.3,           // 最終区間は全員 伸び率 ×1.3
    attackMul: 1.5,              // 攻め: レート ×1.5
    attackFailRateBase: 0.30,    // 攻めの失速判定 (能力で変動)
    // 劣勢時の隠れた救済 (ラバーバンド。公表しない)
    // 上位帯ボーダー (3位) のptとの差の比率 deficitR=(border-my)/border に
    // slope を掛けて自分の伸びを底上げする (上限 maxMul)。時間係数はギフトバトルと同形。
    rubberBand: { slope: 0.45, maxMul: 1.18, timeBase: 0.55 },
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
