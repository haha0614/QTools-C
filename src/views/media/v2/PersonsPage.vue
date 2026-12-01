<!--
  PersonsPage.vue —— 媒体库 v2 · 人物列表（原型）
  与视频库/图片站同一套骨架：顶部 MediaShell + 左侧筛选 + 统一工具栏 + 人物卡片网格。
  数据：GET /api/media/persons（id/name/alias/avatarUrl/videoCount/albumCount/photoCount）
        + GET /api/media/index 的 people[]（封面、最近更新）做兜底。
  本版只读：点卡片进 /v2/persons/:id；头像尺寸、排序、搜索、分页在本地完成。
-->
<template>
  <div class="media-scope persons-page">
    <div class="ps-body">
      <!-- ================= 左侧筛选栏 ================= -->
      <aside class="ps-side" :class="{ 'is-closed': !sideOpen }" aria-label="筛选">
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
              <span class="side-item-label">{{ it.label }}</span>
              <span class="side-item-count">{{ it.count }}</span>
            </label>
          </div>
        </div>

        <p class="side-hint">同组内多选＝任一匹配，跨组＝同时满足。</p>
      </aside>

      <!-- ================= 右侧内容 ================= -->
      <section ref="contentEl" class="ps-main">
        <div class="ps-toolbar">
          <button class="tb-icon" type="button" :title="sideOpen ? '收起筛选' : '展开筛选'" @click="sideOpen = !sideOpen">
            <el-icon :size="16"><Operation /></el-icon>
          </button>

          <label class="tb-search">
            <el-icon :size="15"><Search /></el-icon>
            <input v-model="query" type="text" placeholder="搜索人物、别名…" aria-label="搜索" />
            <button v-if="query" class="tb-search-clear" type="button" aria-label="清空搜索" @click="query = ''">
              <el-icon :size="12"><Close /></el-icon>
            </button>
          </label>

          <span class="tb-count">共 {{ filtered.length }} 位人物</span>

          <span class="tb-spacer" />

          <label class="tb-select">
            <span class="tb-label">排序</span>
            <select v-model="sort">
              <option v-for="o in SORT_OPTS" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
          </label>

          <label class="tb-select">
            <select v-model.number="pageSize" aria-label="每页数量">
              <option v-for="n in PAGE_SIZES" :key="n" :value="n">{{ n }} / 页</option>
            </select>
          </label>

          <div class="tb-zoom" title="头像大小">
            <el-icon :size="14"><Grid /></el-icon>
            <input v-model.number="zoom" type="range" min="0" max="2" step="1" aria-label="头像大小" />
          </div>
        </div>

        <div v-if="chips.length" class="ps-chips">
          <button v-for="c in chips" :key="c.key + c.value" class="ps-chip" type="button" @click="removeFilter(c.key, c.value)">
            {{ c.title }}：{{ c.label }}<span class="ps-chip-x">×</span>
          </button>
          <button class="ps-chip ps-chip--clear" type="button" @click="clearAll">清除全部</button>
        </div>

        <div v-if="loading" class="ps-state">正在读取人物列表…</div>
        <div v-else-if="loadError" class="ps-state">
          <p>人物列表加载失败：{{ loadError }}</p>
          <button class="state-retry" type="button" @click="load">重试</button>
        </div>
        <div v-else-if="!filtered.length" class="ps-state">
          <p>没有匹配的人物。</p>
          <button v-if="activeCount || query" class="state-retry" type="button" @click="clearAll">清除筛选</button>
        </div>

        <template v-else>
          <div class="ps-grid" :style="gridStyle">
            <button v-for="p in paged" :key="p.id" class="person-card" type="button" :title="p.name" @click="openPerson(p)">
              <span class="pc-avatar">
                <img v-if="avatarSrc(p) && !avatarBroken.has(p.id)" :src="avatarSrc(p)" :alt="p.name" loading="lazy" @error="avatarBroken.add(p.id)" />
                <span v-else class="pc-initial" :style="{ background: toneOf(p.name) }">{{ initialOf(p.name) }}</span>
              </span>
              <span class="pc-body">
                <span class="pc-name">{{ p.name }}</span>
                <span v-if="p.alias" class="pc-alias">{{ p.alias }}</span>
                <span class="pc-counts">{{ countsText(p) }}</span>
              </span>
            </button>
          </div>

          <div v-if="pageCount > 1" class="ps-pager">
            <button class="pg-btn" type="button" :disabled="page === 1" title="第一页" @click="page = 1">«</button>
            <button class="pg-btn" type="button" :disabled="page === 1" title="上一页" @click="page--">‹</button>
            <template v-for="(it, i) in pageItems" :key="i">
              <span v-if="it === '…'" class="pg-gap">…</span>
              <button v-else class="pg-num" :class="{ 'is-active': it === page }" type="button" @click="page = it">{{ it }}</button>
            </template>
            <button class="pg-btn" type="button" :disabled="page === pageCount" title="下一页" @click="page++">›</button>
            <button class="pg-btn" type="button" :disabled="page === pageCount" title="最后一页" @click="page = pageCount">»</button>
            <span class="pg-total">{{ page }} / {{ pageCount }} 页</span>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, Close, Grid, Operation, Search } from '@element-plus/icons-vue'
