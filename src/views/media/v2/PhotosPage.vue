<!--
  PhotosPage.vue —— 媒体库 v2 · 图片站列表（原型）
  布局与视频库一致：顶部 MediaShell + 左侧筛选栏（人物 / 目录 / 分级）+ 统一工具栏 + 相册网格 + 分页。
  视觉沿用本站：mediaTheme 变量、圆角与配色、封面色调；数据仍走 GET /api/media/index（albums/people）。
  本版只读：不接灯箱、批量、编辑；点相册进 /v2/photos/:id 的只读相册页。
-->
<template>
  <div class="media-scope photos-page">
    <div class="ph-body">
      <!-- ================= 左侧筛选栏 ================= -->
      <aside class="ph-side" :class="{ 'is-closed': !sideOpen }" aria-label="筛选">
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
      <section ref="contentEl" class="ph-main" @scroll="onScroll">
        <div class="ph-toolbar">
          <button
            class="tb-icon"
            type="button"
            :title="sideOpen ? '收起筛选' : '展开筛选'"
            :aria-pressed="sideOpen"
            @click="sideOpen = !sideOpen"
          >
            <el-icon :size="16"><Operation /></el-icon>
          </button>

          <label class="tb-search">
            <el-icon :size="15"><Search /></el-icon>
            <input v-model="query" type="text" placeholder="搜索相册、人物、目录…" aria-label="搜索" />
            <button v-if="query" class="tb-search-clear" type="button" aria-label="清空搜索" @click="query = ''">
              <el-icon :size="12"><Close /></el-icon>
            </button>
          </label>

          <span class="tb-count">{{ view === 'flat' ? '已显示 ' + flatVisible.length + ' / ' + totalPhotos + ' 张 · ' + totalAlbums + ' 套' : '共 ' + totalAlbums + ' 套 · ' + totalPhotos + ' 张' }}</span>

          <span class="tb-spacer" />

          <label v-if="view === 'group'" class="tb-select">
            <span class="tb-label">排序</span>
            <select v-model="sort">
              <option v-for="o in SORT_OPTS" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
          </label>

          <label v-else class="tb-select">
            <span class="tb-label">排序</span>
            <select :value="flatSort" @change="setFlatSort($event.target.value)">
              <option v-for="o in FLAT_OPTS" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
          </label>

          <label v-if="view === 'group'" class="tb-select">
            <select v-model.number="pageSize" aria-label="每页数量">
              <option v-for="n in PAGE_SIZES" :key="n" :value="n">{{ n }} / 页</option>
            </select>
          </label>

          <div class="tb-view" role="group" aria-label="视图">
            <button type="button" :class="{ 'is-active': view === 'group' }" title="相册" @click="setView('group')">
              相册
            </button>
            <button type="button" :class="{ 'is-active': view === 'flat' }" title="平铺" @click="setView('flat')">
              平铺
            </button>
          </div>

          <div class="tb-zoom" title="缩略图大小">
            <el-icon :size="14"><Grid /></el-icon>
            <input v-model.number="zoom" type="range" min="0" max="2" step="1" aria-label="缩略图大小" />
          </div>
        </div>

        <div v-if="chips.length" class="ph-chips">
          <button v-for="c in chips" :key="c.key + c.value" class="ph-chip" type="button" @click="removeFilter(c.key, c.value)">
            {{ c.title }}：{{ c.label }}<span class="ph-chip-x">×</span>
          </button>
          <button class="ph-chip ph-chip--clear" type="button" @click="clearAll">清除全部</button>
        </div>

        <div v-if="loading" class="ph-state">正在读取图片索引…</div>
        <div v-else-if="loadError" class="ph-state">
          <p>索引加载失败：{{ loadError }}</p>
          <button class="state-retry" type="button" @click="load">重试</button>
        </div>
        <div v-else-if="!filtered.length" class="ph-state">
          <p>没有匹配的相册。</p>
          <button v-if="activeCount || query" class="state-retry" type="button" @click="clearAll">清除筛选</button>
        </div>

        <template v-else-if="view === 'flat'">
          <p class="flat-note">
            共 {{ flatAll.length }} 张 · 已显示 {{ flatVisible.length }} 张（{{ totalAlbums }} 套）
          </p>
          <div class="flat-grid" :style="gridStyle">
            <button
              v-for="it in flatVisible"
              :key="it.a.id + ':' + it.i"
              class="flat-cell"
              type="button"
              :title="it.a.title + ' #' + (it.i + 1)"
              @click="openFlat(it.a, it.i)"
            >
              <img :src="photoThumbUrl(it.a.id, it.hash || it.i)" :alt="it.a.title + ' #' + (it.i + 1)" loading="lazy" />
            </button>
          </div>
          <p v-if="flatRemain" class="flat-more">继续下滑加载更多（{{ flatVisible.length }} / {{ flatAll.length }}）</p>
          <p v-else class="flat-more">已全部加载（{{ flatAll.length }} 张）</p>
        </template>

        <template v-else>
          <div class="ph-grid" :style="gridStyle">
            <button
              v-for="a in paged"
              :key="a.id"
              class="album-card"
              type="button"
              :title="a.title"
              @click="openAlbum(a)"
            >
              <span class="ac-cover">
                <img :src="coverUrl(a)" :alt="a.title" loading="lazy" />
                <span class="ac-badge">{{ a.count }} 张</span>
              </span>
              <span class="ac-body">
                <span class="ac-title">{{ a.title }}</span>
                <span class="ac-meta">{{ a.person || '未归类' }} · {{ sizeText(a.bytes) }}</span>
              </span>
            </button>
          </div>

          <div class="ph-pager">
            <button class="pg-btn" type="button" :disabled="page === 1" title="第一页" @click="page = 1">«</button>
            <button class="pg-btn" type="button" :disabled="page === 1" title="上一页" @click="page = Math.max(1, page - 1)">
              ‹
            </button>
            <template v-for="(it, i) in pageItems" :key="i">
              <span v-if="it === '…'" class="pg-gap">…</span>
              <button v-else class="pg-btn" :class="{ 'is-active': it === page }" type="button" @click="page = it">
                {{ it }}
              </button>
            </template>
            <button
              class="pg-btn"
              type="button"
              :disabled="page === pageCount"
              title="下一页"
              @click="page = Math.min(pageCount, page + 1)"
            >
              ›
            </button>
            <button class="pg-btn" type="button" :disabled="page === pageCount" title="最后一页" @click="page = pageCount">
              »
            </button>
            <span class="pg-total">{{ page }} / {{ pageCount }} 页</span>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, Close, Grid, Operation, Search } from '@element-plus/icons-vue'
