<!--
  LibraryPage.vue —— 媒体库 v2 · 视频库列表（原型）
  布局参考 Stash：左侧 250px 筛选栏 + 顶部统一工具栏 + 网格/列表 + 缩放 + 底部分页；
  视觉沿用本站：复用 VideoCard 与 mediaTheme 变量，颜色 / 圆角 / 字体与现站一致。
  数据仍走现有后端 GET /api/media/index（ETag 聚合索引），不引入新接口。
-->
<template>
  <div class="media-scope lib-page">
    <div class="lib-body">
      <!-- ================= 左侧筛选栏 ================= -->
      <aside class="lib-side" :class="{ 'is-closed': !sideOpen }" aria-label="筛选">
        <div class="side-head">
          <span class="side-title">筛选</span>
          <button class="side-clear" type="button" :disabled="!activeCount" @click="clearAll">清除全部</button>
        </div>

        <div v-for="sec in sections" :key="sec.key" class="side-sec">
          <button class="side-sec-head" type="button" @click="toggleSection(sec.key)">
            <span class="side-sec-name">{{ sec.title }}</span>
            <span v-if="filters[sec.key].length" class="side-badge">{{ filters[sec.key].length }}</span>
            <el-icon class="side-arrow" :class="{ 'is-open': openMap[sec.key] }" :size="12"><ArrowRight /></el-icon>
          </button>
          <div v-show="openMap[sec.key]" class="side-sec-body">
            <label v-for="it in sec.items" :key="it.value" class="side-item">
              <input
                type="checkbox"
                :checked="filters[sec.key].indexOf(it.value) >= 0"
                @change="toggleFilter(sec.key, it.value)"
              />
              <span class="side-item-label" :title="it.label">{{ it.label }}</span>
              <span class="side-item-count">{{ it.count }}</span>
            </label>
            <p v-if="!sec.items.length" class="side-empty">暂无</p>
          </div>
        </div>

        <p class="side-hint">同组内多选＝任一匹配，跨组＝同时满足。</p>
      </aside>

      <!-- ================= 右侧内容 ================= -->
      <section class="lib-main">
        <div class="lib-toolbar">
          <button
            class="tb-btn"
            type="button"
            :class="{ 'is-active': sideOpen }"
            :title="sideOpen ? '隐藏筛选栏' : '显示筛选栏'"
            @click="sideOpen = !sideOpen"
          >
            <el-icon :size="16"><Operation /></el-icon>
          </button>

          <label class="tb-search">
            <el-icon :size="15"><Search /></el-icon>
            <input v-model="query" type="text" placeholder="搜索标题、人物、工作室…" aria-label="搜索" />
            <button v-if="query" class="tb-search-clear" type="button" aria-label="清空搜索" @click="query = ''">
              <el-icon :size="12"><Close /></el-icon>
            </button>
          </label>

          <SavedFiltersMenu
            :items="savedItems"
            :loading="savedLoading"
            :error="savedErr"
            :suggest-name="suggestSavedName"
            @apply="applySavedFilter"
            @save="saveCurrentFilter"
            @remove="removeSavedFilter"
          />

          <span class="tb-spacer" />

          <select v-model="sort" class="tb-select" aria-label="排序">
            <option v-for="s in SORTS" :key="s.value" :value="s.value">{{ s.label }}</option>
          </select>
          <select v-model.number="pageSize" class="tb-select tb-select--num" aria-label="每页数量">
            <option v-for="n in PAGE_SIZES" :key="n" :value="n">{{ n }} / 页</option>
          </select>

          <button
            class="tb-btn"
            type="button"
            :class="{ 'is-active': selectMode }"
            :title="selectMode ? '退出选择' : '选择'"
            @click="toggleSelectMode"
          >
            <el-icon :size="15"><Select /></el-icon>
          </button>

          <div class="tb-view" role="group" aria-label="视图">
            <button type="button" :class="{ 'is-active': view === 'grid' }" title="网格" @click="view = 'grid'">
              <el-icon :size="15"><Grid /></el-icon>
            </button>
            <button type="button" :class="{ 'is-active': view === 'list' }" title="列表" @click="view = 'list'">
              <el-icon :size="15"><List /></el-icon>
            </button>
          </div>

          <input
            v-model.number="zoom"
            class="tb-zoom"
            type="range"
            min="0"
            max="3"
            step="1"
            aria-label="卡片大小"
            :title="'卡片大小：' + ZOOM_LABELS[zoom]"
          />
        </div>

        <div v-if="selectMode" class="lib-batch">
          <span class="lb-count">已选 <b>{{ selected.size }}</b> 项</span>
          <button class="lb-btn" type="button" @click="selectAllFiltered">全选当前筛选</button>
          <button class="lb-btn" type="button" :disabled="!selected.size" @click="clearSelection">清空</button>
          <span class="lb-sep" aria-hidden="true" />
          <button class="lb-btn" type="button" :disabled="!selected.size || batchBusy" @click="batchFav">
            ★ 收藏
          </button>
          <button class="lb-btn" type="button" :disabled="!selected.size || batchBusy" @click="openBatchPlaylist">
            ＋ 播放列表
          </button>
          <button class="lb-btn" type="button" :disabled="!selected.size || batchBusy" @click="openBatchTags">
            ＋ 标签
          </button>
          <button class="lb-btn" type="button" :disabled="!selected.size || batchBusy" @click="openBatchRating">
            ★ 评分
          </button>
          <span class="lb-sep" aria-hidden="true" />
          <button class="lb-btn lb-ghost" type="button" @click="exitSelect">取消</button>
          <span v-if="batchBusy" class="lb-busy">处理中…</span>
        </div>

        <div v-if="chips.length" class="lib-chips">
          <button v-for="c in chips" :key="c.key + ':' + c.value" class="chip" type="button" @click="removeChip(c)">
            <span class="chip-name">{{ c.group }}：{{ c.label }}</span>
            <el-icon :size="10"><Close /></el-icon>
          </button>
          <button class="chip chip-clear" type="button" @click="clearAll">清除全部</button>
        </div>

        <div ref="contentEl" class="lib-scroll" @scroll="onScrollSave">
          <div v-if="loading" class="lib-state">
            <span class="lib-spinner" aria-hidden="true"></span>
            正在读取媒体库…
          </div>

          <div v-else-if="loadError" class="lib-state">
            <p>媒体库读取失败：{{ loadError }}</p>
            <button class="lib-retry" type="button" @click="load">重试</button>
          </div>

          <template v-else>
            <section v-if="recentItems.length && !recentClosed" class="lib-recent" aria-label="最近观看">
              <div class="lr-head">
                <span class="lr-title">最近观看</span>
                <div class="lr-actions">
                  <button class="lr-link" type="button" @click="clearRecent">清除</button>
                  <button class="lr-close" type="button" aria-label="关闭最近观看" @click="dismissRecent">×</button>
                </div>
              </div>
              <div class="lr-strip">
                <button
                  v-for="it in recentItems"
                  :key="it.id"
                  class="lr-card"
                  type="button"
                  :title="it.title"
                  @click="openVideo(it.id)"
                >
                  <span class="lr-thumb">
                    <img :src="videoThumbUrl(it.id, it.poster)" alt="" loading="lazy" decoding="async" />
                    <i v-if="recentPct(it) > 0" class="lr-prog" :style="{ width: recentPct(it) + '%' }"></i>
                    <span class="lr-badge">{{ durText(it.dur) }}</span>
                  </span>
                  <span class="lr-name">{{ it.title }}</span>
                </button>
              </div>
            </section>

            <p class="lib-count">
              共 <b>{{ sorted.length }}</b> 部作品
              <span v-if="activeCount || query" class="lib-count-more">（已筛选，库内 {{ totalCount }} 部）</span>
            </p>

            <div v-if="!sorted.length" class="lib-empty">
              <p class="lib-empty-title">没有符合条件的视频</p>
              <p class="lib-empty-sub">试试减少筛选条件，或换个关键词。</p>
              <button class="lib-retry" type="button" @click="clearAll">清除筛选</button>
            </div>

            <!-- 网格：复用正式卡片，只负责数据 -->
            <div v-else-if="view === 'grid'" class="lib-grid" :style="gridStyle">
              <VideoCard
                v-for="v in paged"
                :key="v.id"
                :video="v"
                :fav="favs.has(v.id)"
                :studios="videoStudios(v)"
                :tags="videoTags(v)"
                :persons="v.persons || []"
                :actors="v.actors || []"
                :select-mode="selectMode"
                :selected="selected.has(v.id)"
                @open="openVideo"
                @select="toggleSelect"
                @person="openPerson"
                @toggle-fav="toggleFav"
              />
            </div>

            <!-- 列表：紧凑行，信息密度对齐 Stash 的 List 模式 -->
            <div v-else class="lib-list">
              <button v-for="v in paged" :key="v.id" class="lib-row" type="button" @click="openVideo(v.id)">
                <span class="row-thumb">
                  <img :src="thumbUrl(v)" alt="" loading="lazy" decoding="async" />
                  <span class="row-badge">{{ durText(v.dur) }}</span>
                </span>
                <span class="row-main">
                  <span class="row-title" :title="v.title">{{ v.title }}</span>
                  <span class="row-sub">{{ v.folder }} · {{ resText(v.w, v.h) }}</span>
                  <span v-if="personNames(v)" class="row-persons">{{ personNames(v) }}</span>
                </span>
                <span class="row-side">
                  <span v-if="v.browserOk === false" class="row-warn" title="HEVC/异常编码，浏览器可能无法播放">⚠ 编码异常</span>
                  <span class="row-size">{{ sizeText(v.size) }}</span>
                </span>
              </button>
            </div>

            <footer v-if="sorted.length" class="lib-pager">
              <button class="pg-btn" type="button" :disabled="page <= 1" @click="page = 1" title="第一页">«</button>
              <button class="pg-btn" type="button" :disabled="page <= 1" @click="page--" title="上一页">‹</button>
              <template v-for="(p, i) in pageItems" :key="i">
                <span v-if="p === '…'" class="pg-gap">…</span>
                <button v-else class="pg-btn" type="button" :class="{ 'is-active': p === page }" @click="page = p">{{ p }}</button>
              </template>
              <button class="pg-btn" type="button" :disabled="page >= pageCount" @click="page++" title="下一页">›</button>
              <button class="pg-btn" type="button" :disabled="page >= pageCount" @click="page = pageCount" title="最后一页">»</button>
              <span class="pg-info">{{ page }} / {{ pageCount }} 页</span>
            </footer>
          </template>
        </div>
      </section>
    </div>
    <!-- 批量：加入播放列表 -->
    <el-dialog v-model="batchPlOpen" title="加入播放列表" width="380px" align-center>
      <div class="pl-pick-list">
        <button
          v-for="p in playlists"
          :key="p.id"
          class="pl-pick"
          type="button"
          :disabled="batchBusy"
          @click="addToBatchPlaylist(p)"
        >
          <span class="pl-name">{{ p.name }}</span>
          <span class="pl-count">{{ p.count != null ? p.count + ' 条' : '' }}</span>
        </button>
        <p v-if="!playlists.length" class="muted">还没有播放列表，先在下面建一个。</p>
      </div>
      <div class="pl-new">
        <input
          v-model="batchPlName"
          class="pl-input"
          type="text"
          maxlength="40"
          placeholder="新建播放列表名称"
          @keyup.enter="createAndAddBatchPlaylist"
        />
        <button
          class="lb-btn"
          type="button"
          :disabled="!batchPlName.trim() || batchBusy"
          @click="createAndAddBatchPlaylist"
        >
          {{ batchBusy ? '处理中…' : '新建并加入' }}
        </button>
      </div>
    </el-dialog>

    <!-- 批量：加标签 -->
    <el-dialog v-model="batchTagsOpen" title="批量加标签" width="520px" align-center>
      <div v-if="tagsLoading" class="muted">正在载入标签…</div>
      <div v-else class="batch-tags">
        <button
          v-for="t in allTags"
          :key="t.id"
          class="batch-tag"
          type="button"
          :class="{ 'is-on': batchTagIds.has(t.id) }"
          @click="toggleBatchTag(t.id)"
        >
          {{ t.name }}
        </button>
      </div>
      <p v-if="!tagsLoading && !allTags.length" class="muted">标签库为空。</p>
      <template #footer>
        <button class="lb-btn" type="button" @click="batchTagsOpen = false">取消</button>
        <button
          class="lb-btn lb-primary"
          type="button"
          :disabled="!batchTagIds.size || batchBusy"
          @click="applyBatchTags"
        >
          {{ batchBusy ? '处理中…' : '加到选中 ' + selected.size + ' 部' }}
        </button>
      </template>
    </el-dialog>

    <!-- 批量：评分 -->
    <el-dialog v-model="batchRateOpen" title="批量评分" width="360px" align-center>
      <div class="br-stars">
        <button
          v-for="n in 10"
          :key="n"
          class="br-star"
          :class="{ on: n * 10 <= batchRating }"
          type="button"
          :title="n * 10 + ' 分'"
          @click="batchRating = n * 10"
        >
          ★
        </button>
      </div>
      <input v-model.number="batchRating" class="br-slider" type="range" min="0" max="100" step="10" />
      <p class="muted">{{ batchRating > 0 ? batchRating + ' 分 / 100' : '0 = 清除评分' }}</p>
      <template #footer>
        <button class="lb-btn" type="button" @click="batchRateOpen = false">取消</button>
        <button class="lb-btn lb-primary" type="button" :disabled="batchBusy" @click="applyBatchRating">
          {{ batchBusy ? '处理中…' : '应用到选中 ' + selected.size + ' 部' }}
        </button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowRight, Close, Grid, List, Operation, Search, Select } from '@element-plus/icons-vue'
