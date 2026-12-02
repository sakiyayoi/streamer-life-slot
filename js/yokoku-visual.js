// ============================================================
// パチスロ予告・演出 視覚/聴覚パラメータ (外出し最大化版)
// ------------------------------------------------------------
// 正本: ~/workspace/research_notes/pachislot-full-spec-20261202/report.md 最終章 P1〜P7
//       (基礎値は js/spec-config.js = window.SPEC が正。本ファイルは予告固有の
//        見た目パラメータと、仕様に無い項目の本作設計値を置く)
// 完全仕様が更新されたら SPEC と本ファイルを差し替える。main.js は参照のみ。
// 単位: px は描画解像度 (780×1688) 基準。ratio は画面幅 780 に対する比。
// ============================================================
window.YOKOKU_VISUAL = {
  // ---- フォント属性 ----
  font: {
    family: "'Hiragino Kaku Gothic ProN','Noto Sans JP',sans-serif",
    familyMincho: "'Hiragino Mincho ProN','Yu Mincho',serif", // 次回予告風題字・称号のみ
    weightHuge: 900, weightBand: 900, weightBody: 700,
    huge1CharRatio: [0.38, 0.45], huge3CharRatio: [0.19, 0.24],
    bandRatio: [0.09, 0.11], cutinLineRatio: [0.07, 0.09],
    strokeRatioHuge: 0.10, strokeRatioNormal: 0.06,
    strokeColor: 0x0d0d12, strokeColorGold: 0x4a2e00,
    tiltHugeDeg: -6, tiltGoldDeg: -10, tiltBandDeg: -4,
    letterSpacingHugeEm: -0.04,
    shadowHuge: { x: 0, y: 8, blur: 0 } // @2x (仕様: (0,4px)@論理, 巨大文字のみ)
  },
  // ---- 色遷移 ----
  colorTransition: {
    upgradeMs: 0,        // 格上げは瞬時切替 (設計判断として固定)
    downgradeMs: 250,    // 格下げだけフェード
    meterStarFadeMs: 250,
    glowDecayMs: 600,    // 余韻: グロー線形減衰
    returnCrossfadeMs: 250
  },
  // ---- 占有率 (強さの主軸) ----
  occupancy: { icon: 0.18, cutS: 0.55, cutL: 0.85, full: 1.00, fullViaBlackoutMs: 160 },
  // ---- 叩きつけ (巨大文字) ----
  slam: { fromScale: 2.6, slamMs: 130, holdMs: 90, shakePx: 4, shakeMs: 60, ease: 'Quart.easeOut' },
  // ---- 強さ: 明度/彩度/フラッシュ ----
  intensity: {
    flashAlpha: { red: 0.5, gold: 0.7, rainbow: 0.6, white: 0.85 },
    flashOnMs: 40, flashWhiteOffMs: 180,
    edgeFlash: { widthPx: 28, color: 0xff3b52, blinkMs: 120, blinks: 2 },
    brightnessBoostGold: 1.15,   // 金確定瞬間の盤面ブースト (近似: 白オーバーレイ低不透明度)
    saturationBoostRainbow: 1.0  // 虹はグラデそのまま (全面使用は結果カードのみ)
  },
  // ---- 強さ: シェイク (振幅と周波数) ----
  shake: {
    small: { ampPx: 8, ms: 90, freqHz: 30 },
    mid:   { ampPx: 14, ms: 130, freqHz: 26 },
    xl:    { ampPx: 20, ms: 160, freqHz: 22 }
  },
  hitStop: { normalMs: 60, goldMs: 140, rainbowMs: 260 },
  // ---- 強さ: 粒子数 ----
  particles: {
    burst: { green: 10, red: 30, gold: 80, rainbow: 130 },
    star: { gold: 16, rainbow: 26 },
    gradeUpStars: 12,
    revive: { main: 240, sub: 60, stars: 40, rain: 150 },
    confetti: { countMin: 80, countMax: 120, fallMs: 1800 },
    meterSparkle: { perPoint: 0.6, maxAlive: 40 }, // メーター加算時のキラキラ
    speed: { min: 160, max: 1000 }, // @2x px/s
    lifespanMs: 700
  },
  rings: { red: [220], gold: [440], rainbow: [600, 400], expandMs: 380 }, // @2x 半径
  // ---- 発光 (層数と半径) ----
  glow: {
    red: [16], gold: [16, 36], pattern: [16, 36], rainbow: [48], // @2x
    goldPeriodMs: 900, maxLayers: 3,
    neonPink: { layers: [10, 22, 38], alphas: [0.35, 0.20, 0.10] } // 見出し/帯/選択中 (DESIGN_TOKENS §3)
  },
  // ---- ネオンピンク柄 ----
  pattern: {
    baseColor: 0x0d0d12, inkColor: 0xff2e9a,
    areaRatio: [0.22, 0.30], blobDiaRatio: [0.12, 0.20], outlinePx: 4,
    tileSize: 360 // 生成テクスチャの一辺 (@2x)
  },
  // ---- ステップアップ ----
  su: {
    stepIntervalMs: 300,
    iconSizePx: 64,             // SUアイコン (星) の一辺
    bandHeightPx: 120,
    channels: ['count', 'color', 'size', 'texture', 'grade'] // 1段1チャンネル
  },
  // ---- 群 ----
  crowd: {
    itemWidthRatio: [0.08, 0.11], count: [60, 90], goldCountMul: 1.4,
    coverage: [0.55, 0.70], traverseMs: 1600, itemFontPx: 30
  },
  // ---- カットイン ----
  cutin: {
    timeMs: 1050,
    bandHeightRatio: 0.16,      // 画面高に対する帯の高さ
    slideMs: 160,
    texts: ['バズの気配', '視線が集まる', '今月、爪痕を残せ', 'ざわつくコメント欄', '運命の1ヶ月']
  },
  // ---- チャンスボタン ----
  chanceButton: {
    sizePx: 300, fontPx: 64, windowMs: 1100,
    pulseMs: 300, glowLayers: [16, 36]
  },
  // ---- 音 (重ね数・音量は SPEC.SE と併せて参照) ----
  sound: {
    yokokuPingMaxLayers: 4, yokokuPingGapMs: 80,
    boomLayers: 6, boomSpreadMs: 200,
    tickRateJitter: [0.94, 1.08]
  },
  // ---- 余韻 ----
  afterglow: { legendaryHoldExtraMs: 400, toastMs: 1800 }
};