import { getIndex, photoThumbUrl, thumbUrlFromRel } from '@/composables/useMediaApi'

const route = useRoute()
const router = useRouter()

/* ------------------------------------------------------------ 常量 */
const RATING_LABELS = { general: '大众级', guidance: '指导级', restricted: '限制级' }
const SORT_OPTS = [
  { value: 'photos-desc', label: '张数最多' },
  { value: 'photos-asc', label: '张数最少' },
  { value: 'bytes-desc', label: '体积最大' },
  { value: 'title-asc', label: '标题' },
  { value: 'random', label: '随机' }
]
const PAGE_SIZES = [18, 24, 36, 48]
const PAGE_KEY = 'v2-photos-scroll'
const STATE_KEY = 'v2-photos-state'
const VIEW_KEY = 'ms.view'
const FLAT_SORT_KEY = 'ms.flatsort'
const FLAT_OPTS = [
  { value: 'album', label: '相册顺序' },
  { value: 'title-asc', label: '标题 A→Z' },
  { value: 'title-desc', label: '标题 Z→A' },
  { value: 'random', label: '随机' }
]
const FLAT_BATCH = 240

/* ------------------------------------------------------------ 数据 */
const loading = ref(true)
const loadError = ref('')
const albums = ref([])
const stats = ref({})
const contentEl = ref(null)

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const data = await getIndex({ silent: false })
    albums.value = Array.isArray(data && data.albums) ? data.albums : []
    stats.value = (data && data.stats) || {}
  } catch (e) {
    loadError.value = (e && (e.message || e.statusText)) || '网络异常'
  } finally {
    loading.value = false
  }
}