import { getIndex, listPersons, thumbUrlFromRel } from '@/composables/useMediaApi'

const route = useRoute()
const router = useRouter()

const SORT_OPTS = [
  { value: 'videos-desc', label: '视频最多' },
  { value: 'albums-desc', label: '相册最多' },
  { value: 'photos-desc', label: '照片最多' },
  { value: 'name-asc', label: '名字' },
  { value: 'random', label: '随机' }
]
const PAGE_SIZES = [24, 36, 48, 96]
const PAGE_KEY = 'v2-persons-scroll'
const STATE_KEY = 'v2-persons-state'
const ZOOM_MIN = ['112px', '144px', '176px']

const loading = ref(true)
const loadError = ref('')
const persons = ref([])
const contentEl = ref(null)
const avatarBroken = reactive(new Set())

/* ------------------------------------------------------------ 数据 */
async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const [list, index] = await Promise.all([
      listPersons({ silent: false }),
      getIndex({ silent: true }).catch(() => null)
    ])
    const meta = new Map()
    for (const p of (index && index.people) || []) if (p && p.name) meta.set(p.name, p)
    persons.value = (Array.isArray(list) ? list : [])
      .filter((p) => p && !p.isPlaceholder)
      .map((p) => {
        const m = meta.get(p.name) || {}
        return {
          ...p,
          mtime: m.mtime || 0,
          coverRel: m.cover || ''
        }
      })
  } catch (e) {
    loadError.value = (e && (e.message || e.statusText)) || '网络异常'
  } finally {
    loading.value = false
  }
}

/* ------------------------------------------------------------ 筛选 */
const filters = reactive({ kind: [], scale: [] })
const openMap = reactive({ kind: true, scale: true })
const sideOpen = ref(typeof window === 'undefined' ? true : window.innerWidth >= 900)
const query = ref('')

const KIND_OPTS = [
  { value: 'video', label: '有视频' },
  { value: 'album', label: '有相册' },
  { value: 'photo', label: '有照片' }
]
const SCALE_OPTS = [
  { value: '1', label: '至少 1 件作品' },
  { value: '10', label: '至少 10 件' },
  { value: '50', label: '至少 50 件' }
]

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
const activeCount = computed(() => filters.kind.length + filters.scale.length)
function clearAll() {
  filters.kind = []
  filters.scale = []
  query.value = ''
}

function totalWorks(p) {
  return (Number(p.videoCount) || 0) + (Number(p.albumCount) || 0) + (Number(p.photoCount) || 0)
}

function matchFilters(p, ignore) {
  if (ignore !== 'kind' && filters.kind.length) {
    const ok = filters.kind.some((k) => {
      if (k === 'video') return (Number(p.videoCount) || 0) > 0
      if (k === 'album') return (Number(p.albumCount) || 0) > 0
      return (Number(p.photoCount) || 0) > 0
    })
    if (!ok) return false
  }
  if (ignore !== 'scale' && filters.scale.length) {
    const ok = filters.scale.some((s) => totalWorks(p) >= Number(s))
    if (!ok) return false
  }
  const q = query.value.trim().toLowerCase()
  if (q) {
    const hay = [p.name, p.alias].filter(Boolean).join(' ').toLowerCase()
    if (hay.indexOf(q) < 0) return false
  }
  return true
}

const filtered = computed(() => persons.value.filter((p) => matchFilters(p)))