import VideoCard from '@/views/media/video/VideoCard.vue'
import SavedFiltersMenu from './SavedFiltersMenu.vue'
import {
  addFav,
  addPlaylistVideos,
  batchVideoMeta,
  createPlaylist,
  delFav,
  deleteFilter,
  getIndex,
  getPlaylist,
  getUser,
  listTags,
  listPlaylists,
  listFilters,
  saveFilter,
  videoThumbUrl
} from '@/composables/useMediaApi'

const route = useRoute()
const router = useRouter()

/* ------------------------------------------------------------ 数据 */
const loading = ref(true)
const loadError = ref('')
/** 索引里的作品（已去掉作品内部的分段） */
const items = ref([])
const totalCount = ref(0)
const ratingLabels = ref({})

const indexStats = ref({})

/* ------------------------------------------------------------ 最近观看（localStorage，与旧站同键） */
const RECENT_KEY = 'ms.recent'
const RECENT_CLOSED_KEY = 'ms.recentClosed'
const recentRaw = ref([])
const recentClosed = ref(false)
function readRecent() {
  try {
    recentClosed.value = localStorage.getItem(RECENT_CLOSED_KEY) === '1'
    const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    recentRaw.value = Array.isArray(arr) ? arr : []
  } catch (e) {
    recentRaw.value = []
  }
}
readRecent()
const recentItems = computed(() => {
  const byId = new Map(items.value.map((v) => [String(v.id), v]))
  const out = []
  for (const r of recentRaw.value) {
    if (!r || !r.id) continue
    const v = byId.get(String(r.id))
    if (!v) continue
    out.push({ id: v.id, title: v.title, poster: v.poster, dur: r.dur || v.dur || 0, pos: r.pos || 0 })
    if (out.length >= 10) break
  }
  return out
})
function recentPct(it) {
  return it.dur > 0 ? Math.min(100, (it.pos / it.dur) * 100) : 0
}
function dismissRecent() {
  recentClosed.value = true
  try { localStorage.setItem(RECENT_CLOSED_KEY, '1') } catch (e) { /* 忽略 */ }
}
async function clearRecent() {
  try {
    await ElMessageBox.confirm('清空「最近观看」后无法恢复，确定继续？', '清空最近观看', {
      type: 'warning',
      confirmButtonText: '清空',
      cancelButtonText: '取消'
    })
  } catch (e) {
    return
  }
  try { localStorage.removeItem(RECENT_KEY) } catch (e) { /* 忽略 */ }
  recentRaw.value = []
}


