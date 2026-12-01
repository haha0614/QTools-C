<!--
  AlbumPage.vue —— 媒体库 v2 · 相册详情（只读原型）
  结构：返回图片站 + 相册头（人物 / 张数 / 体积 / 分级）+ 缩略图网格。
  交互：点图进入图片查看页（与视频详情同骨架，/v2/photos/:id/:idx）；本版不接灯箱、批量、编辑。
-->
<template>
  <div class="media-scope album-page">
    <div class="ap-wrap">
      <div class="ap-top">
        <RouterLink class="ap-back" :to="backTo">
          <el-icon :size="14"><ArrowLeft /></el-icon>
          <span>图片站</span>
        </RouterLink>
        <span class="ap-spacer" />
        <a v-if="album" class="ap-legacy" :href="legacyHref" target="_blank" rel="noopener">在旧版打开</a>
      </div>

      <div v-if="loading" class="ap-state">正在读取相册…</div>
      <div v-else-if="!album" class="ap-state">
        <p>找不到这个相册。</p>
        <RouterLink class="ap-state-link" :to="backTo">返回图片站</RouterLink>
      </div>

      <template v-else>
        <header class="ap-head">
          <div class="ap-cover">
            <img v-if="coverUrl" :src="coverUrl" :alt="album.title" />
          </div>
          <div class="ap-info">
            <h1 class="ap-title">{{ album.title }}</h1>
            <p class="ap-meta">
              <span>{{ album.person || '未归类' }}</span>
              <span class="ap-dot">·</span>
              <span>{{ album.count }} 张</span>
              <span class="ap-dot">·</span>
              <span>{{ sizeText(album.bytes) }}</span>
              <span v-if="ratingLabel" class="ap-dot">·</span>
              <span v-if="ratingLabel">{{ ratingLabel }}</span>
            </p>
            <p v-if="album.dir" class="ap-dir">{{ album.dir }}</p>
            <p v-if="album.persons && album.persons.length > 1" class="ap-persons">
              <span v-for="p in album.persons" :key="p" class="ap-pchip">{{ p }}</span>
            </p>
            <p v-if="album.note" class="ap-note">{{ album.note }}</p>
          </div>
        </header>

        <div class="ap-grid">
          <button
            v-for="(p, idx) in photos"
            :key="p.hash || p.rel || idx"
            class="ap-cell"
            type="button"
            :title="p.rel || ''"
            @click="openPhoto(idx)"
          >
            <img :src="thumbOf(p, idx)" :alt="p.rel || album.title" loading="lazy" />
            <span v-if="idx === 0" class="ap-first">封面</span>
          </button>
        </div>

        <p v-if="!photos.length" class="ap-state">这个相册还没有可显示的图片。</p>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft } from '@element-plus/icons-vue'
import {
  getAlbum,
  photoThumbUrl,
  photoThumbUrlByHash,
  thumbUrlFromRel
} from '@/composables/useMediaApi'

const route = useRoute()
const router = useRouter()
const albumId = computed(() => String((route.params && route.params.id) || ''))
const album = ref(null)
const loading = ref(true)

const RATING_LABELS = { general: '大众级', guidance: '指导级', restricted: '限制级' }
const ratingLabel = computed(() => {
  const r = album.value && album.value.contentRating
  return r ? RATING_LABELS[r] || r : ''
})

const photos = computed(() => (album.value && album.value.photos) || [])

const coverUrl = computed(() => {
  const a = album.value
  if (!a) return ''
  if (a.cover) return thumbUrlFromRel(a.cover)
  const first = photos.value[0]
  return first && first.hash ? photoThumbUrlByHash(first.hash) : ''
})

const backTo = computed(() => '/v2/photos?restore=1')

const legacyHref = computed(() => '/media#/photos/' + encodeURIComponent(albumId.value))

function thumbOf(p, idx) {
  return (p && p.hash && photoThumbUrlByHash(p.hash)) || photoThumbUrl(albumId.value, (p && p.i) || idx)
}

function openPhoto(idx) {
  router.push('/v2/photos/' + albumId.value + '/' + (idx + 1))
}

function sizeText(bytes) {
  const n = Number(bytes) || 0
  if (!n) return '—'
  if (n >= 1024 * 1024 * 1024) return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB'
  if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB'
  return Math.max(1, Math.round(n / 1024)) + ' KB'
}

async function load() {
  loading.value = true
  try {
    album.value = await getAlbum(albumId.value, { silent: true })
  } catch (e) {
    album.value = null
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(albumId, load)
</script>

<style scoped lang="scss">

.album-page {
  height: 100%;
  overflow-y: auto;
  background: var(--bg);
  color: var(--fg);
}
.ap-wrap {
  max-width: var(--m-layout-max);
  margin: 0 auto;
  padding: var(--m-space-3) var(--m-space-5) var(--m-space-7);
}
.ap-top { display: flex; align-items: center; min-height: 30px; }
.ap-back {
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-1);
  color: var(--accent);
  font-size: 12.5px;
  text-decoration: none;
}
.ap-spacer { flex: 1; }
.ap-legacy { font-size: 12px; color: var(--fg-dim); text-decoration: none; }
.ap-legacy:hover { color: var(--fg); }

.ap-head {
  display: flex;
  gap: var(--m-space-4);
  margin: var(--m-space-4) 0 var(--m-space-2);
  padding-bottom: var(--m-space-4);
  border-bottom: 1px solid var(--line);
}
.ap-cover {
  flex: 0 0 132px;
  width: 132px;
  aspect-ratio: 4 / 5;
  border-radius: var(--m-radius-sm);
  overflow: hidden;
  background: var(--bg-2);
}
.ap-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ap-info { min-width: 0; }
.ap-title { margin: 2px 0 var(--m-space-2); font-size: 22px; line-height: 1.3; }
.ap-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--m-space-1); margin: 0; font-size: 12.5px; color: var(--fg-dim); }
.ap-dot { color: var(--line-2); }
.ap-dir { margin: var(--m-space-2) 0 0; font-size: 11.5px; color: var(--fg-dim); word-break: break-all; }
.ap-persons { display: flex; flex-wrap: wrap; gap: var(--m-space-1); margin: var(--m-space-2) 0 0; }
.ap-pchip {
  padding: 1px var(--m-space-2);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-pill);
  font-size: 11.5px;
  color: var(--fg);
}
.ap-note { margin: var(--m-space-2) 0 0; font-size: 12.5px; line-height: 1.7; color: var(--fg); white-space: pre-wrap; }

.ap-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: var(--m-space-2);
  padding-top: var(--m-space-3);
}
.ap-cell {
  position: relative;
  padding: 0;
  border: 0;
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  aspect-ratio: 1 / 1;
  overflow: hidden;
  cursor: zoom-in;
}
.ap-cell img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.15s ease; }
.ap-cell:hover img { transform: scale(1.02); }
.ap-first {
  position: absolute;
  left: 6px;
  top: 6px;
  padding: 1px var(--m-space-1);
  border-radius: var(--m-radius-xs);
  background: rgba(10, 12, 16, 0.7);
  color: #fff;
  font-size: 10.5px;
}
.ap-state { margin: var(--m-space-8) auto; max-width: 420px; text-align: center; font-size: 13px; color: var(--fg-dim); }
.ap-state-link { color: var(--accent); }

@media (max-width: 719px) {
  .ap-head { gap: var(--m-space-3); }
  .ap-cover { flex-basis: 96px; width: 96px; }
  .ap-title { font-size: 17px; }
  .ap-grid { grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); }
}
</style>
