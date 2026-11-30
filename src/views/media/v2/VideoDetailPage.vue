<!--
  VideoDetailPage.vue —— 媒体库 v2 · 视频详情（原型）
  布局参考 Stash：左侧播放器 + 右侧 1/3 可折叠信息面板（tabs），上方标题与元信息；
  视觉沿用本站：mediaTheme 变量 + 现站播放器内核（Player.vue），不改播放协议。
  数据仍走 GET /api/media/index（与列表页同一份索引），不引入新接口。
-->
<template>
  <div class="media-scope detail-page">
    <div class="detail-wrap">
      <!-- 顶部：返回 + 布局原型标记 -->
      <div class="detail-top">
        <RouterLink class="back-link" to="/v2?restore=1">
          <el-icon :size="13"><ArrowLeft /></el-icon>
          视频库
        </RouterLink>
        <span class="crumb-sep">/</span>
        <span class="crumb">{{ video ? video.folder : '—' }}</span>
        <span class="top-spacer" />
        <span class="proto-tag" title="这是 v2 布局原型，数据来自现有接口">布局原型</span>
        <button class="top-btn" type="button" title="复制本页链接" @click="copyLink">复制链接</button>
      </div>

      <div v-if="loading" class="detail-state">正在读取视频信息…</div>

      <div v-else-if="!video" class="detail-state">
        <p>找不到这条视频（id：{{ videoId }}）。</p>
        <RouterLink class="back-btn" to="/v2">回到视频库</RouterLink>
      </div>

      <template v-else>
        <!-- 标题区 -->
        <header class="detail-head">
          <h1 class="detail-title" :title="video.title">{{ video.title }}</h1>
          <div class="detail-meta">
            <span>目录 {{ video.folder || '—' }}</span>
            <span>时长 {{ durText(video.dur) }}</span>
            <span>分辨率 {{ video.w && video.h ? video.w + '×' + video.h : '未知' }} {{ resText(video.w, video.h) }}</span>
            <span>体积 {{ sizeText(video.size) }}</span>
            <span>编码 {{ video.vcodec || '未知' }}</span>
            <span v-if="video.sub">字幕 有</span>
          </div>
          <p v-if="video.browserOk === false" class="detail-warn">该片为 HEVC/异常编码，浏览器可能无法播放</p>
        </header>

        <!-- 主体：播放器 + 右侧信息面板 -->
        <div class="detail-main">
          <div class="player-col">
            <div class="player-stage">
              <div class="player-frame" :style="frameStyle">
                <Player
                  v-if="source"
                  ref="playerRef"
                  :source="source"
                  :features="features"
                  :cover="coverUrl"
                  :nav="false"
                />
              </div>
            </div>

            <div class="action-bar">
              <button
                class="act-btn"
                :class="{ 'is-on': fav }"
                type="button"
                :disabled="favBusy"
                @click="toggleFav"
              >
                {{ fav ? '★ 已收藏' : '☆ 收藏' }}
              </button>
              <button class="act-btn" type="button" disabled title="原型下一版接入播放列表">＋ 加入播放列表</button>
              <button class="act-btn" type="button" disabled title="原型下一版接入标签 / 评分编辑">编辑信息</button>
              <span class="action-spacer" />
              <span class="kbd-hint">空格 播放 · ←/→ 快退快进</span>
            </div>
          </div>

          <!-- 右侧信息面板（1/3） -->
          <aside v-show="sideOpen" class="detail-side" aria-label="视频信息">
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
                {{ t.label }}<span v-if="t.count != null" class="tab-count">{{ t.count }}</span>
              </button>
              <button class="side-close" type="button" title="收起信息栏" @click="sideOpen = false">»</button>
            </div>

            <div class="side-body">
              <!-- 详情 -->
              <template v-if="tab === 'detail'">
                <dl class="meta-grid">
                  <div><dt>目录</dt><dd>{{ video.folder || '—' }}</dd></div>
                  <div><dt>时长</dt><dd>{{ durText(video.dur) }}</dd></div>
                  <div><dt>分辨率</dt><dd>{{ video.w && video.h ? video.w + '×' + video.h : '未知' }}</dd></div>
                  <div><dt>编码</dt><dd>{{ video.vcodec || '未知' }}{{ video.fps ? ' · ' + video.fps + 'fps' : '' }}</dd></div>
                  <div><dt>体积</dt><dd>{{ sizeText(video.size) }}</dd></div>
                  <div><dt>分级</dt><dd>{{ ratingLabel }}</dd></div>
                  <div><dt>字幕</dt><dd>{{ video.sub ? '有' : '无' }}</dd></div>
                  <div><dt>收藏</dt><dd>{{ fav ? '已收藏' : '未收藏' }}</dd></div>
                </dl>

                <section class="panel-sec">
                  <h4>人物 <span class="sec-count">{{ personList.length }}</span></h4>
                  <div v-if="personList.length" class="chip-row">
                    <button
                      v-for="p in personList"
                      :key="p.id || p.name"
                      class="p-chip is-link"
                      type="button"
                      :title="p.id ? '查看人物：' + p.name : p.name"
                      @click="openPerson(p)"
                    >
                      {{ p.name }}<i v-if="p.role" class="p-role">{{ p.role }}</i>
                    </button>
                  </div>
                  <p v-else class="muted">未收录人物。</p>
                </section>

                <section class="panel-sec">
                  <h4>工作室 <span class="sec-count">{{ studioList.length }}</span></h4>
                  <div v-if="studioList.length" class="chip-row">
                    <span v-for="s in studioList" :key="s" class="p-chip">{{ s }}</span>
                  </div>
                  <p v-else class="muted">未收录工作室。</p>
                </section>

                <section class="panel-sec">
                  <h4>标签 <span class="sec-count">{{ tagList.length }}</span></h4>
                  <div v-if="tagList.length" class="chip-row">
                    <span v-for="t in tagList" :key="t" class="p-chip">{{ t }}</span>
                  </div>
                  <p v-else class="muted">还没有标签。</p>
                </section>

                <section class="panel-sec">
                  <h4>评分</h4>
                  <div class="stars" :title="'评分 ' + rating + '/100'">
                    <span v-for="n in 5" :key="n" class="star" :class="{ 'is-on': n <= starCount }">★</span>
                    <span class="star-text">{{ rating > 0 ? rating + ' / 100' : '未评分' }}</span>
                  </div>
                </section>

                <section class="panel-sec">
                  <h4>备注</h4>
                  <p v-if="synopsis" class="synopsis">{{ synopsis }}</p>
                  <p v-else class="muted">还没有备注。</p>
                </section>
              </template>

              <!-- 标记 -->
              <template v-else-if="tab === 'markers'">
                <div v-if="markers.length" class="marker-list">
                  <button
                    v-for="m in markers"
                    :key="m.id || m.pos"
                    class="marker-row"
                    type="button"
                    :title="'跳转到 ' + markerTime(m.pos)"
                    @click="seekTo(m.pos)"
                  >
                    <span class="marker-pos">{{ markerTime(m.pos) }}</span>
                    <span class="marker-label">{{ m.label || '未命名标记' }}</span>
                  </button>
                </div>
                <div v-else class="empty-panel">
                  <p class="empty-title">还没有标记</p>
                  <p class="empty-sub">在播放器里定位到某一刻后添加（下一版接入）。</p>
                </div>
              </template>

              <!-- 文件 -->
              <template v-else-if="tab === 'file'">
                <dl class="meta-grid">
                  <div class="full"><dt>相对路径</dt><dd class="mono">{{ video.rel || '—' }}</dd></div>
                  <div><dt>体积</dt><dd>{{ sizeText(video.size) }}</dd></div>
                  <div><dt>内容哈希</dt><dd class="mono">{{ video.contentHash || '—' }}</dd></div>
                  <div><dt>封面</dt><dd class="mono">{{ video.poster || '—' }}</dd></div>
                  <div><dt>雪碧图</dt><dd>{{ video.hasSprite ? '有' : '无' }}</dd></div>
                  <div><dt>浏览器可播</dt><dd>{{ video.browserOk === false ? '否' : '是' }}</dd></div>
                </dl>
                <div class="panel-sec">
                  <button class="act-btn act-btn--wide" type="button" disabled title="原型下一版接入">重新扫描这一条</button>
                  <button class="act-btn act-btn--wide" type="button" disabled title="原型下一版接入">重新生成缩略图</button>
                </div>
              </template>

              <!-- 历史 -->
              <template v-else>
                <div class="empty-panel">
                  <p class="empty-title">还没有观看记录</p>
                  <p class="empty-sub">播放后会在这里显示最近观看时间与进度。</p>
                </div>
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
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft } from '@element-plus/icons-vue'
import Player from '@/components/player/Player.vue'
import { mediaStreamSource } from '@/components/player/sources/mediaStream'
import { fileSource } from '@/components/player/sources/hls'
import { mediaCapabilities, mediaPlayPlan } from '@/views/media/video/playerBridge'
import { mediaPlugins } from '@/views/media/video/playerBridgePlugins'
import { frameStepPlugin } from '@/components/player/plugins/frameStep'
import { subtitleStylePlugin } from '@/components/player/plugins/subtitleStyle'
import { gainPlugin } from '@/components/player/plugins/gain'
import {
  addFav,
  delFav,
  getIndex,
  getVideo,
  getVideoMeta,
  getVideoSynopsis,
  getUser,
  useMediaApi
} from '@/composables/useMediaApi'