function facetValues(pick) {
  const map = new Map()
  for (const p of persons.value) {
    if (!matchFilters(p, pick.key)) continue
    for (const v of pick.values(p)) map.set(v, (map.get(v) || 0) + 1)
  }
  return [...map.entries()].map(([value, count]) => ({ value, count }))
}

const sections = computed(() => [
  {
    key: 'kind',
    title: '内容',
    items: KIND_OPTS.map((o) => ({ ...o, count: facetValues({ key: 'kind', values: (p) => {
      const out = []
      if ((Number(p.videoCount) || 0) > 0) out.push('video')
      if ((Number(p.albumCount) || 0) > 0) out.push('album')
      if ((Number(p.photoCount) || 0) > 0) out.push('photo')
      return out
    } }).find((it) => it.value === o.value)?.count || 0 }))
  },
  {
    key: 'scale',
    title: '作品量',
    items: SCALE_OPTS.map((o) => ({
      ...o,
      count: facetValues({ key: 'scale', values: (p) => (totalWorks(p) >= Number(o.value) ? [o.value] : []) }).find(
        (it) => it.value === o.value
      )?.count || 0
    }))
  }
])

const chips = computed(() => {
  const out = []
  for (const v of filters.kind) {
    const o = KIND_OPTS.find((x) => x.value === v)
    out.push({ key: 'kind', value: v, title: '内容', label: o ? o.label : v })
  }
  for (const v of filters.scale) {
    const o = SCALE_OPTS.find((x) => x.value === v)
    out.push({ key: 'scale', value: v, title: '作品量', label: o ? o.label : v })
  }
  return out
})

/* ------------------------------------------------------------ 排序 / 分页 */
const sort = ref('videos-desc')
const pageSize = ref(24)
const page = ref(1)
const zoom = ref(1)
let randomRank = new Map()

function reshuffle() {
  randomRank = new Map(filtered.value.map((p) => [p.id, Math.random()]))
}

const sorted = computed(() => {
  const list = filtered.value.slice()
  const byNum = (k) => (a, b) => (Number(b[k]) || 0) - (Number(a[k]) || 0)
  switch (sort.value) {
    case 'albums-desc':
      return list.sort(byNum('albumCount'))
    case 'photos-desc':
      return list.sort(byNum('photoCount'))
    case 'name-asc':
      return list.sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh'))
    case 'random':
      return list.sort((a, b) => (randomRank.get(a.id) || 0) - (randomRank.get(b.id) || 0))
    default:
      return list.sort(byNum('videoCount'))
  }
})

const pageCount = computed(() => Math.max(1, Math.ceil(sorted.value.length / pageSize.value)))
const paged = computed(() => sorted.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))

const pageItems = computed(() => {
  const n = pageCount.value
  const cur = page.value
  if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1)
  const set = new Set([1, 2, n - 1, n, cur - 1, cur, cur + 1])
  const nums = [...set].filter((x) => x >= 1 && x <= n).sort((a, b) => a - b)
  const out = []
  let last = 0
  for (const x of nums) {
    if (last && x - last > 1) out.push('…')
    out.push(x)
    last = x
  }
  return out
})

const gridStyle = computed(() => ({ '--pcmin': ZOOM_MIN[zoom.value] }))

watch(
  () => [filters.kind.length, filters.scale.length, query.value, sort.value, pageSize.value],
  () => {
    page.value = 1
  }
)
watch(sort, (v) => {
  if (v === 'random') reshuffle()
})

watch([pageSize], () => {
  if (page.value > pageCount.value) page.value = pageCount.value
})

/* ------------------------------------------------------------ 卡片 */
function initialOf(name) {
  const s = String(name || '').trim()
  return s ? Array.from(s)[0].toUpperCase() : '?'
}
function toneOf(name) {
  let h = 0
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) % 360
  return `linear-gradient(135deg, hsl(${h} 36% 34%), hsl(${(h + 40) % 360} 40% 24%))`
}
function avatarSrc(p) {
  if (p.avatarUrl) return p.avatarUrl
  if (p.coverRel) return thumbUrlFromRel(p.coverRel)
  return ''
}
function countsText(p) {
  const parts = []
  if (Number(p.videoCount)) parts.push(`${p.videoCount} 视频`)
  if (Number(p.albumCount)) parts.push(`${p.albumCount} 相册`)
  if (Number(p.photoCount)) parts.push(`${p.photoCount} 照片`)
  return parts.length ? parts.join(' · ') : '暂无作品'
}

