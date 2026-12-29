<script setup lang="ts">
import { withBase } from 'vitepress';

import stable from '../../../stable.json';

/**
 * Names the release a host is told to put up and the room server that goes with it, as `stable.json` holds them; the
 * release workflow reads the same file to keep GitHub's "latest" on it. Until one is chosen it says to take the newest.
 */
const { version, server, chosen } = stable as {
  version: string | null;
  server: string | null;
  chosen: string | null;
};
</script>

<template>
  <div class="custom-block tip">
    <template v-if="version">
      <p class="custom-block-title">安定版は v{{ version }} です</p>
      <p>
        {{ chosen }}に選びました。サーバー版で配るときは、部屋のサーバーのv{{ server }}と組にします。変わったことは<a
          :href="withBase(`/release-notes/v${version}`)"
          >リリースノート</a
        >にあります。
      </p>
    </template>
    <template v-else>
      <p class="custom-block-title">安定版は準備中です</p>
      <p>最初の安定版は2027年1月に選びます。それまでは、いちばん新しい版を使ってください。</p>
    </template>
  </div>
</template>