/* ------------------------------------------------------------ 筛选 */
const filters = reactive({ person: [], folder: [], rating: [] })
const openMap = reactive({ person: true, folder: true, rating: true })
const sideOpen = ref(typeof window === 'undefined' ? true : window.innerWidth >= 900)
const query = ref('')

function toggleSection(key) {
  openMap[key] = !openMap[key]
}

function toggleFilter(key, value) {
  const arr = filters[key]
  const i = arr.indexOf(value)
  if (i >= 0) arr.splice(i, 1)
  else arr.push(value)
}

function removeFilter(key, value) {
  const arr = filters[key]
  const i = arr.indexOf(value)
  if (i >= 0) arr.splice(i, 1)
}

const activeCount = computed(() => filters.person.length + filters.folder.length + filters.rating.length)

function clearAll() {
  filters.person = []
  filters.folder = []
  filters.rating = []
  query.value = ''
}

function matchFilters(a, ignore) {
  if (ignore !== 'person' && filters.person.length) {
    if (filters.person.indexOf(a.person || '未归类') < 0) return false
  }
  if (ignore !== 'folder' && filters.folder.length) {
    if (filters.folder.indexOf(a.folder || '未归类') < 0) return false
  }
  if (ignore !== 'rating' && filters.rating.length) {
    if (filters.rating.indexOf(a.contentRating || 'general') < 0) return false
  }
  const q = query.value.trim().toLowerCase()
  if (q) {
    const hay = [a.title, a.person, a.dir, ...(a.persons || [])].filter(Boolean).join(' ').toLowerCase()
    if (hay.indexOf(q) < 0) return false
  }
  return true
}

const filtered = computed(() => albums.value.filter((a) => matchFilters(a)))

function facetValues(pick, labelOf) {
  const map = new Map()
  let total = 0
  for (const a of albums.value) {
    if (!matchFilters(a, pick.key)) continue
    const v = pick.get(a)
    map.set(v, (map.get(v) || 0) + 1)
    total += 1
  }
  return [...map.entries()]
    .map(([value, count]) => ({ value, label: labelOf(value), count }))
    .sort((x, y) => y.count - x.count || String(x.label).localeCompare(String(y.label), 'zh'))
}

const sections = computed(() => [
  {
    key: 'person',
    title: '人物',
    items: facetValues({ key: 'person', get: (a) => a.person || '未归类' }, (v) => v)
  },
  {
    key: 'folder',
    title: '目录',
    items: facetValues({ key: 'folder', get: (a) => a.folder || '未归类' }, (v) => v)
  },
  {
    key: 'rating',
    title: '分级',
    items: facetValues({ key: 'rating', get: (a) => a.contentRating || 'general' }, (v) => RATING_LABELS[v] || v)
  }
])

const chips = computed(() => {
  const out = []
  const push = (key, value, title, label) => out.push({ key, value, title, label })
  filters.person.forEach((v) => push('person', v, '人物', v))
  filters.folder.forEach((v) => push('folder', v, '目录', v))
  filters.rating.forEach((v) => push('rating', v, '分级', RATING_LABELS[v] || v))
  return out
})

const totalAlbums = computed(() => filtered.value.length)
const totalPhotos = computed(() => filtered.value.reduce((n, a) => n + (Number(a.count) || 0), 0))