async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const data = await getIndex({ silent: false })
    const list = Array.isArray(data && data.videos) ? data.videos : []
    // 段（segSeq>0）不单独成卡：与 VideoPage 的 gridVideos 同一口径
    items.value = list.filter((v) => v && !v.segSeq)
    readRecent()
    totalCount.value = items.value.length
    indexStats.value = (data && data.stats) || {}
    const labels = {}
    for (const r of (data && data.ratings) || []) {
      if (r && r.value) labels[r.value] = r.label || r.value
    }
    ratingLabels.value = labels
    // 收藏：设备态/账号态的 favorites（读失败不影响列表）
    try {
      const user = await getUser({ silent: true })
      favs.clear()
      for (const f of (user && user.favorites) || []) {
        if (f && f.kind === 'video' && f.id) favs.add(String(f.id))
      }
    } catch (e) {
      // 收藏是增强项
    }
  } catch (e) {
    loadError.value = (e && (e.message || e.statusText)) || '网络异常'
  } finally {
    loading.value = false
  }
  await nextTick()
  restoreScroll()
}

/* 从详情页「工作室 / 标签」跳回来时带 query，落成对应筛选 */
function applyRouteFilters() {
  const q = (route && route.query) || {}
  const addTo = (key, val) => {
    const v = String(val == null ? '' : val).trim()
    if (v && !filters[key].includes(v)) filters[key].push(v)
  }
  addTo('studios', q.studio)
  addTo('tags', q.tag)
  addTo('persons', q.person)
  addTo('dirs', q.dir)
  if (q.pl && !filters.pl.length) filters.pl = [String(q.pl)]
  const sizes = q.size == null ? [] : Array.isArray(q.size) ? q.size : String(q.size).split(',')
  for (const s of sizes) {
    const v = String(s || '').trim()
    if (v && SIZE_ITEMS.some((it) => it.value === v) && filters.sizes.indexOf(v) < 0) filters.sizes.push(v)
  }
  if (String(q.unsafe || '') === '1' && filters.avail.indexOf('unsafe') < 0) filters.avail.push('unsafe')
}

onMounted(() => {
  applyRouteFilters()
  load()
  loadSavedFilters()
  loadPlaylists()
})

watch(
  () => route.query,
  () => {
    applyRouteFilters()
    page.value = 1
  },
  { deep: true }
)

/* ------------------------------------------------------------ 筛选 */
const query = ref('')
const filters = reactive({
  dirs: [],
  persons: [],
  studios: [],
  ratings: [],
  durs: [],
  ress: [],
  sizes: [],
  avail: [],
  tags: [],
  pl: []
})

/* 播放列表筛选：单选；条目 id 需要单独拉详情 */
const playlists = ref([])
const plLoading = ref(false)
const plIds = ref(null)

/* 多选批量（P2）：选择态 + 选中集合 + 弹窗 */
const selectMode = ref(false)
const selected = reactive(new Set())
const batchBusy = ref(false)
const selectedIds = computed(() => [...selected].map(String))
const batchPlOpen = ref(false)
const batchPlName = ref('')
const batchTagsOpen = ref(false)
const batchTagIds = reactive(new Set())
const allTags = ref([])
const tagsLoading = ref(false)
const batchRateOpen = ref(false)
const batchRating = ref(0)

function toggleSelectMode() {
  selectMode.value = !selectMode.value
  if (!selectMode.value) {
    selected.clear()
    lastSelectIdx = -1
  }
}
let lastSelectIdx = -1
function toggleSelect(id, shift) {
  const key = String(id)
  const list = paged.value
  const idx = list.findIndex((v) => String(v.id) === key)
  if (shift && lastSelectIdx >= 0 && idx >= 0) {
    const lo = Math.min(lastSelectIdx, idx)
    const hi = Math.max(lastSelectIdx, idx)
    for (let i = lo; i <= hi; i++) selected.add(String(list[i].id))
    lastSelectIdx = idx
    return
  }
  if (selected.has(key)) selected.delete(key)
  else selected.add(key)
  lastSelectIdx = idx
}
function selectAllFiltered() {
  for (const v of filtered.value.slice(0, 500)) selected.add(String(v.id))
}
function clearSelection() {
  selected.clear()
  lastSelectIdx = -1
}
function exitSelect() {
  selectMode.value = false
  selected.clear()
  lastSelectIdx = -1
}