/* ------------------------------------------------------------ 导航与恢复 */
function openPerson(p) {
  saveScroll()
  saveState()
  router.push('/v2/persons/' + p.id)
}

function saveScroll() {
  if (contentEl.value) sessionStorage.setItem(PAGE_KEY, String(contentEl.value.scrollTop || 0))
}
function restoreScroll() {
  if (route.query.restore !== '1') return
  const v = Number(sessionStorage.getItem(PAGE_KEY) || 0)
  if (v && contentEl.value) {
    requestAnimationFrame(() => {
      if (contentEl.value) contentEl.value.scrollTop = v
    })
  }
}
function saveState() {
  try {
    sessionStorage.setItem(
      STATE_KEY,
      JSON.stringify({
        filters: { kind: filters.kind.slice(), scale: filters.scale.slice() },
        query: query.value,
        sort: sort.value,
        page: page.value,
        pageSize: pageSize.value,
        zoom: zoom.value
      })
    )
  } catch (e) {
    /* ignore */
  }
}
function restoreState() {
  let s = null
  try {
    s = JSON.parse(sessionStorage.getItem(STATE_KEY) || 'null')
  } catch (e) {
    s = null
  }
  if (!s) return
  if (s.filters) {
    filters.kind = Array.isArray(s.filters.kind) ? s.filters.kind : []
    filters.scale = Array.isArray(s.filters.scale) ? s.filters.scale : []
  }
  if (typeof s.query === 'string') query.value = s.query
  if (s.sort) sort.value = s.sort
  if (s.page) page.value = s.page
  if (s.pageSize) pageSize.value = s.pageSize
  if (typeof s.zoom === 'number') zoom.value = s.zoom
}

onMounted(async () => {
  restoreState()
  await load()
  if (sort.value === 'random') reshuffle()
  restoreScroll()
  window.addEventListener('beforeunload', saveState)
})
onBeforeUnmount(() => {
  saveScroll()
  saveState()
  window.removeEventListener('beforeunload', saveState)
})
</script>

<style scoped lang="scss">

.persons-page {
  height: 100%;
  overflow: hidden;
}
.ps-body {
  display: flex;
  height: 100%;
  overflow: hidden;
}

/* ---------- 侧栏 ---------- */
.ps-side {
  width: var(--sidebar-w);
  flex: 0 0 var(--sidebar-w);
  border-right: 1px solid var(--line);
  background: var(--bg-2);
  overflow-y: auto;
  padding: var(--m-space-3) 0 var(--m-space-4);
}
.ps-side.is-closed {
  display: none;
}
.side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--m-space-1) var(--m-space-4) var(--m-space-3);
}
.side-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--fg);
}
.side-clear {
  border: 0;
  background: none;
  color: var(--fg-dim);
  font-size: 12px;
  cursor: pointer;
  padding: 0;
}
.side-clear:disabled {
  opacity: 0.4;
  cursor: default;
}
.side-sec {
  border-bottom: 1px solid var(--line);
}
.side-sec-head {
  width: 100%;
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  height: 38px;
  padding: 0 var(--m-space-4);
  border: 0;
  background: none;
  color: var(--fg);
  font-size: 13px;
  cursor: pointer;
}
.side-sec-name {
  flex: 1;
  text-align: left;
}
.side-badge {
  min-width: 16px;
  height: 16px;
  padding: 0 var(--m-space-1);
  border-radius: var(--m-radius-sm);
  background: var(--accent);
  color: var(--accent-on);
  font-size: 11px;
  line-height: 16px;
}
.side-arrow {
  color: var(--fg-dim);
  transition: transform 0.15s;
}
.side-arrow.is-open {
  transform: rotate(90deg);
}
.side-sec-body {
  padding: 2px var(--m-space-2) var(--m-space-2);
}
.side-item {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  height: 30px;
  padding: 0 var(--m-space-2);
  border-radius: var(--m-radius-sm);
  cursor: pointer;
  color: var(--fg);
  font-size: 12.5px;
}
.side-item:hover {
  background: var(--bg-3);
}
.side-item input {
  accent-color: var(--accent);
}
.side-item-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.side-item-count {
  color: var(--fg-dim);
  font-size: 12px;
}
.side-hint {
  margin: var(--m-space-3) var(--m-space-4) 0;
  color: var(--fg-dim);
  font-size: 11.5px;
  line-height: 1.6;
}