const route = useRoute()
const router = useRouter()
const api = useMediaApi()

const videoId = computed(() => String((route.params && route.params.id) || ''))
const loading = ref(true)
const video = ref(null)
const ratingLabels = ref({})
const sideOpen = ref(typeof window === 'undefined' ? true : window.innerWidth >= 1100)
const tab = ref('detail')
const fav = ref(false)
const favBusy = ref(false)
const rating = ref(0)
const metaTags = ref([])
const markers = ref([])
const synopsis = ref('')
const playerRef = ref(null)

const TABS = computed(() => [
  { key: 'detail', label: '详情' },
  { key: 'markers', label: '标记', count: markers.value.length || null },
  { key: 'file', label: '文件' },
  { key: 'history', label: '历史' }
])

async function loadMeta() {
  const v = video.value
  if (!v) return
  const id = String(v.id)
  const [userRes, metaRes, synRes] = await Promise.allSettled([
    getUser({ silent: true }),
    getVideoMeta(id, { silent: true }),
    getVideoSynopsis(id, { silent: true })
  ])
  if (userRes.status === 'fulfilled') {
    const favs = (userRes.value && userRes.value.favorites) || []
    fav.value = favs.some((f) => f && f.kind === 'video' && String(f.id) === id)
  }
  if (metaRes.status === 'fulfilled') {
    const m = metaRes.value || {}
    rating.value = Number(m.rating) || 0
    metaTags.value = (m.tags || []).map((t) => (t && t.name) || '').filter(Boolean)
    markers.value = Array.isArray(m.markers) ? m.markers : []
  }
  if (synRes.status === 'fulfilled') {
    const s = synRes.value || {}
    synopsis.value = String(s.synopsis || '').trim()
  }
}