const DUR_ITEMS = [
  { value: 'lt1', label: '1 分钟以内' },
  { value: '1-5', label: '1–5 分钟' },
  { value: '5-15', label: '5–15 分钟' },
  { value: '15-60', label: '15–60 分钟' },
  { value: 'gt60', label: '60 分钟以上' }
]
const RES_ITEMS = [
  { value: '4k', label: '4K（≥3840）' },
  { value: '2k', label: '2K（≥2560）' },
  { value: '1080', label: '1080p' },
  { value: '720', label: '720p' },
  { value: 'low', label: '低于 720p / 未知' }
]
/* 键与旧站 SIZE_BUCKETS 一致，保存筛选可互通 */
const SIZE_ITEMS = [
  { value: 'lt100m', label: '<100MB', max: 100 * 1024 * 1024 },
  { value: '100m-1g', label: '100MB–1GB', max: 1024 * 1024 * 1024 },
  { value: 'gt1g', label: '>1GB', max: Infinity }
]

function durBucket(dur) {
  if (dur == null || !isFinite(dur) || dur <= 0) return ''
  if (dur < 60) return 'lt1'
  if (dur < 300) return '1-5'
  if (dur < 900) return '5-15'
  if (dur < 3600) return '15-60'
  return 'gt60'
}
function resBucket(w) {
  if (!w) return 'low'
  if (w >= 3840) return '4k'
  if (w >= 2560) return '2k'
  if (w >= 1920) return '1080'
  if (w >= 1280) return '720'
  return 'low'
}
function sizeBucket(bytes) {
  const n = Number(bytes) || 0
  for (const b of SIZE_ITEMS) if (n < b.max) return b.value
  return 'gt1g'
}

