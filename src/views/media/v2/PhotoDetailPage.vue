<!--
  PhotoDetailPage.vue —— 媒体库 v2 · 图片查看（与视频详情同一套骨架）
  结构：顶部返回/面包屑 + 标题元信息 + 左侧大图（黑底、按比例居中、可翻页）+ 右侧 1/3 信息面板（tabs）；
  交互：←/→ 切换、Esc 回相册、点「打开原图」新窗看 2000px、复制链接；视觉仍用 mediaTheme 变量。
  数据仍走 GET /api/media/album/{id}，不引入新接口。
-->
<template>
  <div class="media-scope photo-page">
    <div class="pd-wrap">
      <!-- 顶部 -->
      <div class="pd-top">
        <button v-if="fromFlat" class="back-link" type="button" @click="backToList">
          <el-icon :size="13"><ArrowLeft /></el-icon>
          图片站
        </button>
        <RouterLink v-else class="back-link" :to="albumTo">
          <el-icon :size="13"><ArrowLeft /></el-icon>
          相册
        </RouterLink>
        <span class="crumb-sep">/</span>
        <span class="crumb">{{ album ? album.title : '—' }}</span>
        <span class="top-spacer" />
        <button class="top-btn" type="button" title="复制本页链接" @click="copyLink">复制链接</button>
    </div>

      <div v-if="loading" class="pd-state">正在读取图片信息…</div>

      <div v-else-if="!album || !photos.length" class="pd-state">
        <p>找不到这个相册或里面没有图片。</p>
        <RouterLink class="back-btn" to="/v2/photos">回到图片站</RouterLink>
      </div>

      <template v-else>
        <!-- 标题区 -->
        <header class="pd-head">
          <h1 class="pd-title" :title="album.title">{{ album.title }}</h1>
          <div class="pd-meta">
            <span>第 {{ index + 1 }} / {{ photos.length }} 张</span>
            <span>{{ album.person || '未归类' }}</span>
            <span v-if="album.dir">{{ album.dir }}</span>
            <span>{{ ratingLabel }}</span>
            <span v-if="photo && photo.big">{{ photo.big }}</span>
          </div>
        </header>

        <!-- 主体：大图 + 右侧信息面板 -->
        <div class="pd-main">
          <div class="viewer-col">
            <section class="section-card">
              <header class="section-head">
                <h3>查看</h3>
                <span class="section-sub">{{ photo ? (photo.rel || '') : '' }}</span>
              </header>
              <div class="photo-stage" @click="toggleControls">
                <img
                  v-if="imageUrl"
                  class="photo-img"
                  :src="imageUrl"
                  :alt="album.title"
                  @error="onImgError"
                />
                <button
                  class="stage-nav stage-prev"
                  type="button"
                  title="上一张（←）"
                  :disabled="photos.length < 2"
                  @click.stop="step(-1)"
                >
                  ‹
                </button>
                <button
                  class="stage-nav stage-next"
                  type="button"
                  title="下一张（→）"
                  :disabled="photos.length < 2"
                  @click.stop="step(1)"
                >
                  ›
                </button>
                <span class="stage-count">{{ index + 1 }} / {{ photos.length }}</span>
              </div>
            </section>

            <section class="section-card action-card">
              <div class="action-bar">
                <button class="act-btn" type="button" @click="openOriginal">打开原图</button>
                <a class="act-btn" :href="legacyHref" target="_blank" rel="noopener">在旧版打开</a>
                <button class="act-btn" type="button" @click="copyLink">复制链接</button>
                <span class="action-spacer" />
                <span class="kbd-hint">← / → 切换 · Esc 回相册</span>
              </div>
            </section>
          </div>

          <aside v-show="sideOpen" class="pd-side" aria-label="图片信息">
            <div class="side-tabs" role="tablist">
              <button
                v-for="t in TABS"
                :key="t.key"
                class="side-tab"
                :class="{ 'is-active': tab === t.key }"
                type="button"
                role="tab"
                :aria-selected="tab === t.key"
                @click="tab = t.key"
              >
                {{ t.label }}
              </button>
              <button class="side-close" type="button" title="收起信息栏" @click="sideOpen = false">»</button>
            </div>

            <div class="side-body">
              <template v-if="tab === 'detail'">
                <section class="panel-card">
                  <header class="panel-head">
                    <h4>基础信息</h4>
                    <span class="panel-sub">{{ ratingLabel }}</span>
                  </header>
                  <dl class="meta-grid">
                    <div><dt>相册</dt><dd>{{ album.title }}</dd></div>
                    <div><dt>序号</dt><dd>{{ index + 1 }} / {{ photos.length }}</dd></div>
                    <div><dt>人物</dt><dd>{{ album.person || '未归类' }}</dd></div>
                    <div><dt>分级</dt><dd>{{ ratingLabel }}</dd></div>
                    <div class="full"><dt>目录</dt><dd>{{ album.dir || '—' }}</dd></div>
                  </dl>
                </section>

                <section class="panel-card">
                  <header class="panel-head">
                    <h4>人物 <span class="sec-count">{{ personList.length }}</span></h4>
                  </header>
                  <div v-if="personList.length" class="chip-row">
                    <span v-for="p in personList" :key="p" class="p-chip">{{ p }}</span>
                  </div>
                  <p v-else class="muted">未收录人物。</p>
                </section>

                <section class="panel-card">
                  <header class="panel-head">
                    <h4>备注</h4>
                  </header>
                  <p v-if="album.note" class="synopsis">{{ album.note }}</p>
                  <p v-else class="muted">这个相册还没有备注。</p>
                </section>
              </template>

              <template v-else>
                <section class="panel-card">
                  <header class="panel-head">
                    <h4>文件</h4>
                  </header>
                  <dl class="meta-grid">
                    <div class="full"><dt>相对路径</dt><dd class="mono">{{ photo.rel || '—' }}</dd></div>
                    <div><dt>文件序号</dt><dd class="mono">{{ (photo.i != null ? photo.i : index) + 1 }}</dd></div>
                    <div><dt>大图</dt><dd>{{ photo.big || '—' }}</dd></div>
                    <div class="full"><dt>内容哈希</dt><dd class="mono">{{ photo.hash || '—' }}</dd></div>
                    <div><dt>分级</dt><dd>{{ photoRatingLabel }}</dd></div>
                  </dl>
                </section>
                <section class="panel-card">
                  <div class="file-actions">
                    <button class="act-btn act-btn--wide" type="button" @click="copyPath">复制相对路径</button>
                    <button class="act-btn act-btn--wide" type="button" @click="openOriginal">在新标签打开原图</button>
                  </div>
                </section>
              </template>
            </div>
          </aside>

          <button v-if="!sideOpen" class="side-open" type="button" title="展开信息栏" @click="sideOpen = true">
            ‹ 信息
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft } from '@element-plus/icons-vue'
import {
  getAlbum,
  mediaFileUrl,
  photoPreviewUrlByHash,
  photoThumbUrl,
  photoThumbUrlByHash
} from '@/composables/useMediaApi'