async function load() {
  loading.value = true
  fav.value = false
  rating.value = 0
  metaTags.value = []
  markers.value = []
  synopsis.value = ''
  try {
    const data = await getIndex({ silent: false })
    const labels = {}
    for (const r of (data && data.ratings) || []) if (r && r.value) labels[r.value] = r.label || r.value
    ratingLabels.value = labels
    // 先直接取单条：索引只含可见分级的作品，直链的未列出视频也能打开
    try {
      video.value = await getVideo(videoId.value, { silent: true })
    } catch (e) {
      const list = (data && data.videos) || []
      video.value = list.find((v) => String(v.id) === videoId.value) || null
    }
  } catch (e) {
    video.value = null
  } finally {
    loading.value = false
  }
  await loadMeta()
}

async function toggleFav() {
  const v = video.value
  if (!v || favBusy.value) return
  const id = String(v.id)
  const next = !fav.value
  fav.value = next
  favBusy.value = true
  try {
    if (next) await addFav({ kind: 'video', id })
    else await delFav({ kind: 'video', id })
  } catch (e) {
    fav.value = !next
    ElMessage.error('收藏失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    favBusy.value = false
  }
}

function markerTime(pos) {
  const s = Math.max(0, Math.round(Number(pos) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return m + ':' + String(r).padStart(2, '0')
}

function seekTo(pos) {
  const p = playerRef.value && playerRef.value.player
  if (p && typeof p.seek === 'function') p.seek(Number(pos) || 0)
}

onMounted(load)
watch(videoId, load)

/* ------------------------------------------------------------ 播放器 */
const plan = computed(() => {
  const v = video.value
  if (!v) return null
  return mediaPlayPlan(v, { api, quality: 'orig', startSec: 0 })
})

const caps = computed(() => {
  const v = video.value
  if (!v) return {}
  return mediaCapabilities(v, { api, quality: 'orig', selectQuality: () => {}, markers: [] })
})

const source = computed(() => {
  const v = video.value
  const p = plan.value
  if (!v || !p) return null
  if (p.kind === 'stream') {
    return mediaStreamSource(
      (t) => mediaPlayPlan(v, { api, quality: 'orig', startSec: t }).url,
      { startAt: p.startAt, duration: Number(v.dur) || 0, capabilities: caps.value }
    )
  }
  return fileSource(p.url, { capabilities: caps.value })
})

const coverUrl = computed(() => (video.value && video.value.contentHash ? api.thumbUrl(video.value.contentHash) : ''))

// 播放区按视频自身比例留框：竖屏内容不再被塞进 16:9 的大黑边里。
// 高度统一压到 62vh 以内，横屏给满宽（上限 100%），竖屏按比例收窄并居中。
const frameStyle = computed(() => {
  const v = video.value
  const ar = v && v.w && v.h ? Number(v.w) / Number(v.h) : 16 / 9
  return { '--ar': String(ar) }
})

const features = computed(() => {
  const v = video.value
  const fps = v && v.fps
  return [
    ...mediaPlugins(),
    frameStepPlugin({ fps }),
    subtitleStylePlugin(),
    gainPlugin()
  ]
})

/* ------------------------------------------------------------ 展示字段 */
const personList = computed(() => {
  const v = video.value
  if (!v) return []
  return (v.persons || []).map((p) => (typeof p === 'string' ? { name: p } : p)).filter((p) => p && p.name)
})
const studioList = computed(() => {
  const v = video.value
  if (!v) return []
  return (v.studios || []).map((s) => (s && s.name) || s).filter(Boolean)
})
const tagList = computed(() => {
  if (metaTags.value.length) return metaTags.value
  const v = video.value
  if (!v) return []
  return (v.tags || []).map((t) => (Array.isArray(t) ? t[1] : t)).filter(Boolean)
})
const ratingLabel = computed(() => {
  const v = video.value
  if (!v) return '—'
  return ratingLabels.value[v.contentRating || 'general'] || v.contentRating || '大众级'
})
const starCount = computed(() => Math.round((Math.max(0, Math.min(100, rating.value)) / 100) * 5))

function durText(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  if (!s) return '—'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h) return h + ':' + String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0')
  return m + ':' + String(r).padStart(2, '0')
}
function resText(w, h) {
  // 以短边分级：竖屏 2160×3840 是 4K，不该被叫成 1080p
  const side = Math.min(Number(w) || 0, Number(h) || Number(w) || 0)
  if (!side) return '未知'
  if (side >= 2160) return '4K'
  if (side >= 1440) return '2K'
  if (side >= 1080) return '1080p'
  if (side >= 720) return '720p'
  return side + 'p'
}
function sizeText(bytes) {
  const n = Number(bytes)
  if (!n || !isFinite(n)) return '—'
  if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB'
  if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB'
  return Math.round(n / 1024) + ' KB'
}

function openPerson(p) {
  if (!p || p.id == null) return
  router.push('/media/person/' + encodeURIComponent(String(p.id)))
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    ElMessage.success('链接已复制')
  } catch (e) {
    ElMessage.warning('复制失败，请手动从地址栏复制')
  }
}
</script>

<style scoped>
@use '@/views/media/mediaTheme.scss' with ($global: false);

.detail-page {
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  background: var(--bg);
  color: var(--fg);
  scrollbar-width: thin;
}
.detail-wrap {
  max-width: 1560px;
  margin: 0 auto;
  padding: 14px 20px 44px;
}

/* 顶部行 */
.detail-top {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--fg-dim);
  padding-bottom: 10px;
}
.back-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--fg);
  text-decoration: none;
  padding: 4px 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
}
.back-link:hover { border-color: var(--accent); color: var(--accent); }
.crumb-sep { color: var(--line-2); }
.crumb { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.top-spacer { flex: 1 1 auto; }
.proto-tag {
  padding: 2px 8px;
  border: 1px dashed var(--line-2);
  border-radius: 999px;
  font-size: 11px;
  color: var(--fg-dim);
}
.top-btn {
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: transparent;
  color: var(--fg-dim);
  font-size: 12px;
  cursor: pointer;
}
.top-btn:hover { color: var(--accent); border-color: var(--accent); }

/* 标题 */
.detail-head { padding: 2px 2px 14px; }
.detail-title {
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
.detail-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin-top: 8px;
  font-size: 12.5px;
  color: var(--fg-dim);
}
.detail-warn {
  margin: 8px 0 0;
  font-size: 12.5px;
  color: var(--warn);
}

/* 主体 */
.detail-main {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  position: relative;
}
.player-col {
  flex: 1 1 auto;
  min-width: 0;
}
.player-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  height: min(62vh, 640px);
  width: 100%;
  background: #000;
  border: 1px solid var(--line);
  border-radius: 10px;
  overflow: hidden;
}
.player-frame {
  position: relative;
  height: 100%;
  width: auto;
  max-width: 100%;
  aspect-ratio: var(--ar, 16 / 9);
  background: #000;
  overflow: hidden;
}
.player-frame :deep(.qtp) { position: absolute; inset: 0; }