/** 统计某字段取值出现次数，输出 [{value,label,count}]（count 降序） */
function tally(list, pick, labelOf) {
  const map = new Map()
  for (const v of list) {
    for (const val of pick(v) || []) {
      if (val == null || val === '') continue
      map.set(val, (map.get(val) || 0) + 1)
    }
  }
  return [...map.entries()]
    .map(([value, count]) => ({ value: String(value), label: labelOf ? labelOf(value) : String(value), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-Hans-CN'))
}

const secDirs = computed(() => tally(items.value, (v) => [v.folder]))
const secPersons = computed(() => tally(items.value, (v) => (v.persons || []).map((p) => (p && p.name) || p)).slice(0, 40))
const secStudios = computed(() => tally(items.value, (v) => studioNames(v)).slice(0, 40))
const secRatings = computed(() => tally(items.value, (v) => [v.contentRating || 'general'], (val) => ratingLabels.value[val] || val))
const secDurs = computed(() =>
  DUR_ITEMS.map((it) => ({ ...it, count: items.value.filter((v) => durBucket(v.dur) === it.value).length })).filter((it) => it.count)
)
const secRess = computed(() =>
  RES_ITEMS.map((it) => ({ ...it, count: items.value.filter((v) => resBucket(v.w) === it.value).length })).filter((it) => it.count)
)
const secSizes = computed(() =>
  SIZE_ITEMS.map((it) => ({ ...it, count: items.value.filter((v) => sizeBucket(v.size) === it.value).length })).filter((it) => it.count)
)
const secAvail = computed(() => {
  const n = items.value.filter((v) => v.browserOk === false).length
  return n ? [{ value: 'unsafe', label: '可能无法播放', count: n }] : []
})
const secTags = computed(() => tally(items.value, (v) => (v.tags || []).map((t) => (Array.isArray(t) ? t[1] : t))).slice(0, 40))
const secPlaylists = computed(() =>
  playlists.value.map((p) => ({ value: String(p.id), label: p.name || String(p.id), count: Number(p.count) || 0 }))
)

const sections = computed(() => [
  { key: 'dirs', title: '目录', items: secDirs.value },
  { key: 'persons', title: '人物', items: secPersons.value },
  { key: 'studios', title: '工作室', items: secStudios.value },
  { key: 'ratings', title: '分级', items: secRatings.value },
  { key: 'durs', title: '时长', items: secDurs.value },
  { key: 'ress', title: '分辨率', items: secRess.value },
  { key: 'sizes', title: '体积', items: secSizes.value },
  { key: 'avail', title: '可播性', items: secAvail.value },
  { key: 'pl', title: '播放列表', items: secPlaylists.value },
  { key: 'tags', title: '标签', items: secTags.value }
])

const openMap = reactive({ dirs: true, persons: true, studios: false, ratings: false, durs: false, ress: false, sizes: false, avail: false, tags: false, pl: false })
function toggleSection(key) {
  openMap[key] = !openMap[key]
}

function toggleFilter(key, value) {
  // 播放列表是单选：再点一次取消
  if (key === 'pl') {
    filters.pl = filters.pl[0] === value ? [] : [value]
    return
  }
  const arr = filters[key]
  const i = arr.indexOf(value)
  if (i >= 0) arr.splice(i, 1)
  else arr.push(value)
}

const activeCount = computed(() => Object.keys(filters).reduce((n, k) => n + filters[k].length, 0))

function clearAll() {
  for (const k of Object.keys(filters)) filters[k].splice(0)
  plIds.value = null
  query.value = ''
}

/* ------------------------------------------------------------ 批量动作 */
async function batchFav() {
  if (!selectedIds.value.length || batchBusy.value) return
  batchBusy.value = true
  let ok = 0
  for (const id of selectedIds.value) {
    try {
      await addFav({ kind: 'video', id })
      favs.add(id)
      ok++
    } catch (e) {
      /* 单条失败不阻断其余 */
    }
  }
  batchBusy.value = false
  if (!ok) ElMessage.error('收藏失败，请稍后重试')
  else ElMessage.success('已收藏 ' + ok + ' 部')
}

function openBatchPlaylist() {
  batchPlName.value = ''
  batchPlOpen.value = true
  if (!playlists.value.length) loadPlaylists()
}

async function addToBatchPlaylist(p) {
  if (!p || batchBusy.value) return
  batchBusy.value = true
  try {
    await addPlaylistVideos(p.id, selectedIds.value)
    ElMessage.success('已加入《' + p.name + '》' + selectedIds.value.length + ' 部')
    batchPlOpen.value = false
    await loadPlaylists()
  } catch (e) {
    ElMessage.error('加入失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    batchBusy.value = false
  }
}

async function createAndAddBatchPlaylist() {
  const name = batchPlName.value.trim()
  if (!name || batchBusy.value) return
  batchBusy.value = true
  try {
    const res = await createPlaylist({ name })
    await addPlaylistVideos(res.id, selectedIds.value)
    ElMessage.success('已新建《' + name + '》并加入 ' + selectedIds.value.length + ' 部')
    batchPlOpen.value = false
    await loadPlaylists()
  } catch (e) {
    ElMessage.error('新建失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    batchBusy.value = false
  }
}

function openBatchTags() {
  batchTagIds.clear()
  batchTagsOpen.value = true
  if (allTags.value.length || tagsLoading.value) return
  tagsLoading.value = true
  listTags({ silent: true })
    .then((res) => {
      allTags.value = Array.isArray(res) ? res : []
    })
    .catch(() => {
      allTags.value = []
    })
    .finally(() => {
      tagsLoading.value = false
    })
}

function toggleBatchTag(id) {
  if (batchTagIds.has(id)) batchTagIds.delete(id)
  else batchTagIds.add(id)
}

async function applyBatchTags() {
  if (!batchTagIds.size || batchBusy.value) return
  batchBusy.value = true
  try {
    await batchVideoMeta({ ids: selectedIds.value, addTagIds: [...batchTagIds].map(Number) })
    ElMessage.success('已为 ' + selectedIds.value.length + ' 部加标签')
    batchTagsOpen.value = false
    await load()
  } catch (e) {
    ElMessage.error('加标签失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    batchBusy.value = false
  }
}

function openBatchRating() {
  batchRating.value = 0
  batchRateOpen.value = true
}

async function applyBatchRating() {
  if (batchBusy.value) return
  batchBusy.value = true
  try {
    await batchVideoMeta({ ids: selectedIds.value, rating: Number(batchRating.value) || 0 })
    ElMessage.success('已设置 ' + selectedIds.value.length + ' 部评分')
    batchRateOpen.value = false
    await load()
  } catch (e) {
    ElMessage.error('评分失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    batchBusy.value = false
  }
}
/* ------------------------------------------------- 保存的筛选（v2） */
const savedItems = ref([])
const savedLoading = ref(false)
const savedErr = ref('')

/** 当前筛选 → 可存储的 params（键名与旧站一致：q/studios/ratings/durs/ress/sort） */
function currentParams() {
  const out = {}
  if (query.value.trim()) out.q = query.value.trim()
  for (const k of ['dirs', 'persons', 'studios', 'ratings', 'durs', 'ress', 'sizes', 'tags']) {
    if (filters[k].length) out[k] = filters[k].slice()
  }
  if (filters.avail.indexOf('unsafe') >= 0) out.unsafe = true
  if (sort.value && sort.value !== 'added') out.sort = sort.value
  return out
}

/** 默认名：搜索词 + 每组第一个条件，最多 3 段 */
const suggestSavedName = computed(() => {
  const parts = []
  if (query.value.trim()) parts.push(query.value.trim())
  for (const k of ['dirs', 'persons', 'studios', 'ratings', 'durs', 'ress', 'sizes', 'tags']) {
    if (!filters[k].length) continue
    const v = filters[k][0]
    if (k === 'durs') parts.push((DUR_ITEMS.find((d) => d.value === v) || {}).label || v)
    else if (k === 'ress') parts.push((RES_ITEMS.find((d) => d.value === v) || {}).label || v)
    else if (k === 'sizes') parts.push((SIZE_ITEMS.find((d) => d.value === v) || {}).label || v)
    else if (k === 'ratings') parts.push(ratingLabels.value[v] || v)
    else parts.push(v)
    if (parts.length >= 3) break
  }
  if (filters.avail.indexOf('unsafe') >= 0) parts.push('可能无法播放')
  return parts.length ? parts.join(' · ') : '全部作品'
})

function loadPlaylists() {
  return listPlaylists({ silent: true })
    .then((res) => {
      playlists.value = Array.isArray(res) ? res : []
    })
    .catch(() => {
      playlists.value = []
    })
}

/** 选中播放列表后按 id 拉条目，过滤只认这些 id */
async function loadPlaylistVideos(id) {
  plIds.value = null
  if (!id) return
  plLoading.value = true
  try {
    const d = await getPlaylist(id, { silent: true })
    const rows = (d && (d.videos || d.items || d.videoIds || d.ids)) || []
    // 详情条目是 {videoId,title,dur,seq}；老形状可能直接给 id 字符串
    const idOf = (x) => String(x && typeof x === 'object' ? (x.videoId != null ? x.videoId : x.id) : x)
    const set = new Set(rows.map(idOf))
    if (String(filters.pl[0] || '') === String(id)) plIds.value = set
  } catch (e) {
    if (String(filters.pl[0] || '') === String(id)) plIds.value = new Set()
  } finally {
    plLoading.value = false
  }
}

watch(
  () => filters.pl.slice(),
  (v) => loadPlaylistVideos(v[0] || ''),
  { deep: true }
)

function loadSavedFilters() {
  savedLoading.value = true
  return listFilters({ silent: true })
    .then((res) => {
      savedItems.value = Array.isArray(res) ? res : []
      savedErr.value = ''
    })
    .catch(() => {
      savedItems.value = []
      savedErr.value = '保存筛选暂不可用'
    })
    .finally(() => {
      savedLoading.value = false
    })
}

function applySavedFilter(item) {
  const p = (item && item.params) || {}
  clearAll()
  const known = { dirs: true, persons: true, studios: true, ratings: true, durs: true, ress: true, sizes: true, tags: true }
  for (const k of Object.keys(known)) {
    const arr = Array.isArray(p[k]) ? p[k].map(String) : []
    if (!arr.length) continue
    if (k === 'durs') filters[k].push(...arr.filter((v) => DUR_ITEMS.some((d) => d.value === v)))
    else if (k === 'ress') filters[k].push(...arr.filter((v) => RES_ITEMS.some((d) => d.value === v)))
    else if (k === 'sizes') filters[k].push(...arr.filter((v) => SIZE_ITEMS.some((d) => d.value === v)))
    else if (k === 'ratings') filters[k].push(...arr.filter((v) => !ratingLabels.value || ratingLabels.value[v]))
    else filters[k].push(...arr)
  }
  if (p.unsafe) filters.avail.push('unsafe')
  query.value = String(p.q || '')
  if (p.sort && SORTS.some((x) => x.value === p.sort)) sort.value = p.sort
  page.value = 1
  const legacy = ['cats', 'facets'].some((k) => p[k] != null && (Array.isArray(p[k]) ? p[k].length : true))
  ElMessage.success(legacy ? '已应用（旧版的部分条件 v2 暂不支持）' : '已应用筛选「' + (item.name || '') + '」')
}

async function saveCurrentFilter(name) {
  const params = currentParams()
  try {
    await saveFilter({ name, params }, { silent: true })
    ElMessage.success('已保存筛选「' + name + '」')
    await loadSavedFilters()
  } catch (e) {
    ElMessage.error('保存失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  }
}

async function removeSavedFilter(item) {
  try {
    await deleteFilter(item.id, { silent: true })
    ElMessage.success('已删除「' + (item.name || '') + '」')
    await loadSavedFilters()
  } catch (e) {
    ElMessage.error('删除失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  }
}

const SECTION_TITLES = { dirs: '目录', persons: '人物', studios: '工作室', ratings: '分级', durs: '时长', ress: '分辨率', sizes: '体积', avail: '可播性', pl: '播放列表', tags: '标签' }
function labelOfValue(key, value) {
  if (key === 'durs') return (DUR_ITEMS.find((d) => d.value === value) || {}).label || value
  if (key === 'ress') return (RES_ITEMS.find((d) => d.value === value) || {}).label || value
  if (key === 'sizes') return (SIZE_ITEMS.find((d) => d.value === value) || {}).label || value
  if (key === 'avail') return value === 'unsafe' ? '可能无法播放' : value
  if (key === 'pl') return (playlists.value.find((p) => String(p.id) === String(value)) || {}).name || value
  if (key === 'ratings') return ratingLabels.value[value] || value
  return value
}
const chips = computed(() => {
  const out = []
  for (const key of Object.keys(filters)) {
    for (const value of filters[key]) {
      out.push({ key, value, group: SECTION_TITLES[key] || key, label: labelOfValue(key, value) })
    }
  }
  return out
})
function removeChip(c) {
  const arr = filters[c.key]
  const i = arr.indexOf(c.value)
  if (i >= 0) arr.splice(i, 1)
}

/* ------------------------------------------------------------ 匹配 / 排序 */
function studioNames(v) {
  return (v.studios || []).map((s) => (s && s.name) || s).filter(Boolean)
}
function videoStudios(v) {
  return studioNames(v)
}
function videoTags(v) {
  return (v.tags || []).map((t) => (Array.isArray(t) ? { name: t[1] } : t)).filter((t) => t && t.name)
}
function personNames(v) {
  return (v.persons || []).map((p) => (p && p.name) || p).filter(Boolean).join(' · ')
}

function matchSearch(v, needle) {
  if (!needle) return true
  if (v.title && String(v.title).toLowerCase().indexOf(needle) >= 0) return true
  if (v.folder && String(v.folder).toLowerCase().indexOf(needle) >= 0) return true
  for (const p of v.persons || []) {
    const n = (p && p.name) || p
    if (n && String(n).toLowerCase().indexOf(needle) >= 0) return true
  }
  for (const s of studioNames(v)) if (String(s).toLowerCase().indexOf(needle) >= 0) return true
  for (const t of v.tags || []) {
    const n = Array.isArray(t) ? t[1] : t
    if (n && String(n).toLowerCase().indexOf(needle) >= 0) return true
  }
  return false
}

function pass(arr, value) {
  return !arr.length || arr.indexOf(value) >= 0
}

const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return items.value.filter((v) => {
    if (!pass(filters.dirs, v.folder)) return false
    if (!pass(filters.ratings, v.contentRating || 'general')) return false
    if (!pass(filters.durs, durBucket(v.dur))) return false
    if (!pass(filters.ress, resBucket(v.w))) return false
    if (!pass(filters.sizes, sizeBucket(v.size))) return false
    if (filters.avail.indexOf('unsafe') >= 0 && v.browserOk !== false) return false
    if (filters.pl.length) {
      if (!plIds.value) return false
      if (!plIds.value.has(String(v.id))) return false
    }
    if (filters.persons.length) {
      const own = (v.persons || []).map((p) => (p && p.name) || p)
      if (!own.some((n) => filters.persons.indexOf(n) >= 0)) return false
    }
    if (filters.studios.length) {
      const own = studioNames(v)
      if (!own.some((n) => filters.studios.indexOf(n) >= 0)) return false
    }
    if (filters.tags.length) {
      const own = (v.tags || []).map((t) => (Array.isArray(t) ? t[1] : t))
      if (!own.some((n) => filters.tags.indexOf(n) >= 0)) return false
    }
    return matchSearch(v, needle)
  })
})

const SORTS = [
  { value: 'added', label: '最近添加' },
  { value: 'title', label: '标题 A–Z' },
  { value: 'dur-desc', label: '时长：长 → 短' },
  { value: 'size-desc', label: '体积：大 → 小' },
  { value: 'res-desc', label: '分辨率：高 → 低' },
  { value: 'random', label: '随机' }
]
const sort = ref('added')
let randomRank = new Map()

function reshuffle() {
  const ids = items.value.map((v) => v.id)
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = ids[i]
    ids[i] = ids[j]
    ids[j] = t
  }
  randomRank = new Map(ids.map((id, i) => [id, i]))
}
watch(sort, (v) => {
  if (v === 'random') reshuffle()
})

function resPixels(v) {
  return v.w > 0 && v.h > 0 ? v.w * v.h : -1
}

const sorted = computed(() => {
  const list = filtered.value.slice()
  switch (sort.value) {
    case 'title':
      return list.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'zh-Hans-CN'))
    case 'dur-desc':
      return list.sort((a, b) => (b.dur || 0) - (a.dur || 0))
    case 'size-desc':
      return list.sort((a, b) => (b.size || 0) - (a.size || 0))
    case 'res-desc':
      return list.sort((a, b) => resPixels(b) - resPixels(a))
    case 'random': {
      const rank = randomRank
      return list.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
    }
    default:
      return list
  }
})

/* ------------------------------------------------------------ 分页 */
const PAGE_SIZES = [24, 40, 60, 100]
const page = ref(1)
const pageSize = ref(24)
const pageCount = computed(() => Math.max(1, Math.ceil(sorted.value.length / pageSize.value)))
const paged = computed(() => sorted.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))

watch([filters, query, sort, pageSize], () => { page.value = 1 }, { deep: true })
watch(pageCount, (n) => { if (page.value > n) page.value = n })

const pageItems = computed(() => {
  const total = pageCount.value
  const cur = page.value
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const nums = new Set([1, total, cur - 1, cur, cur + 1])
  const list = [...nums].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b)
  const out = []
  for (let i = 0; i < list.length; i++) {
    if (i && list[i] - list[i - 1] > 1) out.push('…')
    out.push(list[i])
  }
  return out
})

/* ------------------------------------------------------------ 视图 / 缩放 */
const view = ref('grid')
const zoom = ref(1)
const ZOOM_LABELS = ['小', '标准', '大', '特大']
const gridStyle = computed(() => ({ '--cmin': ['170px', '200px', '236px', '280px'][zoom.value] }))

/* ------------------------------------------------------------ 卡片工具 */
const favs = reactive(new Set())
const favBusy = reactive(new Set())
async function toggleFav(video) {
  if (!video) return
  const id = String(video.id)
  if (favBusy.has(id)) return
  const had = favs.has(id)
  if (had) favs.delete(id)
  else favs.add(id)
  favBusy.add(id)
  try {
    if (had) await delFav({ kind: 'video', id })
    else await addFav({ kind: 'video', id })
  } catch (e) {
    if (had) favs.add(id)
    else favs.delete(id)
    ElMessage.error('收藏失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    favBusy.delete(id)
  }
}

function thumbUrl(v) {
  return videoThumbUrl(v.id, v.poster)
}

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

/* ------------------------------------------------------------ 跳转 / 滚动恢复 */
const contentEl = ref(null)
const SCROLL_KEY = 'v2-library-scroll'

function saveScroll() {
  try {
    if (contentEl.value) sessionStorage.setItem(SCROLL_KEY, String(contentEl.value.scrollTop || 0))
  } catch (e) { /* 隐私模式忽略 */ }
}
let scrollTick = 0
function onScrollSave() {
  if (scrollTick) return
  scrollTick = requestAnimationFrame(() => {
    scrollTick = 0
    saveScroll()
  })
}

function restoreScroll() {
  if (!route.query || route.query.restore !== '1') return
  let top = 0
  try { top = Number(sessionStorage.getItem(SCROLL_KEY) || 0) } catch (e) { top = 0 }
  if (top && contentEl.value) contentEl.value.scrollTop = top
}

function openVideo(id) {
  saveScroll()
  // 把当前这批（筛选 + 排序后的）顺序交给详情页：上一条/下一条、播完连播都按这个队列走。
  // 用 sessionStorage 而不是 query：队列可能几百个 id，放 URL 会被长度和刷新体验拖累。
  try {
    const ids = sorted.value.map((v) => String(v.id))
    const at = ids.indexOf(String(id))
    sessionStorage.setItem('v2.queue', JSON.stringify({ ids, at: at < 0 ? 0 : at, ts: Date.now() }))
  } catch (e) {
    /* 隐私模式等写不进去时退化为「无队列」，不影响打开 */
  }
  router.push('/v2/videos/' + encodeURIComponent(String(id)))
}
function openPerson(id) {
  if (id == null) return
  router.push('/media/person/' + encodeURIComponent(String(id)))
}

let wasDeactivated = false
onDeactivated(() => {
  wasDeactivated = true
})
onActivated(() => {
  if (!wasDeactivated) return
  wasDeactivated = false
  readRecent()
  nextTick(() => {
    let top = 0
    try { top = Number(sessionStorage.getItem(SCROLL_KEY) || 0) } catch (e) { top = 0 }
    if (top && contentEl.value) contentEl.value.scrollTop = top
  })
})
onBeforeUnmount(saveScroll)

/* ------------------------------------------------------------ 侧栏自适应 */
const sideOpen = ref(typeof window === 'undefined' ? true : window.innerWidth >= 900)
</script>

<style scoped lang="scss">

.lib-page {
  height: 100%;
  min-height: 0;
  color: var(--fg);
  background: var(--bg);
}

.lib-body {
  display: flex;
  height: 100%;
  min-height: 0;
}

/* ---------------- 左侧筛选栏 ---------------- */
.lib-side {
  flex: 0 0 var(--m-layout-side);
  width: var(--m-layout-side);
  height: 100%;
  overflow-y: auto;
  padding: var(--m-space-3) var(--m-space-3) var(--m-space-6);
  border-right: 1px solid var(--line);
  background: var(--bg-2);
  transition: width 0.16s ease, flex-basis 0.16s ease, padding 0.16s ease;
  scrollbar-width: thin;
}
.lib-side.is-closed {
  width: 0;
  flex-basis: 0;
  padding: 0;
  overflow: hidden;
  border-right: 0;
}

.side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--m-space-1) var(--m-space-3);
}
.side-title {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.4px;
}
.side-clear {
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 12px;
  cursor: pointer;
  padding: 2px var(--m-space-1);
}
.side-clear:disabled { color: var(--fg-dim); cursor: default; }

.side-sec { border-top: 1px solid var(--line); }
.side-sec-head {
  display: flex;
  align-items: center;
  width: 100%;
  gap: var(--m-space-2);
  padding: var(--m-space-3) var(--m-space-1);
  border: 0;
  background: transparent;
  color: var(--fg);
  font-size: 13px;
  cursor: pointer;
  text-align: left;
}
.side-sec-head:hover { color: var(--accent); }
.side-sec-name { flex: 1 1 auto; }
.side-badge {
  min-width: 18px;
  padding: 0 var(--m-space-1);
  height: 17px;
  line-height: 17px;
  border-radius: var(--m-radius-sm);
  background: var(--accent);
  color: var(--accent-on);
  font-size: 11px;
  text-align: center;
}
.side-arrow { color: var(--fg-dim); transition: transform 0.15s ease; }
.side-arrow.is-open { transform: rotate(90deg); }

.side-sec-body { padding: 0 2px var(--m-space-2); }
.side-item {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  padding: var(--m-space-1) var(--m-space-1);
  border-radius: var(--m-radius-sm);
  cursor: pointer;
  font-size: 12.5px;
  color: var(--fg);
}
.side-item:hover { background: var(--bg-3); }
.side-item input {
  appearance: none;
  width: 13px;
  height: 13px;
  flex: 0 0 auto;
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-xs);
  background: transparent;
  cursor: pointer;
  position: relative;
}
.side-item input:checked {
  background: var(--accent);
  border-color: var(--accent);
}
.side-item input:checked::after {
  content: '';
  position: absolute;
  left: 3.4px;
  top: 1px;
  width: 3.6px;
  height: 7px;
  border: solid var(--accent-on);
  border-width: 0 1.6px 1.6px 0;
  transform: rotate(42deg);
}
.side-item-label {
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.side-item-count {
  flex: 0 0 auto;
  font-size: 11px;
  color: var(--fg-dim);
  font-variant-numeric: tabular-nums;
}
.side-empty { margin: var(--m-space-1); font-size: 12px; color: var(--fg-dim); }
.side-hint {
  margin: var(--m-space-4) var(--m-space-1) 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--fg-dim);
}

/* ---------------- 右侧 ---------------- */
.lib-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.lib-toolbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  flex-wrap: wrap;
  padding: var(--m-space-3) var(--m-space-4);
  border-bottom: 1px solid var(--line);
  background: var(--bg-2);
}

.tb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--fg-dim);
  cursor: pointer;
}
.tb-btn:hover { color: var(--fg); border-color: var(--line-2); }
.tb-btn.is-active { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }

.tb-search {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  width: min(320px, 34vw);
  height: 30px;
  padding: 0 var(--m-space-2);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  color: var(--fg-dim);
  background: var(--bg);
}
.tb-search:focus-within { border-color: var(--accent); }
.tb-search input {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--fg);
  font-size: 13px;
}
.tb-search input::placeholder { color: var(--fg-dim); }
.tb-search-clear {
  border: 0;
  background: transparent;
  color: var(--fg-dim);
  cursor: pointer;
  display: inline-flex;
  padding: 2px;
}

.tb-spacer { flex: 1 1 auto; }

.tb-select {
  height: 30px;
  padding: 0 var(--m-space-2);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg);
  color: var(--fg);
  font-size: 12.5px;
  outline: 0;
  cursor: pointer;
}
.tb-select:focus { border-color: var(--accent); }
.tb-select--num { width: 88px; }

.tb-view {
  display: inline-flex;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  overflow: hidden;
}
.tb-view button {
  width: 30px;
  height: 28px;
  border: 0;
  background: transparent;
  color: var(--fg-dim);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.tb-view button + button { border-left: 1px solid var(--line); }
.tb-view button.is-active { color: var(--accent); background: var(--accent-soft); }

.tb-zoom {
  width: 72px;
  accent-color: var(--accent);
  cursor: pointer;
}

/* 批量操作条 */
.lib-batch {
  position: sticky;
  top: 0;
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--m-space-2);
  margin: var(--m-space-2) 0;
  padding: var(--m-space-2) var(--m-space-3);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-md);
  background: var(--bg-2);
}
.lb-count { font-size: 12.5px; color: var(--fg-dim); }
.lb-count b { color: var(--accent); }
.lb-btn {
  height: 28px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-3);
  color: var(--fg);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.lb-btn:disabled { opacity: 0.45; cursor: default; }