/* ------------------------------------------------------------ 排序 / 分页 */
const sort = ref('photos-desc')
const pageSize = ref(24)
const page = ref(1)
const zoom = ref(1)
const view = ref(readLs(VIEW_KEY) === 'flat' ? 'flat' : 'group')
const flatSort = ref(normFlatSort(readLs(FLAT_SORT_KEY)))
const flatShown = ref(FLAT_BATCH)
const flatRank = new Map()
const ZOOM_CMIN = ['186px', '224px', '272px']
const gridStyle = computed(() => ({ '--cmin': ZOOM_CMIN[zoom.value] }))

function readLs(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeLs(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* 隐私模式忽略 */
  }
}

function normFlatSort(v) {
  return FLAT_OPTS.some((o) => o.value === v) ? v : 'album'
}

function flatRankOf(id) {
  if (!flatRank.has(id)) flatRank.set(id, Math.random())
  return flatRank.get(id)
}

const rankMap = new Map()
function randRank(id) {
  if (!rankMap.has(id)) rankMap.set(id, Math.random())
  return rankMap.get(id)
}

const sorted = computed(() => {
  const list = filtered.value.slice()
  switch (sort.value) {
    case 'photos-asc':
      return list.sort((a, b) => (Number(a.count) || 0) - (Number(b.count) || 0))
    case 'bytes-desc':
      return list.sort((a, b) => (Number(b.bytes) || 0) - (Number(a.bytes) || 0))
    case 'title-asc':
      return list.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'zh'))
    case 'random':
      return list.sort((a, b) => randRank(a.id) - randRank(b.id))
    default:
      return list.sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0))
  }
})

const pageCount = computed(() => Math.max(1, Math.ceil(sorted.value.length / pageSize.value)))
const paged = computed(() => sorted.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))

/* 平铺视图：把相册按 count 展开成单图序列，分批渲染；随机是「单图级」打乱，不按相册成块 */
const flatAll = computed(() => {
  const base = []
  for (const a of sorted.value) {
    const n = Math.max(0, Math.trunc(Number(a.count) || 0))
    const photos = Array.isArray(a.photos) ? a.photos : []
    for (let i = 0; i < n; i += 1) {
      const ph = photos[i]
      base.push({ a, i, hash: ph && ph.hash ? ph.hash : '' })
    }
  }
  if (flatSort.value === 'random') {
    return base.sort(
      (x, y) => flatRankOf(x.a.id + ':' + x.i) - flatRankOf(y.a.id + ':' + y.i)
    )
  }
  if (flatSort.value === 'title-asc' || flatSort.value === 'title-desc') {
    const sign = flatSort.value === 'title-asc' ? 1 : -1
    return base.sort((x, y) => {
      const t = String(x.a.title || '').localeCompare(String(y.a.title || ''), 'zh-Hans-CN', {
        numeric: true
      })
      if (t) return t * sign
      const byId = String(x.a.id).localeCompare(String(y.a.id))
      return byId ? byId * sign : (x.i - y.i) * sign
    })
  }
  return base
})

const flatVisible = computed(() => flatAll.value.slice(0, flatShown.value))
const flatRemain = computed(() => Math.max(0, flatAll.value.length - flatShown.value))

function showMoreFlat() {
  flatShown.value = Math.min(flatAll.value.length, flatShown.value + FLAT_BATCH)
}

/* 平铺无限下滑：距底部 600px 内自动追加一批 */
let scrollRaf = 0
function onScroll() {
  if (scrollRaf) return
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0
    saveScroll()
    if (view.value !== 'flat' || !flatRemain.value) return
    const el = contentEl.value
    if (!el) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 600) showMoreFlat()
  })
}

function setView(v) {
  view.value = v === 'flat' ? 'flat' : 'group'
  flatShown.value = FLAT_BATCH
  writeLs(VIEW_KEY, view.value)
}

function setFlatSort(v) {
  flatSort.value = normFlatSort(v)
  flatShown.value = FLAT_BATCH
  writeLs(FLAT_SORT_KEY, flatSort.value)
}

function openFlat(a, i) {
  saveScroll()
  saveState()
  router.push('/v2/photos/' + a.id + '/' + (i + 1) + '?from=flat')
}