const route = useRoute()
const router = useRouter()

const albumId = computed(() => String((route.params && route.params.id) || ''))
const album = ref(null)
const loading = ref(true)
const tab = ref('detail')
const sideOpen = ref(typeof window === 'undefined' ? true : window.innerWidth >= 1100)
const imgFailed = ref(false)

const RATING_LABELS = { general: '大众级', guidance: '指导级', restricted: '限制级' }
const TABS = [
  { key: 'detail', label: '详情' },
  { key: 'file', label: '文件' }
]

const photos = computed(() => (album.value && album.value.photos) || [])

const index = computed(() => {
  const n = Number((route.params && route.params.idx) || 1)
  if (!isFinite(n) || n < 1) return 0
  return Math.min(Math.floor(n) - 1, Math.max(0, photos.value.length - 1))
})

const photo = computed(() => photos.value[index.value] || null)

const ratingLabel = computed(() => {
  const r = album.value && album.value.contentRating
  return r ? RATING_LABELS[r] || r : '未分级'
})

const photoRatingLabel = computed(() => {
  const r = photo.value && photo.value.contentRating
  return r ? RATING_LABELS[r] || r : ratingLabel.value
})

const personList = computed(() => {
  const a = album.value
  if (!a) return []
  const list = Array.isArray(a.persons) && a.persons.length ? a.persons : a.person ? [a.person] : []
  return list.filter(Boolean)
})

const fromFlat = computed(() => route.query.from === 'flat')
const albumTo = computed(() => (fromFlat.value ? '/v2/photos?restore=1' : '/v2/photos/' + albumId.value))

const legacyHref = computed(() => '/media#/photos/' + encodeURIComponent(albumId.value))

const thumbUrl = computed(() => {
  const p = photo.value
  if (!p) return ''
  return (p.hash && photoThumbUrlByHash(p.hash)) || photoThumbUrl(albumId.value, p.i != null ? p.i : index.value)
})

const previewUrl = computed(() => {
  const p = photo.value
  if (!p) return ''
  // big=false 表示后端没生成 2000px 预览，直接看原图，避免先打一个 404
  if (p.big && p.hash) return photoPreviewUrlByHash(p.hash)
  return mediaFileUrl(p.rel)
})