.action-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 2px 0;
  flex-wrap: wrap;
}
.act-btn {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg-2);
  color: var(--fg);
  font-size: 12.5px;
  cursor: pointer;
}
.act-btn:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.act-btn:disabled { color: var(--fg-dim); opacity: 0.55; cursor: not-allowed; }
.act-btn.is-on { border-color: var(--warn); color: var(--warn); }
.action-spacer { flex: 1 1 auto; }
.kbd-hint { font-size: 11.5px; color: var(--fg-dim); }

/* 右侧面板 */
.detail-side {
  flex: 0 0 348px;
  width: 348px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg-2);
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 160px);
  position: sticky;
  top: 12px;
  overflow: hidden;
}
.side-tabs {
  flex: 0 0 auto;
  display: flex;
  align-items: stretch;
  border-bottom: 1px solid var(--line);
  padding-right: 2px;
}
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
.tab-count { margin-left: 3px; font-size: 10.5px; color: var(--fg-dim); }
.side-close {
  flex: 0 0 28px;
  border: 0;
  background: transparent;
  color: var(--fg-dim);
  cursor: pointer;
  font-size: 14px;
}
.side-close:hover { color: var(--fg); }

.side-body {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 12px 14px 20px;
  scrollbar-width: thin;
}

.meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 12px;
  margin: 0 0 4px;
}
.meta-grid > div { min-width: 0; }
.meta-grid .full { grid-column: 1 / -1; }
.meta-grid dt { font-size: 11px; color: var(--fg-dim); margin-bottom: 2px; }
.meta-grid dd { margin: 0; font-size: 12.5px; overflow-wrap: anywhere; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; }

