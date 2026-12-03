// ============================================================
// 演出パラメータ定数表 (パチスロ演出 完全仕様 P1〜P7 の写し)
// ------------------------------------------------------------
// 正本: ~/workspace/research_notes/pachislot-full-spec-20261202/report.md 最終章
// 定数名は仕様どおり。px値は本作の描画解像度 (780×1688 = 論理390×844の2倍) に
// 換算済みのものがある (SHAKE / RING / GLOW 等、換算したものは // @2x と付記)。
// 確率・信頼度 (P6) は js/yokoku-config.js が正 (数値編 §9 と同一値)。
// 設計判断の固定事項 (仕様より):
// - 無音を信号に使うのはフリーズ静止部と復活暗転部の2箇所だけ
// - 虹の全面使用は結果カード最高評価のみ
// - 色の格上げは瞬時切替、格下げだけフェード
// - 連打入力と部分消灯は不採用
// ============================================================
window.SPEC = {
  // ---- P1. 色・質感 ----
  COLOR_TIER: [0x5a6687, 0xe6ecfb, 0x39aaff, 0x2fdc80, 0xff3b52, 0xffc93c], // gray white blue green red gold (虹は別)
  COLOR_CELL_RED: 0xff5468,
  COLOR_MAIN: 0xff2e9a,       // ネオンピンク
  COLOR_MAIN_CSS: '#ff2e9a',
  COLOR_BG: 0x0d0d12,
  COLOR_PAPER: 0xf5f2ea,
  COLOR_PAPER_CSS: '#f5f2ea',
  COLOR_BG_CSS: '#0d0d12',
  COLOR_GOLD: 0xffc93c,
  COLOR_GOLD_CSS: '#ffc93c',
  COLOR_GOLD_EDGE: 0x4a2e00,
  GRAD_GOLD: [0xfff7c9, 0xffe066, 0xffa20d, 0xffe98a, 0xfff7c9],
  GRAD_RAINBOW: [0xff3d6e, 0xff9a3d, 0xffe14a, 0x3dff9a, 0x3dc8ff, 0x9a6bff],
  PARTICLE_RAINBOW: [0xff3d6e, 0xff9a3d, 0xffe14a, 0x3dff9a, 0x3dc8ff, 0x9a6bff, 0xffffff],
  PARTICLE_GOLDS: [0xfff7c9, 0xffe066, 0xffc93c, 0xffa20d, 0xffffff],
  PATTERN_BLOB_AREA: [0.22, 0.30],
  PATTERN_BLOB_SIZE: [0.12, 0.20],
  PATTERN_EDGE_PX: 4, // @2x (仕様: 白2px @論理)
  AREA_SIGNAL_MAX: 0.20,

  // ---- P2. フォント・文字 (画面幅 780 に対する比) ----
  FONT_HUGE_1CHAR: [0.38, 0.45],
  FONT_HUGE_3CHAR: [0.19, 0.24],
  FONT_BAND: [0.09, 0.11],
  FONT_CUTIN_LINE: [0.07, 0.09],
  FONT_TOTAL: 0.13,
  FONT_ABILITY: 0.065,
  FONT_EN_LABEL_RATIO: [0.32, 0.38],
  STROKE_RATIO_HUGE: 0.10,
  STROKE_RATIO_NORMAL: 0.06,
  TEXT_TILT: { huge: -6, gold: -10, band: -4 },
  MINCHO_USAGE: '次回予告風題字と称号のみ',

  // ---- P3. 時間 (ms) ----
  T: {
    SPIN_TICK_INTERVAL: 58, SPIN_TICK_INTERVAL_REACH: 110,
    REEL_SPIN_CYCLE: 240, REEL_SPIN_CYCLE_REACH: 600,
    REEL_LAND_MS: 340,
    STOP_GAP_LOW: 135, STOP_AFTER_RED: 230,
    REACH_GOLD: 950, REACH_RAINBOW: 1250,
    STOP_AFTER_GOLD: 700, STOP_AFTER_RAINBOW: 1500,
    YOKOKU_WAIT_LOW: 260, YOKOKU_WAIT_HIGH: 520,
    CUTIN_TIME: 1050, COUNTUP_TIME: 520,
    WORD_HIT: { slamMs: 130, holdMs: 90, shakeMs: 60, fromScale: 2.6 },
    WORD_DECLARE_MS: 1500,
    FLASH_ON_MS: 40, FLASH_WHITE_MS: 180, FLASH_WHITE_ALPHA: 0.85,
    HITSTOP: { normal: 60, gold: 140, rainbow: 260 },
    BLACKOUT_FADE_MS: 160,
    FREEZE_SEQ: { spinMs: 650, stillMs: 1700, boomDelayMs: 260, afterglowMs: 2400 },
    REVIVE_SEQ: { flickerMs: 520, cutMs: 560, darkMs: 1350, displayMs: 2300 },
    RUSH_WORD: { inMs: 1700, keepMs: 1000, endMs: 500 },
    BLOOM_TIME_MS: 1600,
    AFTER_YEAR_GAP_MS: 420,
    CARD_PARTY_DELAY_MS: 780,
    PIP_START_MS: 2300, PIP_GAP_MS: 260,
    TOAST_TIME_MS: 1800,
    IDLE_STOP_MS: 8000,
    GLOW_DECAY_MS: 600, RETURN_CROSSFADE_MS: 250,
    VENUE_BUDGET_MS: 8000
  },

  // ---- P4. 強さ ----
  SHAKE: { small: { amp: 8, ms: 90 }, mid: { amp: 14, ms: 130 }, xl: { amp: 20, ms: 160 } }, // @2x
  PARTICLES_BURST: { green: 10, red: 30, gold: 80, rainbow: 130 },
  PARTICLES_STAR: { gold: 16, rainbow: 26 },
  RING: { red: [220], gold: [440], rainbow: [600, 400] }, // @2x 半径
  RAIN: { gold: 90, rainbow: 90, partyGold: 90, partyRainbow: 150 },
  REVIVE_PARTICLES: { main: 240, sub: 60, stars: 40, rain: 150, ringDelays: [0, 110, 230] },
  GRADEUP_STARS: 12,
  CONFETTI: { count: [80, 120], fallMs: 1800 },
  GLOW: { red: [16], gold: [16, 36], pattern: [16, 36], rainbow: [48] }, // @2x px
  GLOW_GOLD_PERIOD_MS: 900,
  FLASH_ALPHA: { red: 0.5, gold: 0.7, rainbow: 0.6, white: 0.85 },
  OCCUPANCY: { icon: 0.18, cutS: 0.55, cutL: 0.85, full: 1.00 },
  SWARM: { count: [60, 90], goldMul: 1.4, coverage: [0.55, 0.70], traverseMs: 1600 },

  // ---- P5. 音 (WebAudioシンセで近似。dBはゲイン換算の目安) ----
  SE: {
    PRESS_DB: -17, TICK_DB: -31, TICK_RATE: [0.94, 1.08],
    YOKOKU_DB: -24, // +level dB, ping x(level-1) 最大4, 間隔80ms, rate=0.8+level*0.12+i*0.12
    STOP_DB: [-25, -22, -19, -17], STOP_RATE_PER: 0.012,
    GOLD_DB: -12, RAINBOW_DB: -8,
    COUNT_DB: -31, COUNT_RATE_PER: 0.6,
    GRADEUP_DB: -18, ROLE_UP_DB: -15, ROLE_DOWN_DB: -21,
    CUT_DB: -9, BOOM_DB: [-7, -15],
    MASTER: 0.9,
    // 決め手の前の音の空白 (BGMダッキング): 最格の確定 (クラスアップ/カットイン/
    // 結果カード最高評価) の直前に BGM を半拍落とす。SILENCE_SLOTS の「無音の信号」
    // とは別レイヤー (あちらは完全な無音、こちらは一瞬の音量低下) で混同しない。
    DUCK_MS: 260,
    // 緊張の減法: 裏切り・敗北時に BGM をローパスで半拍くぐもらせる (圧だけ下げる)
    LOWPASS_MS: 300, LOWPASS_FREQ: 520
  },
  SILENCE_SLOTS: ['freeze-still', 'revive-dark'], // 無音を信号にするのはこの2箇所だけ

  // ---- P7. 振動 (対応環境のみ) ----
  VIB: {
    RED: [30], GOLD: [50, 40, 50], RAINBOW: [80, 50, 120],
    SU_UP: [20], BUTTON: [40, 40, 40, 40, 160],
    REVIVE_BOOM: [200], CLASSUP: [60, 40, 60, 40, 140], FREEZE: null
  },

  // ---- P8. 動き (正本: motion-transition-system-spec 第1章/P8) ----
  // イージングは cubic-bezier で固定。Bounce / Elastic は全域禁止。
  MOTION: {
    EASE_LAND:    { bezier: [0.2, 1.5, 0.35, 1],  phaser: 'Back.easeOut',  ms: 340 }, // 実測 (リール着地)
    EASE_HIT:     { bezier: [0.16, 1, 0.3, 1],    phaser: 'Quart.easeOut' },          // 叩きつけ 130ms
    EASE_OUT_STD: { bezier: [0.25, 1, 0.5, 1],    phaser: 'Quart.easeOut' },          // 収束・標準
    EASE_NUM:     { bezier: [0.33, 1, 0.68, 1],   phaser: 'Cubic.easeOut', ms: 520 }, // 実測 (カウントアップ)
    EASE_BACK:    { bezier: [0.34, 1.56, 0.64, 1], phaser: 'Back.easeOut' },         // 弾み
    EASE_IN_PULL: { bezier: [0.55, 0, 1, 0.45],   phaser: 'Quart.easeIn' },           // 加速 (吸い込み)
    EASE_INOUT:   { bezier: [0.65, 0, 0.35, 1],   phaser: 'Cubic.easeInOut' },        // 往復・対称
    EASE_LINEAR:  { bezier: [0, 0, 1, 1],         phaser: 'Linear' },                 // 等速
    EASE_BAN: ['Bounce', 'Elastic'],
    ANTICIPATION_WORD: { scale: 1.06, ms: 60 },
    ANTICIPATION_CUTIN: { pullPx: 8, holdMs: 50 },
    SQUASH_REEL: { scaleY: [0.94, 1.03, 1.0] },
    SQUASH_POP: { scaleY: 1.22, scaleX: 1.10, scale: 1.18 },
    OVERSHOOT_HIT: { from: 2.6, over: 0.96, settleMs: 60 },
    OVERSHOOT_METER: 1.03,
    FOLLOW_GLOW_MS: 600,
    FOLLOW_BAND: { ampPx: 3, periodMs: 90, decays: 3 },
    PRINCIPLE_MAX: 2, PRINCIPLE_TIER_MUL: { gold: 1.3, rainbow: 1.6 },
    STAGGER_ABILITY_MS: 60,
    STAGGER_CARD_MS: 90,
    LOOP_BTN_BREATH: { periodMs: 2400, scale: [1.0, 1.03] },
    LOOP_RAINBOW_FLOW_MS: 3000,
    LOOP_RAYS_MS: 12000,
    LOOP_MAX: 3
  },

  // ---- P9. 遷移 (正本: 同 第2章/P9) ----
  TRANS: {
    CUT_MS: 0,                       // 画面遷移には使わない
    FADE_MS: 250,                    // クロスフェード (EASE_INOUT)
    BLACK_MS: [160, 160],            // 黒経由
    BAND_MS: [240, 180],             // 斜め帯 横切り+退場 = 420ms
    BAND2_HOLD_MS: 300,              // T7: 帯2本 + 黒保持
    ZOOM: { to: 1.3, ms: 300 },
    SLIDE_MS: 280,
    WHITEOUT_BAN: true,              // ホワイトアウトは遷移に使わない
    INPUT_LOCK_MAX_MS: 420,
    // T1 帯 / T2 スライド / T3 帯+月表示 / T4 なし(画面内) / T5 黒経由
    // T6 T5+紙吹雪+ズーム / T7 帯2本+黒保持300 / T8・T9 フェード
    TABLE: { T1: 'band', T2: 'slide', T3: 'band+word', T4: 'none', T5: 'black', T6: 'black+zoom', T7: 'band2', T8: 'fade', T9: 'fade' }
  },

  // ---- P10. システム (正本: 同 第3章/P10) ----
  // 確率・較正値は rank-config.js (STAR_CONFIG) と RE が正。本節は構造のみ。
  SYSTEM: {
    STATES: ['S0 title', 'S1 type', 'S2 alloc', 'S3 months', 'S4 result', 'S5 inherit'],
    MONTH_STATES: ['M1 venue', 'M2 yokoku', 'M3 spin', 'M4 apply', 'M5 settle'],
    INTERRUPTS: ['milestone', 'freeze', 'revive', 'rush'],
    LOOP_LIFE_MONTHS: 12,
    RESET_MONTHLY: 'meter',
    RESET_LIFE: 'abilities/stars/class (結果カードに記録として残す)',
    RELEASE_SET: ['flash', 'confirm-sound', 'countup'],
    HIDDEN_UNTIL_END: 'talent-setting'
  }
};