.lb-btn:hover:not(:disabled) { border-color: var(--accent); }
.lb-ghost { background: transparent; color: var(--fg-dim); }
.lb-primary { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
.lb-sep { width: 1px; height: 18px; background: var(--line); }
.lb-busy { font-size: 12px; color: var(--fg-dim); }

.batch-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--m-space-2);
  max-height: 320px;
  overflow-y: auto;
}
.batch-tag {
  height: 26px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-pill);
  background: var(--bg-2);
  color: var(--fg);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.batch-tag.is-on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
.br-stars { display: flex; gap: 2px; margin-bottom: var(--m-space-2); }
.br-star {
  width: 26px;
  height: 26px;
  border: 0;
  background: transparent;
  color: var(--line-2);
  font-size: 18px;
  cursor: pointer;
}
.br-star.on { color: var(--warn); }
.br-slider { width: 100%; accent-color: var(--accent); }

/* 已选条件 chips */
.lib-chips {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  gap: var(--m-space-2);
  padding: var(--m-space-2) var(--m-space-4);
  border-bottom: 1px solid var(--line);
  background: var(--bg);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-1);
  height: 24px;
  padding: 0 var(--m-space-2);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  font-size: 12px;
  cursor: pointer;
}
.chip:hover { border-color: var(--accent); color: var(--accent); }
.chip-name { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip-clear { color: var(--fg-dim); }

.lib-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: var(--m-space-3) var(--m-space-4) var(--m-space-6);
  scrollbar-width: thin;
}