const pageItems = computed(() => {
  const n = pageCount.value
  const p = page.value
  if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1)
  const out = [1]
  const start = Math.max(2, p - 1)
  const end = Math.min(n - 1, p + 1)
  if (start > 2) out.push('…')
  for (let i = start; i <= end; i += 1) out.push(i)
  if (end < n - 1) out.push('…')
  out.push(n)
  return out
})

watch([filters, query, sort, pageSize, view, flatSort], () => {
  page.value = 1
  flatShown.value = FLAT_BATCH
}, { deep: true })

watch(pageCount, (n) => {
  if (page.value > n) page.value = n
})

/* ------------------------------------------------------------ 卡片 */
function coverUrl(a) {
  if (a.cover) return thumbUrlFromRel(a.cover)
  const first = (a.photos || [])[0]
  return first && first.hash ? thumbUrlFromRel('thumbs/p8/' + first.hash + '.jpg') : ''
}

function sizeText(bytes) {
  const n = Number(bytes) || 0
  if (!n) return '—'
  if (n >= 1024 * 1024 * 1024) return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB'
  if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB'
  return Math.max(1, Math.round(n / 1024)) + ' KB'
}

/* ------------------------------------------------------------ 滚动恢复 */
function saveScroll() {
  try {
    sessionStorage.setItem(PAGE_KEY, String(contentEl.value ? contentEl.value.scrollTop : 0))
  } catch (e) {
  }
}

function restoreScroll() {
  if (route.query.restore !== '1') return
  let top = 0
  try {
    top = Number(sessionStorage.getItem(PAGE_KEY)) || 0
  } catch (e) {
  }
  if (!top) return
  nextTick(() => {
    if (contentEl.value) contentEl.value.scrollTop = top
  })
}

function saveState() {
  try {
    sessionStorage.setItem(
      STATE_KEY,
      JSON.stringify({
        filters: { person: filters.person, folder: filters.folder, rating: filters.rating },
        query: query.value,
        sort: sort.value,
        page: page.value,
        pageSize: pageSize.value,
        zoom: zoom.value,
        view: view.value,
        flatSort: flatSort.value,
        flatShown: flatShown.value
      })
    )
  } catch (e) {
  }
}

function restoreState() {
  let st = null
  try {
    st = JSON.parse(sessionStorage.getItem(STATE_KEY) || 'null')
  } catch (e) {
  }
  if (!st) return
  if (st.filters) {
    filters.person = Array.isArray(st.filters.person) ? st.filters.person : []
    filters.folder = Array.isArray(st.filters.folder) ? st.filters.folder : []
    filters.rating = Array.isArray(st.filters.rating) ? st.filters.rating : []
  }
  if (typeof st.query === 'string') query.value = st.query
  if (SORT_OPTS.some((o) => o.value === st.sort)) sort.value = st.sort
  if (PAGE_SIZES.indexOf(Number(st.pageSize)) >= 0) pageSize.value = Number(st.pageSize)
  if (Number(st.page) > 0) page.value = Number(st.page)
  if (Number(st.zoom) >= 0 && Number(st.zoom) <= 2) zoom.value = Number(st.zoom)
  if (st.view === 'flat' || st.view === 'group') setView(st.view)
  if (st.flatSort) setFlatSort(st.flatSort)
  if (Number(st.flatShown) > 0) flatShown.value = Number(st.flatShown)
}

function openAlbum(a) {
  saveScroll()
  saveState()
  router.push('/v2/photos/' + a.id)
}

onMounted(async () => {
  restoreState()
  await load()
  restoreScroll()
})

watch(
  [filters, query, sort, page, pageSize, zoom, view, flatSort, flatShown],
  () => saveState(),
  { deep: true }
)

let wasDeactivated = false
onDeactivated(() => {
  wasDeactivated = true
  saveState()
})
onActivated(() => {
  if (!wasDeactivated) return
  wasDeactivated = false
  nextTick(() => {
    let top = 0
    try { top = Number(sessionStorage.getItem(PAGE_KEY) || 0) } catch (e) { top = 0 }
    if (top && contentEl.value) contentEl.value.scrollTop = top
  })
})
onBeforeUnmount(() => {
  if (scrollRaf) cancelAnimationFrame(scrollRaf)
  saveScroll()
  saveState()
})
</script>