const imageUrl = computed(() => (imgFailed.value ? thumbUrl.value : previewUrl.value || thumbUrl.value))

function onImgError() {
  if (!imgFailed.value) imgFailed.value = true
}

async function load() {
  loading.value = true
  imgFailed.value = false
  try {
    album.value = await getAlbum(albumId.value, { silent: true })
  } catch (e) {
    album.value = null
  } finally {
    loading.value = false
  }
}

function step(delta) {
  const n = photos.value.length
  if (n < 2) return
  const next = (index.value + delta + n) % n
  router.replace({ path: '/v2/photos/' + albumId.value + '/' + (next + 1), query: route.query })
}

function backToList() {
  if (fromFlat.value) router.back()
  else router.push(albumTo.value)
}

function onKey(e) {
  if (!album.value || !photos.value.length) return
  if (e.key === 'ArrowLeft') {
    e.preventDefault()
    step(-1)
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    step(1)
  } else if (e.key === 'Escape') {
    backToList()
  }
}

function openOriginal() {
  if (previewUrl.value) window.open(previewUrl.value, '_blank', 'noopener')
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    ElMessage.success('链接已复制')
  } catch (e) {
    ElMessage.warning('复制失败，请手动从地址栏复制')
  }
}

async function copyPath() {
  const rel = photo.value && photo.value.rel
  if (!rel) return
  try {
    await navigator.clipboard.writeText(rel)
    ElMessage.success('相对路径已复制')
  } catch (e) {
    ElMessage.warning('复制失败，请手动选择')
  }
}

onMounted(() => {
  load()
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
})

watch(albumId, load)
watch(index, () => {
  imgFailed.value = false
})
</script>

<style scoped lang="scss">

.photo-page {
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  background: var(--bg);
  color: var(--fg);
  scrollbar-width: thin;
}
.pd-wrap { max-width: var(--m-layout-max); margin: 0 auto; padding: var(--m-space-3) var(--m-space-5) var(--m-space-7); }

.pd-top {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  font-size: 12.5px;
  color: var(--fg-dim);
  padding-bottom: var(--m-space-3);
}
button.back-link { background: transparent; font: inherit; cursor: pointer; }
.back-link {
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-1);
  color: var(--fg);
  text-decoration: none;
  padding: var(--m-space-1) var(--m-space-2);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
}
.back-link:hover { border-color: var(--accent); color: var(--accent); }
.crumb-sep { color: var(--line-2); }
.crumb { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.top-spacer { flex: 1 1 auto; }
.top-btn {
  height: 26px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--fg-dim);
  font-size: 12px;
  cursor: pointer;
}
.top-btn:hover { color: var(--accent); border-color: var(--accent); }

.pd-head { padding: 2px 2px var(--m-space-3); }
.pd-title {
  margin: 0;
  font-size: clamp(20px, 2.2vw, 28px);
  line-height: 1.25;
  font-weight: 650;
  letter-spacing: 0.2px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.pd-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--m-space-2) var(--m-space-4);
  margin-top: var(--m-space-2);
  font-size: 12.5px;
  color: var(--fg-dim);
}

.pd-main { display: flex; align-items: flex-start; gap: var(--m-space-4); position: relative; }
.viewer-col { flex: 1 1 auto; min-width: 0; }

.section-card {
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  padding: var(--m-space-3) var(--m-space-3) var(--m-space-3);
  margin-bottom: var(--m-space-3);
}
.section-head { display: flex; align-items: baseline; gap: var(--m-space-3); padding: 0 2px var(--m-space-2); }
.section-head h3 { margin: 0; font-size: 12.5px; font-weight: 600; letter-spacing: 0.4px; color: var(--fg); }
.section-sub { font-size: 11.5px; color: var(--fg-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.photo-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: min(68vh, 680px);
  width: 100%;
  background: #000;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  overflow: hidden;
}
.photo-img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }

.stage-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 34px;
  height: 56px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: var(--m-radius-sm);
  background: rgba(10, 12, 16, 0.5);
  color: #e8eaed;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
  backdrop-filter: blur(4px);
}
.stage-nav:hover:not(:disabled) { background: rgba(10, 12, 16, 0.78); border-color: rgba(255, 255, 255, 0.4); }
.stage-nav:disabled { opacity: 0.35; cursor: default; }
.stage-prev { left: 12px; }
.stage-next { right: 12px; }
.stage-count {
  position: absolute;
  right: 12px;
  bottom: 10px;
  padding: 2px var(--m-space-2);
  border-radius: var(--m-radius-pill);
  background: rgba(10, 12, 16, 0.66);
  color: #dfe3e8;
  font-size: 11.5px;
}

