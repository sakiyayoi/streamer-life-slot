// ============================================================
// UI/UX 数値仕様の定数表 (window.UX)
// ------------------------------------------------------------
// 正本: ~/workspace/research_notes/streamer-slot-uiux-spec-20261202/report.md §10
// 単位: px は内部解像度 (780×1688) 基準、論理px は内部÷2。
// ============================================================
window.UX = {
// §1 操作量
TAPS_PER_MONTH: 2, // 会場選択1 + スピン1 (必須分)
TAPS_TO_RESULT_MIN: 27, // 型1 + おまかせ1 + デビュー1 + 月次24
CONFIRM_DIALOGS: 0, // 確認ダイアログは置かない

// §2 目標サイズと間隔 (内部px)
TARGET_MIN_PX: 96, // 48 論理px: Apple 44pt と Material 48dp の両対応
TARGET_GAP_MIN_PX: 16, // 8 論理px
MAIN_ACTION_ZONE_TOP: 0.75, // 主要操作の中心Yは画面高の 75% 以降
CHANCE_BTN_ZONE: [0.60, 0.75], // チャンスボタン出現帯 (画面高比)

// §3 フィードバック遅延 (ms)
FEEDBACK_VISUAL_MAX_MS: 100, // Nielsen 0.1秒の「瞬時」圏
FEEDBACK_SOUND_MAX_MS: 50,
SKIP_UNLOCK_MS: 300, // 演出開始からスキップ解禁まで
SKIP_UNIT_MS: 25, // スキップ圧縮の要素単価 (元ゲー実測)
SKIP_REMAIN_MAX_MS: 500, // 圧縮後の残時間上限
SKIP_LOCKED_SLOTS: ['freeze-still', 'revive-dark'], // スキップ不可区間

// §4 情報量
ELEMENTS_PER_SCREEN_MAX: 24, // 意味要素数
NUMBERS_VISIBLE_MAX: 20, // 常時表示する数値の個数
NUMBER_KINDS_MAX: 12, // 常時表示する数値の種類
DIGITS: { ability: 3, followers: 7, rank: 6}, // 桁数上限 (カンマ区切り必須)
CHARS_PER_SCREEN_MAX: 300, // プレイ画面 (結果カード除く)
CHARS_RESULT_CARD_MAX: 600,

// §5 階層
DEPTH_MAX: 2,
PROGRESS_LABEL: 'Nヶ月目 / 12 ・ あと(12-N)ヶ月で結果',

// §6 読みやすさ (論理px / 比)
FONT_MIN: { body: 14, number: 14, buttonMain: 18, buttonSub: 13, auxAbs: 12},
CONTRAST_MIN: { primary: 7.0, aux: 4.5, signal: 4.5}, // WCAG AAA/AA 相当
LINE_HEIGHT: [1.3, 1.5],
LOG_LINE_CHARS_MAX: 25,
BODY_LINE_CHARS_MAX: 28,

// §7 失敗と回復
DANGER_GAP_MIN_PX: 16, // 危険ボタンの分離距離 (内部px)
AUTOSAVE_AT: 'month-boundary', // 月境界で状態保存、月初から復元

// §8 気持ちよさ
PRESS: { scale: 0.93, downMs: 70, upMs: 200, easeDown: 'Quad.easeOut', easeUp: 'Back.easeOut'},
LONGPRESS: { delayMs: 400, repeatMs: 90},
INPUT_BUFFER: 1, // 演出中の「進む/スピン」タップを最大1つだけ先行受付し、演出終了直後の主要ボタンで消費する (連打で複数日進む事故防止のため1つまで・消費時クリア。スキップ不可区間とイベント表示中は受け付けない)
DISABLED_BLINK_MS: 600, // 不可ボタンの理由表示の点滅周期
MONTH_TIME_MAX_MS: 10000, // 通常月の演出上限
MONTH_TIME_MAX_LEGEND_MS: 20000,// 伝説月 (フリーズ/復活/虹) の上限
PLAY_TIME_MAX_MS: 180000, // 1プレイ合計
VENUE_BUDGET_MS: 8000, // 月次演出の予算 (実装で参照すること)
IDLE_STOP_MS: 8000 // 無入力で装飾アニメーション停止
};