.lib-recent { margin: 0 0 var(--m-space-4); }
.lr-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--m-space-2); }
.lr-title { font-size: 12px; color: var(--fg-dim); letter-spacing: 0.06em; }
.lr-actions { display: flex; align-items: center; gap: var(--m-space-2); }
.lr-link, .lr-close { padding: 0; border: 0; background: transparent; color: var(--fg-dim); font: inherit; font-size: 12px; cursor: pointer; }
.lr-close { font-size: 15px; line-height: 1; }
.lr-strip { display: flex; gap: var(--m-space-2); overflow-x: auto; padding-bottom: var(--m-space-1); }
.lr-card { flex: 0 0 148px; width: 148px; padding: 0; border: 0; background: transparent; color: var(--fg); text-align: left; cursor: pointer; }
.lr-thumb { position: relative; display: block; aspect-ratio: 16 / 9; border-radius: var(--m-radius-sm); overflow: hidden; background: var(--bg-3); }
.lr-thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.lr-prog { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--accent); }
.lr-badge { position: absolute; right: 4px; bottom: 4px; padding: 0 4px; border-radius: 3px; background: rgba(0, 0, 0, 0.62); color: #fff; font-size: 10px; line-height: 15px; }
.lr-name { display: block; margin-top: 4px; overflow: hidden; font-size: 12px; white-space: nowrap; text-overflow: ellipsis; }

.lib-count {
  margin: 2px 2px var(--m-space-3);
  font-size: 12.5px;
  color: var(--fg-dim);
}
.lib-count b { color: var(--fg); font-size: 13px; }
.lib-count-more { margin-left: var(--m-space-1); }

.lib-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--cmin, 200px), 1fr));
  gap: var(--m-space-3);
  align-items: start;
}
/* 原型里不显示卡片上的「无标签」占位：网格密度高时这一行噪音太大 */
.lib-grid :deep([data-testid='card-tag-none']) { display: none; }
/* 网格用 cover 铺满 16:10 封面框（旧站是 contain 留黑边）：
   媒体库以竖屏为主，contain 会让每张卡只剩中间一条窄图；cover 更接近 Stash 的网格观感 */
.lib-grid :deep(.thumb img) { object-fit: cover; }

.lib-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  overflow: hidden;
}
.lib-row {
  display: flex;
  align-items: center;
  gap: var(--m-space-3);
  width: 100%;
  padding: var(--m-space-2) var(--m-space-3);
  border: 0;
  border-bottom: 1px solid var(--line);
  background: var(--bg-2);
  color: var(--fg);
  text-align: left;
  cursor: pointer;
}
.lib-row:last-child { border-bottom: 0; }
.lib-row:hover { background: var(--bg-3); }
.row-thumb {
  position: relative;
  flex: 0 0 132px;
  width: 132px;
  aspect-ratio: 16 / 9;
  border-radius: var(--m-radius-sm);
  overflow: hidden;
  background: var(--bg);
}
.row-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.row-badge {
  position: absolute;
  right: 4px;
  bottom: 4px;
  padding: 0 var(--m-space-1);
  border-radius: var(--m-radius-xs);
  background: rgba(0, 0, 0, 0.72);
  color: #fff;
  font-size: 11px;
  line-height: 17px;
}
.row-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.row-title { font-size: 13.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-sub { font-size: 12px; color: var(--fg-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-persons { font-size: 12px; color: var(--fg-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-side { flex: 0 0 auto; display: flex; flex-direction: column; align-items: flex-end; gap: var(--m-space-1); }
.row-size { font-size: 12px; color: var(--fg-dim); font-variant-numeric: tabular-nums; }
.row-warn { font-size: 11px; color: var(--warn); }

/* 空 / 加载 / 错误 */
.lib-state,
.lib-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--m-space-2);
  min-height: 220px;
  color: var(--fg-dim);
  font-size: 13px;
}
.lib-empty-title { margin: 0; font-size: 15px; color: var(--fg); }
.lib-empty-sub { margin: 0; font-size: 12.5px; }
.lib-empty { min-height: 260px; }
.lib-retry {
  height: 30px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--accent);
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--accent);
  cursor: pointer;
  font-size: 12.5px;
}
.lib-retry:hover { background: var(--accent-soft); }
.lib-spinner {
  width: 16px;
  height: 16px;
  border: 2px solid var(--line-2);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: lib-spin 0.8s linear infinite;
}
@keyframes lib-spin { to { transform: rotate(360deg); } }

/* 分页 */
.lib-pager {
  display: flex;
  align-items: center;
  gap: var(--m-space-1);
  padding: var(--m-space-5) 2px var(--m-space-2);
  flex-wrap: wrap;
}
.pg-btn {
  min-width: 28px;
  height: 28px;
  padding: 0 var(--m-space-2);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--fg);
  font-size: 12.5px;
  cursor: pointer;
}
.pg-btn:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.pg-btn:disabled { opacity: 0.4; cursor: default; }
.pg-btn.is-active { background: var(--accent); border-color: var(--accent); color: var(--accent-on); }
.pg-gap { padding: 0 var(--m-space-1); color: var(--fg-dim); }
.pg-info { margin-left: var(--m-space-2); font-size: 12px; color: var(--fg-dim); }

/* 窄屏：筛选栏浮层化 */
@media (max-width: 899px) {
  .lib-side {
    position: fixed;
    left: 0;
    top: var(--m-layout-head);
    bottom: 0;
    z-index: 30;
    box-shadow: var(--qt-shadow-pop);
  }
  .lib-side.is-closed { transform: translateX(-100%); width: var(--m-layout-side); flex-basis: var(--m-layout-side); padding: var(--m-space-3) var(--m-space-3) var(--m-space-6); }
  .tb-search { width: 100%; order: -1; }
  .tb-spacer { display: none; }
}
</style>