/* ---------- 主区 ---------- */
.ps-main {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  padding: 0 var(--m-space-4) var(--m-space-6);
}
.ps-toolbar {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: var(--m-space-3);
  height: 52px;
  background: var(--bg);
  border-bottom: 1px solid var(--line);
}
.tb-icon {
  width: 30px;
  height: 30px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.tb-search {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  width: 260px;
  height: 32px;
  padding: 0 var(--m-space-2);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg-dim);
}
.tb-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: none;
  color: var(--fg);
  font-size: 12.5px;
}
.tb-search-clear {
  border: 0;
  background: none;
  color: var(--fg-dim);
  cursor: pointer;
  padding: 0;
  display: inline-flex;
}
.tb-count {
  color: var(--fg-dim);
  font-size: 12.5px;
  white-space: nowrap;
}
.tb-spacer {
  flex: 1;
}
.tb-select {
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-2);
  height: 30px;
  padding: 0 var(--m-space-2);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg-dim);
  font-size: 12.5px;
}
.tb-label {
  white-space: nowrap;
}
.tb-select select {
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--fg);
  font-size: 12.5px;
  cursor: pointer;
}
.tb-zoom {
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-2);
  color: var(--fg-dim);
}
.tb-zoom input {
  width: 60px;
  accent-color: var(--accent);
}

.ps-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--m-space-2);
  padding: var(--m-space-3) 0 var(--m-space-1);
}
.ps-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-2);
  height: 26px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-md);
  background: var(--bg-2);
  color: var(--fg);
  font-size: 12px;
  cursor: pointer;
}
.ps-chip-x {
  color: var(--fg-dim);
}
.ps-chip--clear {
  color: var(--fg-dim);
}

.ps-state {
  padding: var(--m-space-8) 0;
  text-align: center;
  color: var(--fg-dim);
  font-size: 13px;
}
.state-retry {
  margin-top: var(--m-space-3);
  height: 30px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  cursor: pointer;
}

.ps-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--pcmin, 144px), 1fr));
  gap: var(--m-space-3);
  padding: var(--m-space-3) 0 var(--m-space-1);
}

.person-card {
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-md);
  background: var(--bg-2);
  color: var(--fg);
  cursor: pointer;
  overflow: hidden;
  text-align: left;
  transition: border-color 0.15s, transform 0.15s;
}
.person-card:hover {
  border-color: var(--accent);
  transform: translateY(-1px);
}
.pc-avatar {
  display: block;
  width: 100%;
  aspect-ratio: 1 / 1;
  background: var(--bg-3);
  overflow: hidden;
}
.pc-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.pc-initial {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 34px;
  font-weight: 600;
}
.pc-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: var(--m-space-3) var(--m-space-3) var(--m-space-3);
  min-height: 66px;
}
.pc-name {
  font-size: 13.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pc-alias {
  font-size: 12px;
  color: var(--fg-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pc-counts {
  font-size: 11.5px;
  color: var(--fg-dim);
}

.ps-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--m-space-1);
  padding: var(--m-space-4) 0 var(--m-space-2);
}
.pg-btn,
.pg-num {
  min-width: 28px;
  height: 28px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  font-size: 12px;
  cursor: pointer;
}
.pg-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.pg-num.is-active {
  border-color: var(--accent);
  color: var(--accent);
}
.pg-gap {
  padding: 0 var(--m-space-1);
  color: var(--fg-dim);
}
.pg-total {
  margin-left: var(--m-space-2);
  color: var(--fg-dim);
  font-size: 12px;
}

@media (max-width: 899px) {
  .ps-side {
    position: fixed;
    left: 0;
    top: var(--m-layout-head);
    bottom: 0;
    z-index: 20;
    transform: translateX(-100%);
    transition: transform 0.2s;
  }
  .ps-side:not(.is-closed) {
    transform: none;
  }
  .ps-toolbar {
    flex-wrap: wrap;
    height: auto;
    padding: var(--m-space-2) 0;
  }
  .tb-search {
    width: 100%;
    order: 3;
  }
}
</style>