<style scoped lang="scss">

.photos-page {
  height: 100%;
  min-height: 0;
  background: var(--bg);
  color: var(--fg);
}
.ph-body {
  display: flex;
  height: 100%;
  min-height: 0;
}

/* ---------- 筛选栏 ---------- */
.ph-side {
  flex: 0 0 var(--m-layout-side);
  width: var(--m-layout-side);
  border-right: 1px solid var(--line);
  background: var(--bg);
  overflow-y: auto;
  padding: var(--m-space-3) var(--m-space-3) var(--m-space-5);
  transition: margin-left 0.18s ease;
}
.ph-side.is-closed { margin-left: calc(-1 * var(--m-layout-side)); }
.side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--m-space-3);
}
.side-title { font-size: 13px; font-weight: 600; }
.side-clear {
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 12px;
  cursor: pointer;
}
.side-clear:disabled { color: var(--fg-dim); opacity: 0.5; cursor: default; }
.side-sec { border-top: 1px solid var(--line); }
.side-sec-head {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  width: 100%;
  padding: var(--m-space-3) 2px;
  border: 0;
  background: transparent;
  color: var(--fg);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.side-sec-name { flex: 1; text-align: left; }
.side-badge {
  min-width: 16px;
  height: 16px;
  padding: 0 var(--m-space-1);
  border-radius: var(--m-radius-pill);
  background: var(--accent);
  color: var(--accent-on);
  font-size: 10.5px;
  line-height: 16px;
  text-align: center;
}
.side-arrow { color: var(--fg-dim); transition: transform 0.15s ease; }
.side-arrow.is-open { transform: rotate(90deg); }
.side-sec-body { padding: 2px 0 var(--m-space-2); }
.side-item {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  padding: var(--m-space-1) 2px;
  cursor: pointer;
}
.side-item input { accent-color: var(--accent); width: 13px; height: 13px; margin: 0; }
.side-item-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--fg);
}
.side-item-count { font-size: 11px; color: var(--fg-dim); font-variant-numeric: tabular-nums; }
.side-empty { margin: var(--m-space-1) 2px; font-size: 12px; color: var(--fg-dim); }
.side-hint { margin: var(--m-space-3) 2px 0; font-size: 11px; line-height: 1.6; color: var(--fg-dim); }

/* ---------- 主区 ---------- */
.ph-main {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: 0 var(--m-space-4) var(--m-space-5);
}
.ph-toolbar {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: var(--m-space-3);
  min-height: 56px;
  background: var(--bg);
  border-bottom: 1px solid var(--line);
}
.tb-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid transparent;
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--fg-dim);
  cursor: pointer;
}
.tb-icon:hover { border-color: var(--line-2); color: var(--fg); }
.tb-search {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  width: 240px;
  height: 32px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg-dim);
}
.tb-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--fg);
  font: inherit;
  font-size: 12.5px;
}
.tb-search-clear {
  display: inline-flex;
  border: 0;
  background: transparent;
  color: var(--fg-dim);
  cursor: pointer;
}
.tb-count { font-size: 12px; color: var(--fg-dim); white-space: nowrap; }
.tb-spacer { flex: 1; }
.tb-select { display: inline-flex; align-items: center; gap: var(--m-space-2); }
.tb-label { font-size: 12px; color: var(--fg-dim); }
.tb-select select {
  height: 30px;
  padding: 0 var(--m-space-2);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  font: inherit;
  font-size: 12px;
}
.tb-zoom { display: inline-flex; align-items: center; gap: var(--m-space-2); color: var(--fg-dim); }
.tb-zoom input { width: 74px; accent-color: var(--accent); }

