<script setup lang="ts">
import { withBase } from 'vitepress';

import list from '../../../public/scenarios/index.json';

/**
 * The scenarios the app lists under "シナリオを探す", from the same file, each opened on the public
 * deployment by its link.
 */
interface Entry {
  title: string;
  author?: string;
  summary?: string;
  players?: { min: number; max: number };
  minutes?: { min: number; max: number };
  system?: string;
  warnings?: string;
  url: string;
  size: number;
  cover?: string;
}

const PUBLIC_APP = 'https://axe.xelltis.com/';
const LIST_AT = 'https://xelltis.github.io/udonarium_axe/scenarios/';
const entries = list.scenarios as Entry[];

const span = ({ min, max }: { min: number; max: number }): string => (min === max ? `${min}` : `${min}〜${max}`);
const facts = (entry: Entry): string =>
  [entry.players && `${span(entry.players)}人`, entry.minutes && `${span(entry.minutes)}分`, entry.system]
    .filter(Boolean)
    .join('・');
const linkOf = (entry: Entry): string =>
  `${PUBLIC_APP}#play?${new URLSearchParams({ u: new URL(entry.url, LIST_AT).href, s: `${entry.size}` })}`;
</script>

<template>
  <p v-if="entries.length < 1">シナリオはまだありません。</p>
  <div v-else class="scenario-list">
    <article v-for="entry in entries" :key="entry.url">
      <img v-if="entry.cover" :src="withBase(`/scenarios/${entry.cover}`)" alt="" loading="lazy" />
      <div>
        <h3>{{ entry.title }}</h3>
        <p>
          <small>{{ facts(entry) }}</small>
        </p>
        <p>{{ entry.summary }}</p>
        <p v-if="entry.warnings">
          <small>注意：{{ entry.warnings }}</small>
        </p>
        <p>
          <small>{{ entry.author }}</small>
          <a :href="linkOf(entry)" target="_blank" rel="noreferrer">Axeで開く</a>
        </p>
      </div>
    </article>
  </div>
</template>

<style scoped>
.scenario-list {
  display: grid;
  gap: 16px;
  margin-top: 16px;
}
article {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  padding: 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
}
img {
  width: 240px;
  aspect-ratio: 3 / 2;
  object-fit: cover;
  border-radius: 8px;
}
article > div {
  flex: 1 1 260px;
  min-width: 0;
}
h3 {
  margin: 0;
}
p {
  margin: 6px 0;
}
a {
  float: right;
  font-weight: 600;
}
</style>
