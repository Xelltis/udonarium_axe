<script setup lang="ts">
import { withBase } from 'vitepress';

/**
 * Numbered callouts pinned onto the startup screenshot. Coordinates are
 * percentages of the image, so they survive any rescaling; re-check them if
 * `startup.webp` is captured with a different layout.
 */
const spots = [
  { x: 18.9, y: 52, name: 'メニュー', body: '各種パネルを開くメインメニュー。', link: '/manual/screen#メニュー' },
  {
    x: 49.8,
    y: 3.4,
    name: 'ツールバー',
    body: 'ロールに応じてGM / PLのツールが並びます。',
    link: '/manual/pl-tools',
  },
  {
    x: 87.5,
    y: 12.7,
    name: 'ミニプレイヤー',
    body: 'BGMの再生状況。メニューのウィジェットで出し入れします。',
    link: '/manual/jukebox',
  },
  {
    x: 84.7,
    y: 21.1,
    name: 'ゲーム内時間',
    body: '物語の中の日と時刻。部屋の全員で同じ時刻を見ます。',
    link: '/manual/screen#ゲーム内時間',
  },
  {
    x: 27.3,
    y: 25.3,
    name: '接続パネル',
    body: '部屋を作る・探す。部屋の中では招待リンクと参加者。',
    link: '/manual/rooms',
  },
  {
    x: 70,
    y: 11.2,
    name: '「はじめに」のボード',
    body: '視点の動かしかたと使い方。右クリックで片付けます。',
    link: '/manual/tabletop#first-table',
  },
  { x: 80, y: 80, name: 'テーブル', body: 'ドラッグで視点移動、ホイールでズーム。', link: '/manual/tabletop' },
  { x: 36.1, y: 45.3, name: 'コマ', body: '右クリックで詳細・バフ・公開範囲などの操作。', link: '/manual/objects' },
  {
    x: 96.8,
    y: 81.6,
    name: '「置く」ドック',
    body: '卓に置ける物の一覧。つかんで卓へ運びます。',
    link: '/manual/tabletop#place-dock',
  },
  {
    x: 73.9,
    y: 94.4,
    name: '画面の見かた',
    body: 'テーブルを3D・2D・卓上ディスプレイのどれで見るかを切り替えます。',
    link: '/manual/tabletop#seat-view',
  },
  { x: 44, y: 48.3, name: 'チャットウィンドウ', body: '発言・ダイス・各種設定への入口。', link: '/manual/chat' },
];

const src = withBase('/images/screenshots/startup.webp');
</script>

<template>
  <div class="tour">
    <div class="tour__stage">
      <img
        :src="src"
        alt="Axeを開いた直後の画面。左にメニューの一覧、上にツールバー、その下に接続パネルとチャットウィンドウ、右上にミニプレイヤーとゲーム内時間、右端に「置く」ドック、奥にテーブルと「はじめに」のボードが表示されている"
      />
      <span
        v-for="(spot, index) in spots"
        :key="spot.name"
        class="tour__pin"
        :style="{ left: `${spot.x}%`, top: `${spot.y}%` }"
        aria-hidden="true"
        >{{ index + 1 }}</span
      >
    </div>
    <ol class="tour__legend">
      <li v-for="spot in spots" :key="spot.name">
        <a :href="withBase(spot.link)">{{ spot.name }}</a>
        <span>{{ spot.body }}</span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.tour {
  margin: 24px 0;
}

.tour__stage {
  position: relative;
  line-height: 0;
}

.tour__stage img {
  width: 100%;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  box-shadow:
    0 1px 2px rgb(0 0 0 / 0.06),
    0 8px 24px rgb(0 0 0 / 0.08);
}

.tour__pin {
  position: absolute;
  display: flex;
  width: 26px;
  height: 26px;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--vp-c-brand-1);
  box-shadow:
    0 0 0 3px var(--vp-c-bg),
    0 2px 8px rgb(0 0 0 / 0.35);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  transform: translate(-50%, -50%);
}

.tour__legend {
  display: grid;
  padding: 0;
  margin: 18px 0 0;
  gap: 8px 24px;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  list-style: none;
  counter-reset: tour;
}

.tour__legend li {
  padding-left: 34px;
  margin: 0;
  counter-increment: tour;
  font-size: 14px;
  line-height: 1.7;
  position: relative;
}

.tour__legend li::before {
  content: counter(tour);
  position: absolute;
  top: 3px;
  left: 0;
  display: flex;
  width: 22px;
  height: 22px;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: 12px;
  font-weight: 700;
}

.tour__legend a {
  font-weight: 600;
}

.tour__legend span {
  display: block;
  color: var(--vp-c-text-2);
}

@media (max-width: 640px) {
  .tour__pin {
    width: 20px;
    height: 20px;
    font-size: 11px;
  }
}
</style>
