// ============================================================
// パチスロ予告 数値config (出現率・信頼度)
// ------------------------------------------------------------
// 正本: ~/workspace/research_notes/pachislot-yokoku-analysis-20261202/report.md §9
// 調査値の差し替えはこのファイルだけを編集する (main.js は参照のみ)。
// 信頼度 = その予告が出た時に「金以上 (最良リールが金/虹)」になる確率。
// 基礎確率: 金以上 約18%/スピン (元ゲーCALIB実測 金1.69+虹0.45回/12スピン)。
// SUは 出現率×信頼度 の加重平均が基礎確率18%に戻るよう設計されている:
//   0.52*9 + 0.22*12 + 0.13*25 + 0.08*45 + 0.035*70 + 0.015*92 = 18.0
// ============================================================
window.YOKOKU_CONFIG = {
  // 基礎確率 (検証用。エンジン実測と照合する)
  baseGoldPlusRate: 0.18,

  // ---- 9-1 ステップアップ SU ----
  // stage: 0=なし 1..5。appearance は最終到達段階の分布、reliability は金以上信頼度
  su: {
    appearance:  [0.52, 0.22, 0.13, 0.08, 0.035, 0.015],
    reliability: [0.09, 0.12, 0.25, 0.45, 0.70, 0.92],
    // 次段への継続率 (到達率の比と一致: 26/48, 13/26, 5/13, 1.5/5)
    continuation: [0.54, 0.50, 0.38, 0.30],
    // 色予告レベルとの対応 (レポート §9-1: SUは色予告から逆算して表示する)
    // yokokuLevel: 0=なし 2=青 3=緑 4=赤 5=金 6=虹
    // 金予告→SU3以上確定、虹予告→SU4以上 + 30%でSU5
    minStageByYokoku: { 0:0, 2:0, 3:1, 4:2, 5:3, 6:4 },
    su5RateWhenRainbowYokoku: 0.30
  },

  // ---- 9-2 保留変化 (星アイコンの色変化) ----
  // 信頼度 = その月に星+1以上になる確率。出現率は月あたり
  holdChange: {
    colors: [
      { id:'green',   color:0x2fdc80, appearance:0.100, reliability:0.15 },
      { id:'red',     color:0xff3b52, appearance:0.050, reliability:0.45 },
      { id:'gold',    color:0xffc93c, appearance:0.015, reliability:0.80 },
      { id:'rainbow', color:-1,       appearance:0.002, reliability:1.00 }
    ]
  },

  // ---- 9-3 群予告 ----
  // 注記 (監査で確定): reliability 0.85 は現行ゲート (yokokuLevel>=5) では構造上不可能。
  // 金以上 ⟺ 最良ティア>=5 であり、予告レベル>=5 は最良ティア>=5 の時にしか出ないため、
  // ゲート通過時点で信頼度は定義上 100% になる。85% にするにはゲート自体 (予告レベルと
  // 最良ティアの対応) を変える必要があり、予告系全体の設計に波及するため現行は注記に留める。
  crowd: {
    appearancePerSpin: 0.005,     // スピンあたり
    reliability: 0.85,            // 設計値 (現行ゲートでは実効100%になる。上記注記参照)
    requiresYokokuLevel: 5        // 金予告以上が確定しているスピンでのみ抽選
  },

  // ---- 9-4 カットイン / 次回予告風カットイン ----
  cutin: {
    nextEpisode: {
      appearancePerSpin: 0.012,
      reliability: 0.85,
      redTelopShare: 0.15,        // うち赤テロップ版の割合
      redTelopReliability: 0.98
    }
  },

  // ---- 9-5 チャンスボタン ----
  // 押下は結果を変えない。pressBoostRate は演出専用パラメータ (当否に関与しない)
  chanceButton: {
    normal: { minYokokuLevel:4, appearanceRate:0.30 }, // 赤予告以上の月に30%
    chance: { minYokokuLevel:5, appearanceRate:0.20 }, // 金予告以上の月に20%
    bigChance: { minYokokuLevel:6, appearanceRate:0.10 }, // 虹予告の月に10%
    reliability: { normal:0.45, chance:0.79, bigChance:0.99 },
    pressBoostRate: 0.40,  // 押下成功時に演出が1段盛れる確率
    pressWindowMs: 1100
  },

  // ---- 9-6 激アツ柄 (ネオンピンク柄) ----
  gekiatsuPattern: {
    appearancePerSpin: 0.003,
    reliability: 0.95
  },

  // ---- 既存値 (実機データと同オーダー/一致を確認済み。変更しない) ----
  freezeRatePerLife: 0.00008,  // 0.008%/プレイ (main.js 側の月次抽選と一致させる)
  reviveRateWhenRainbowMonth: 0.33,

  // ============================================================
  // 実装用に導出したサンプリング値 (調査値そのものではない)
  // ------------------------------------------------------------
  // エンジン実測の基礎確率 (最良リール金以上/スピン, tools/simulate-yokoku.mjs):
  //   v1方式(割振なし) 21.2% / v2実況型 29.6% / v2歌型 約26%
  // 調査表の基礎前提18%は「金以上リールの期待個数/スピン」由来で、
  // 本エンジンの「いずれかのリールが金以上」の確率とは定義が異なる。
  // そのため信頼度は段差の構造を保ったまま失敗側を線形に圧縮して再規格化する:
  //   r'_s = 1 - (1 - r_s) * c,  c = (1 - p) / (1 - Σ a_s r_s) = (1-p)/0.82
  // これにより 出現率×信頼度' の加重平均がエンジン基礎確率 p に一致する。
  // SU段階の抽選は goldPlus 条件付き分布 P(s|gold), P(s|not) で行う。
  // 実測値 (2026-12-03, simulate-v4 実物移植 20,000周): 実況 15.05% / 歌 13.03%。
  // 旧値 (0.296/0.26) は v2 エンジン時代の実測で、現行エンジン (得意/不得意の mm 実効化、
  // RUSH継続の復活、日次化) では基礎確率自体が下がっている。SU条件付き表はこの値から
  // 実行時に再導出される (suSamplingTables)。加重平均の保存則は導出式が保証する。
  engineGoldPlusRate: { talk: 0.150, song: 0.130 },
  suSampling: {
    // yokoku レベルとの軟らかい整合 (レポート §9-1 の逆算ルールの緩和版)
    bumpProbWhenGoldYokoku: 0.3,    // 金予告で SU3 未満なら 30% で SU3 に寄せる (0.5だとSU3出現が目標8%→15%に膨らむため調整)
    bumpProbWhenRainbowYokoku: 0.4  // 虹予告で SU4 未満なら 40% で SU4 に寄せる
  },
  // 群予告: 金予告以上 (yokoku>=5) のスピンで抽選する確率
  //   = appearancePerSpin / P(yokoku>=5) = 0.005 / 0.242 (v2実況型実測)
  crowdRateWhenGoldYokoku: 0.0207,
  // 次回予告風カットイン: goldPlus 条件付き出現率 (出現1.2%・信頼度85%から導出)
  cutinSampling: { whenGoldPlus: 0.0364, whenNot: 0.0025, redTelopWhenGoldPlus: 0.176, redTelopWhenNot: 0.01 },
  // 激アツ柄: goldPlus 条件付き出現率 (出現0.3%・信頼度95%から導出)
  gekiatsuSampling: { whenGoldPlus: 0.0102, whenNot: 0.00021 },
  // 保留変化の実装パラメータ: 日次に active を抽選 (色つき出現の合計が設計表
  // 16.7%/月 に近づくよう activeRate を調整。旧 0.21 では実測 43%/月 と過剰だった)
  // 色はスピン伸びからの投影ptによる見込み帯で決める。投影にはノイズ (σ5pt) を
  // 混ぜ、見込みと最終結果の相関を弱める (旧実装は相関が強すぎて信頼度が
  // 緑27%/赤81%/金98% と設計表 15/45/80 から大きく上方にずれていた)。
  holdChangeImpl: {
    activeRatePerMonth: 0.08,
    projNoiseSd: 5,
    // outlook (+2/+1/0/-1) ごとの色サンプリング
    byOutlook: {
      '2':  { gold: 0.50, rainbow: 0.08, red: 0.30, green: 0.12 },
      '1':  { red: 0.38, gold: 0.07, green: 0.38, none: 0.17 },
      '0':  { green: 0.60, red: 0.12, none: 0.28 },
      '-1': { green: 0.42, red: 0.03, none: 0.55 }
    },
    // 色決定後に一段下げるノイズ (見込み帯と最終結果の相関を弱め、信頼度を目標帯へ寄せる)
    noiseDowngrade: 0.30,
    rainbowMinMarginPt: 5  // 虹は b3 をこの pt 以上 超えた時だけ候補
  }
};