.panel-sec { border-top: 1px solid var(--line); margin-top: 14px; padding-top: 12px; }
.panel-sec h4 {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--fg-dom, var(--fg-dim));
  letter-spacing: 0.3px;
}
.sec-count { font-weight: 400; color: var(--fg-dim); margin-left: 2px; }
.chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
.p-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  min-height: 22px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  background: var(--bg);
  color: var(--fg);
  font-size: 12px;
  text-decoration: none;
}
.p-chip.is-link { cursor: pointer; }
.p-chip.is-link:hover { border-color: var(--accent); color: var(--accent); }
.p-role { font-style: normal; font-size: 10.5px; color: var(--fg-dim); }
.muted { margin: 0; font-size: 12px; color: var(--fg-dim); }
.synopsis { margin: 0; font-size: 12.5px; line-height: 1.7; color: var(--fg); white-space: pre-wrap; }

.marker-list { display: flex; flex-direction: column; gap: 4px; }
.marker-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  width: 100%;
  padding: 7px 8px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.marker-row:hover { border-color: var(--line-2); background: var(--bg-2); }
.marker-pos { font-size: 11.5px; color: var(--accent); font-variant-numeric: tabular-nums; }
.marker-label { font-size: 12.5px; color: var(--fg); }

.stars { display: flex; align-items: center; gap: 3px; }
.star { font-size: 17px; color: var(--line-2); line-height: 1; }
.star.is-on { color: var(--warn); }
.star-text { margin-left: 6px; font-size: 11.5px; color: var(--fg-dim); }

.empty-panel {
  border: 1px dashed var(--line-2);
  border-radius: var(--radius);
  padding: 28px 16px;
  text-align: center;
}
.empty-title { margin: 0 0 4px; font-size: 13px; color: var(--fg); }
.empty-sub { margin: 0; font-size: 12px; color: var(--fg-dim); line-height: 1.6; }

.act-btn--wide { width: 100%; margin-bottom: 8px; }

.side-open {
  position: absolute;
  right: 10px;
  top: 10px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  background: rgba(10, 12, 16, 0.72);
  color: #e8eaed;
  font-size: 11.5px;
  cursor: pointer;
  backdrop-filter: blur(6px);
}
.side-open:hover { color: #fff; border-color: rgba(255, 255, 255, 0.4); }

.detail-state {
  min-height: 240px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--fg-dim);
  font-size: 13px;
}
.back-btn {
  padding: 6px 12px;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  color: var(--accent);
  text-decoration: none;
  font-size: 12.5px;
}

/* 窄屏：面板落到播放器下方，宽度占满 */
@media (max-width: 1099px) {
  .detail-main { flex-direction: column; }
  .detail-side {
    width: 100%;
    flex-basis: auto;
    position: static;
    max-height: none;
  }
  .player-stage { height: min(52vh, 460px); }
  .side-open { display: none; }
}
</style>