.action-card { padding: var(--m-space-1) var(--m-space-3); }
.action-bar { display: flex; align-items: center; gap: var(--m-space-2); padding: var(--m-space-2) 0; flex-wrap: wrap; }
.act-btn {
  height: 30px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  font-size: 12.5px;
  cursor: pointer;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}
.act-btn:hover { border-color: var(--accent); color: var(--accent); }
.act-btn--wide { width: 100%; }
.action-spacer { flex: 1 1 auto; }
.kbd-hint { font-size: 11.5px; color: var(--fg-dim); }

.pd-side {
  flex: 0 0 var(--m-layout-panel);
  width: var(--m-layout-panel);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 160px);
  position: sticky;
  top: 12px;
  overflow: hidden;
}
.side-tabs { flex: 0 0 auto; display: flex; align-items: stretch; border-bottom: 1px solid var(--line); padding-right: 2px; }
.side-tab {
  position: relative;
  flex: 1 1 auto;
  height: 38px;
  border: 0;
  background: transparent;
  color: var(--fg-dim);
  font-size: 12.5px;
  cursor: pointer;
  white-space: nowrap;
}
.side-tab:hover { color: var(--fg); }
.side-tab.is-active { color: var(--fg); font-weight: 600; }
.side-tab.is-active::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: -1px;
  height: 2px;
  background: var(--accent);
}
.side-close { flex: 0 0 28px; border: 0; background: transparent; color: var(--fg-dim); cursor: pointer; font-size: 14px; }
.side-close:hover { color: var(--fg); }

.side-body { flex: 1 1 auto; overflow-y: auto; padding: var(--m-space-3) var(--m-space-3) var(--m-space-5); scrollbar-width: thin; }

.panel-card {
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg);
  padding: var(--m-space-3) var(--m-space-3) var(--m-space-3);
  margin-bottom: var(--m-space-3);
}
.panel-card:last-child { margin-bottom: 0; }
.panel-head {
  display: flex;
  align-items: baseline;
  gap: var(--m-space-2);
  margin-bottom: var(--m-space-2);
  padding-bottom: var(--m-space-2);
  border-bottom: 1px solid var(--line);
}
.panel-head h4 { margin: 0; font-size: 12px; font-weight: 600; color: var(--fg); letter-spacing: 0.3px; }
.panel-sub { margin-left: auto; font-size: 11px; color: var(--fg-dim); }

.meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: var(--m-space-3) var(--m-space-3); margin: 0; }
.meta-grid > div { min-width: 0; }
.meta-grid .full { grid-column: 1 / -1; }
.meta-grid dt { font-size: 11px; color: var(--fg-dim); margin-bottom: 2px; }
.meta-grid dd { margin: 0; font-size: 12.5px; overflow-wrap: anywhere; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; }

.chip-row { display: flex; flex-wrap: wrap; gap: var(--m-space-2); }
.p-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px var(--m-space-2);
  min-height: 22px;
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-pill);
  background: var(--bg);
  color: var(--fg);
  font-size: 12px;
}
.sec-count { font-weight: 400; color: var(--fg-dim); margin-left: 2px; }
.muted { margin: 0; font-size: 12px; color: var(--fg-dim); line-height: 1.6; }
.synopsis { margin: 0; font-size: 12.5px; line-height: 1.7; color: var(--fg); white-space: pre-wrap; }
.file-actions .act-btn + .act-btn { margin-top: var(--m-space-2); }

.side-open {
  position: absolute;
  right: 10px;
  top: 10px;
  height: 28px;
  padding: 0 var(--m-space-3);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: var(--m-radius-pill);
  background: rgba(10, 12, 16, 0.72);
  color: #e8eaed;
  font-size: 11.5px;
  cursor: pointer;
  backdrop-filter: blur(6px);
}
.side-open:hover { color: #fff; border-color: rgba(255, 255, 255, 0.4); }

.pd-state {
  min-height: 240px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--m-space-3);
  color: var(--fg-dim);
  font-size: 13px;
}
.back-btn {
  padding: var(--m-space-2) var(--m-space-3);
  border: 1px solid var(--accent);
  border-radius: var(--m-radius-sm);
  color: var(--accent);
  text-decoration: none;
  font-size: 12.5px;
}

@media (max-width: 1099px) {
  .pd-main { flex-direction: column; }
  .pd-side { width: 100%; flex-basis: auto; position: static; max-height: none; }
  .photo-stage { height: min(56vh, 520px); }
  .side-open { display: none; }
}
@media (max-width: 720px) {
  .pd-wrap { padding: var(--m-space-3) var(--m-space-3) var(--m-space-6); }
  .stage-nav { width: 28px; height: 46px; font-size: 18px; }
}
</style>