.tb-view {
  display: inline-flex;
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  overflow: hidden;
}
.tb-view button {
  height: 26px;
  padding: 0 var(--m-space-3);
  border: 0;
  background: transparent;
  color: var(--fg-dim);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.tb-view button + button { border-left: 1px solid var(--line-2); }
.tb-view button.is-active { background: var(--bg-3); color: var(--accent); }

.flat-note {
  margin: var(--m-space-3) 0 var(--m-space-2);
  font-size: 12px;
  color: var(--fg-dim);
}
.flat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(calc(var(--cmin, 224px) * 0.62), 1fr));
  gap: var(--m-space-1);
}
.flat-cell {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  padding: 0;
  border: 0;
  background: var(--bg-3);
  overflow: hidden;
  cursor: zoom-in;
}
.flat-cell img { width: 100%; height: 100%; object-fit: cover; display: block; }
.flat-cell:hover { outline: 1px solid var(--accent); outline-offset: -1px; }
.flat-more { display: flex; justify-content: center; padding: var(--m-space-4) 0; }

.ph-chips { display: flex; flex-wrap: wrap; gap: var(--m-space-2); padding: var(--m-space-3) 0 2px; }
.ph-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-1);
  height: 24px;
  padding: 0 var(--m-space-2);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-pill);
  background: var(--bg-2);
  color: var(--fg);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.ph-chip:hover { border-color: var(--accent); }
.ph-chip-x { color: var(--fg-dim); }
.ph-chip--clear { color: var(--fg-dim); }

.ph-state {
  margin: var(--m-space-7) auto;
  max-width: 420px;
  text-align: center;
  font-size: 13px;
  color: var(--fg-dim);
}
.state-retry {
  margin-top: var(--m-space-3);
  height: 28px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  cursor: pointer;
}

/* ---------- 相册网格 ---------- */
.ph-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--cmin, 224px), 1fr));
  gap: var(--m-space-3);
  padding: var(--m-space-3) 0 var(--m-space-2);
}
.album-card {
  display: flex;
  flex-direction: column;
  padding: 0;
  border: 0;
  border-radius: var(--m-radius-md);
  background: var(--bg-2);
  color: var(--fg);
  text-align: left;
  overflow: hidden;
  cursor: pointer;
}
.album-card:hover { outline: 1px solid var(--line-2); }
.ac-cover {
  position: relative;
  display: block;
  aspect-ratio: 4 / 5;
  background: var(--bg-3);
  overflow: hidden;
}
.ac-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ac-badge {
  position: absolute;
  left: 8px;
  bottom: 8px;
  padding: 1px var(--m-space-2);
  border-radius: var(--m-radius-xs);
  background: rgba(10, 12, 16, 0.72);
  color: #fff;
  font-size: 11px;
  line-height: 18px;
}
.ac-body { display: flex; flex-direction: column; gap: var(--m-space-1); padding: var(--m-space-2) var(--m-space-3); }
.ac-title {
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
}
.ac-meta { font-size: 11.5px; color: var(--fg-dim); }

/* ---------- 分页 ---------- */
.ph-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--m-space-1);
  padding: var(--m-space-4) 0 var(--m-space-2);
}
.pg-btn {
  min-width: 28px;
  height: 28px;
  padding: 0 var(--m-space-2);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.pg-btn:disabled { opacity: 0.4; cursor: default; }
.pg-btn.is-active { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
.pg-gap { color: var(--fg-dim); font-size: 12px; }
.pg-total { margin-left: var(--m-space-2); font-size: 12px; color: var(--fg-dim); }

/* ---------- 窄屏 ---------- */
@media (max-width: 899px) {
  .ph-side {
    position: fixed;
    left: 0;
    top: var(--m-layout-head);
    bottom: 0;
    z-index: 20;
    box-shadow: 12px 0 24px rgba(0, 0, 0, 0.35);
  }
  .ph-side.is-closed { margin-left: 0; transform: translateX(-100%); }
  .tb-search { width: 180px; }
  .tb-count { display: none; }
}
</style>
