<!--
  MrdsTool.vue —— 「内容聚合」工具页（P6.110）

  路由：/tool/mrds
  后端：qtools-tool 的 WebPostController（/api/tool/web/posts | post/{id} | facets）
  数据：tool_web_post（外部站点条目索引，抓取自源站的标题 / 分类 / 标签 / 日期 / 封面）

  设计口径（用户口径）：
    · 内容是人家的，**承载页是我们的**：去广告、我们的分类标签搜索、我们的视图与播放器；
    · 播放地址是源站签名的 HLS（存不住），所以详情里先占位，等播放代理接上再真播。

  多视图：网格 / 竖版海报 / 列表 / 紧凑 —— 与人物墙同一套交互
  （顶部分段按钮、localStorage['ms.mrds.view'] 记住、地址栏 ?view= 可分享）。
-->
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ToolLayout from '@/layouts/ToolLayout.vue'
import request from '@/utils/request'
import { fetchUserFlags, fetchUserItems, markSeen, toggleFav, fetchViewedIds, markViewed } from '@/utils/webUserItem'
import { ownerHeaders, hasAccountToken } from '@/utils/webOwner'
import { currentScrollY } from '@/utils/scrollLock'
import { MRDS_LIST_STATE_KEY, MRDS_LIST_STATE_TTL } from '@/utils/mrdsListState'
import MrdsCalendar from './mrds/MrdsCalendar.vue'
import { reportToolVisit } from '@/api/tool.js'
import MrdsDetail from './mrds/MrdsDetail.vue'
import { ElMessage } from 'element-plus'
import { Search, Operation, ArrowDown, MagicStick, Star, StarFilled } from '@element-plus/icons-vue'

const SOURCE = 'mrds'
const router = useRouter()
const route = useRoute()
const VIEW_KEY = 'ms.mrds.view'
const VIEWS = [
  { value: 'big', label: '大卡', title: '一行 2~3 张，卡片与文字都放大（照着源站版式做的）' },
  { value: 'grid', label: '网格', title: '卡片网格（16:10 缩略图，信息最全）' },
  { value: 'poster', label: '海报', title: '竖版海报（2:3，图墙感最强）' },
  { value: 'list', label: '列表', title: '一行一条（缩略图 + 标题 + 标签 + 日期）' },
  { value: 'compact', label: '紧凑', title: '只有标题与标签，密度最高' }
]

const view = ref(readView())
/** 窄屏标记：抽屉宽度等需要按屏幕算，不能写死 px */
const isNarrow = ref(typeof window !== 'undefined' ? window.innerWidth <= 768 : false)
const drawerSize = computed(() => (isNarrow.value ? '100%' : '420px'))

function onResize() {
  isNarrow.value = window.innerWidth <= 768
}

/** 手机上「筛选」面板是否展开（桌面恒展开，靠 CSS 的 display: contents 兼容） */
const filtersOpen = ref(false)
/** 当前生效的额外筛选数量，显示在按钮上，避免"筛了却看不出来" */
const activeFilterCount = computed(() => {
  let n = 0
  if (dateAsFilter.value && (dateFrom.value || dateTo.value)) n += 1
  if (userFilter.value) n += 1
  if (tagsSelected.value.length) n += 1
  if (videoType.value || minVideos.value || orientation.value) n += 1
  return n
})
/** 列表空态文案：收藏/浏览有内容但被当前筛选裁空时，不要把原因说成\"还没收藏/没记录\" */
const emptyHint = computed(() => {
  const filtered = Boolean(q.value || category.value || tagsSelected.value.length
    || (dateAsFilter.value && (dateFrom.value || dateTo.value))
    || videoType.value || minVideos.value || orientation.value)
  if (userFilter.value === 'fav') return filtered ? '当前筛选下没有收藏' : '还没有收藏——点卡片右上角的 ☆ 收藏'
  if (userFilter.value === 'seen') return filtered ? '当前筛选下没有浏览记录' : '还没有浏览记录'
  return '没有匹配的条目'
})
/** 是否有任何筛选条件生效：生效时隐藏精选带与置顶块，把屏幕让给结果 */
const hasActiveFilter = computed(() => Boolean(
  q.value || category.value || tagsSelected.value.length || dateFrom.value || dateTo.value
  || videoType.value || minVideos.value || orientation.value || userFilter.value
))

const rows = ref([])
const total = ref(0)
const page = ref(1)
/** 当前列表窗口的起始页（跳转到深层后 > 1，此时上方还有更新的内容可加载） */
const pageStart = ref(1)
const size = ref(24)
const loading = ref(false)
const loadingMore = ref(false)
const listError = ref('')
let listSeq = 0
const USER_PAGE_SIZE = 60
const userPage = ref(1)
const q = ref('')
const category = ref('')
/** 多选标签（OR）：切片里的前 8 个热标签 + 抽屉里的全部标签共用这一个集合 */
const tagsSelected = ref([])
/** 标签黑名单（服务端持久化，过滤在 SQL 层完成） */
const blockedTags = ref([])
const tagDrawer = ref(false)
const tagQuery = ref('')
const tagSearchRows = ref([])
const tagSearchTotal = ref(0)
const tagSearchLoading = ref(false)
const tagSearchError = ref('')
const tagCountCache = reactive({})
const blockingTag = ref('')
let tagSearchSeq = 0
let tagSearchTimer = 0
const HOT_TAG_COUNT = 8
/** 日期范围（YYYY-MM-DD）：空 = 全部时间。支持精确到日，也支持按月整段 */
const dateFrom = ref('')
const dateTo = ref('')
/** 当前是"跳到某一天"而不是过滤：用于显示提示条 */
const dateJumped = ref('')
/** 自定义月历：是否展开 / 每天的条数 */
const calOpen = ref(false)
const calMonth = ref('')
const monthCounts = reactive({})
const dayCounts = computed(() => {
  const all = {}
  for (const key of Object.keys(monthCounts)) Object.assign(all, monthCounts[key])
  return all
})
const dayCountsError = ref('')
const dayCountsLoading = ref(false)
let dayCountsSeq = 0
let dayCountsTimer = 0
/** 「只看这段时间」开关：打开后日期区间同时也作为过滤条件 */
const dateAsFilter = ref(false)
/** 内容类型：''=全部 / video=有视频 / image=纯图文 */
const videoType = ref('')
/** 视频数量下限：''=不限 / 1 / 2 / 3 */
const minVideos = ref('')
/** 方向：'' 全部 / 'l' 横屏 / 'p' 竖屏（只有已判定方向的条目能筛） */
const orientation = ref('')
const orientationHint = '只筛已判定方向的条目：比例来自 ffprobe 探测，或图集第一张的尺寸；其余仍留在「全部」'

function orientationCount(key) {
  const hit = (facets.orientations || []).find((x) => String(x.o || '') === key)
  const n = hit ? Number(hit.c || 0) : 0
  return n ? '（' + n + '）' : ''
}

/** 高级筛选（内容类型 / 视频数量）默认收起，不占界面 */
/** 选择器模式：day=按日 daterange / month=按月 monthrange */
const dateMode = ref('day')
const datePickerValue = ref(null)
const facets = reactive({ categories: [], tags: [], dates: [], orientations: [], dated: 0, total: 0, tagTotal: 0 })
let facetsSeq = 0
const facetsError = ref('')
/** 收藏 / 看过（只存 id，前端打标记） */
const favIds = ref(new Set())
const seenIds = ref(new Set())
/** 额外过滤：'' 全部 / 'fav' 只看收藏 / 'unseen' 只看没看过的 */
const userFilter = ref('')
/** 有内容的日期集合（yyyy-MM-dd）：选择器据此把空日期置灰 */
const dateHave = computed(() => new Set((facets.dates || []).map((x) => String(x.date || x.DATE || ''))))
/** 首页精选（源站编辑挑的那批）。折叠时只露前 10 条，展开显示全部 */
const FEATURED_COLLAPSED = 10
const featured = ref([])
const featuredOpen = ref(false)
/** 分类页顶部置顶（每日大赛那条 feed 的前 3 条） */
const pinned = ref([])

// stack：同弹窗内的后退栈（合集 → 链接帖 → …），每层一个 MrdsDetail 实例（v-for 保留，不销毁）
const detail = reactive({ open: false, row: null, stack: [], seq: 0 })

/**
 * 正在从整页返回恢复列表：期间隐藏内容，避免先闪一下顶部再跳到位。
 * 初值必须表示「这次真的能恢复」：以前只看 URL 上的 restore=1，
 * 于是没有快照的返回（下载记录进详情、直接打开或刷新详情页）也会进入骨架屏状态，
 * 而复位只写在「有快照」那条分支里 —— 整页永久 opacity:0，只剩骨架屏，只能刷新。
 */
// 快照 key 必须在 bootSnapshot 之前初始化：readListState 内部读它，
// 放到后面会命中 TDZ（被 readListState 自己的 try/catch 吞成 null，恢复悄悄失效）。
const LIST_STATE_KEY = MRDS_LIST_STATE_KEY
const bootSnapshot = readListState()
const bootFreshReturn = Boolean(bootSnapshot && bootSnapshot.at && Date.now() - Number(bootSnapshot.at) < MRDS_LIST_STATE_TTL)
const bootRestore = Boolean(bootSnapshot && Number(bootSnapshot.page) >= 1 && ((route.query && route.query.restore === '1') || bootFreshReturn))
const restoring = ref(bootRestore)

// ========== 上次浏览位置 ==========
// 只记"最后点开的那条"的 id/标题：刷新或几天后再来，能一键定位回去，
// 不用靠记忆往下翻几百条。滚动位置另外记一份，用于普通刷新时恢复。
/** 从「展开整页」跳走再回来时，用它把列表原样恢复（已加载的条目、滚动位置） */
const LAST_SEEN_KEY = 'ms.mrds.lastSeen'
/** 滚动锚点：视口最上方那张卡 + 它距视口顶的像素，用于还原"滑到哪儿了" */
const ANCHOR_KEY = 'ms.mrds.scrollAnchor'
const lastSeen = ref(null)
const locating = ref(false)
const anchorRestored = ref(null)
/** 待确认的"上次浏览位置"（只提示，不自动跳） */
const lastAnchor = ref(null)
/** 回到顶部按钮：滚过一屏才出现，免得一进页面就挡内容 */
const showTopBtn = ref(false)

/* ===== 已浏览（2026-12-31 终版）：帖子级累计停留 + 右侧按行着色 =====
 * 用户口径：
 *  - 底层按「帖子」记：卡片露出视口面积 ≥ 80% 才算「在视口」，按 250ms 累计可见时间；
 *  - 单帖阈值动态 = 0.5s × 视口内帖子数 N，限幅 [1.5s, 12s]（一屏 6 条 → 3s，一屏 18 条 → 9s）；
 *  - 累计达标 → 该帖记「已浏览」；与「看过 seen」（点开详情才标）是两套，卡片上不做任何标记；
 *  - 持久化跟账号走：登录 → 后端 /tool/web/viewed（账号级，刷新/重启/换设备都在）；未登录 → localStorage 兜底；
 *  - 展示：内容区右侧竖线与当前已加载列表等高（随无限加载延长）；按「行」切段，
 *    该行已浏览帖子数 > 该行总数的一半 → 绿，否则灰；切视图 / 缩放 / 加载更多都按帖子集合重新分组现算。
 */
const VIEWED_KEY = 'ms.mrds.viewed'
const VIEWED_BASE_MS = 500
const VIEWED_MIN_MS = 1500
const VIEWED_MAX_MS = 12000
const VIEWED_TICK_MS = 250
const VIEWED_VISIBLE_RATIO = 0.8
const viewedIds = ref(new Set())
const readLineBox = ref({ top: 0, height: 0 })
const readSegs = ref([])
const listWrapRef = ref(null)
const viewedVisible = new Map()
const viewedDwell = new Map()
const viewedChecked = new Set()
const viewedPendingSync = new Set()
let viewedTickTimer = 0
let viewedLastTick = 0
let viewedSyncTimer = 0
let viewedIO = null
let readLineRO = null
let readLineRaf = 0
let viewedTickCount = 0

function readViewedLocal() {
  try {
    const raw = window.localStorage.getItem(VIEWED_KEY)
    const arr = raw ? JSON.parse(raw) : []
    return Array.isArray(arr) ? arr.map(Number).filter((n) => Number.isFinite(n) && n > 0) : []
  } catch (err) {
    return []
  }
}

/** 匿名兜底：追加写 localStorage（最多保留最近 20000 个 id） */
function saveViewedLocal(ids) {
  try {
    const cur = new Set(readViewedLocal())
    for (const raw of ids) {
      const n = Number(raw)
      if (Number.isFinite(n) && n > 0) cur.add(n)
    }
    const arr = Array.from(cur)
    window.localStorage.setItem(VIEWED_KEY, JSON.stringify(arr.length > 20000 ? arr.slice(arr.length - 20000) : arr))
  } catch (err) {
    /* 隐私模式 / 存满了：忽略 */
  }
}

function scheduleViewedSync() {
  if (viewedSyncTimer) return
  viewedSyncTimer = window.setTimeout(flushViewedSync, 900)
}
async function flushViewedSync() {
  viewedSyncTimer = 0
  if (!hasAccountToken() || !viewedPendingSync.size) return
  const ids = Array.from(viewedPendingSync).slice(0, 500)
  try {
    await markViewed(ids)
    for (const id of ids) viewedPendingSync.delete(id)
  } catch (err) {
    /* 上报失败：留着，下次再传 */
  }
  if (viewedPendingSync.size) scheduleViewedSync()
}

/** 本地记一批「已浏览」：登录 → 排队上报；匿名 → 写 localStorage 兜底 */
function addViewedIds(ids) {
  if (!ids || !ids.length) return
  const next = new Set(viewedIds.value)
  const added = []
  for (const raw of ids) {
    const id = Number(raw)
    if (!Number.isFinite(id) || id <= 0 || next.has(id)) continue
    next.add(id)
    added.push(id)
  }
  if (!added.length) return
  viewedIds.value = next
  if (hasAccountToken()) {
    for (const id of added) viewedPendingSync.add(id)
    scheduleViewedSync()
  } else {
    saveViewedLocal(added)
  }
  scheduleReadLine()
}

/** 登录态：向服务端查询当前已加载的帖子里哪些以前已经记过「已浏览」（按 200 个一批问） */
async function syncViewedStatus(list) {
  if (!hasAccountToken() || !Array.isArray(list) || !list.length) return
  const ids = []
  for (const r of list) {
    const id = Number(r && r.id)
    if (!Number.isFinite(id) || id <= 0) continue
    if (viewedIds.value.has(id) || viewedChecked.has(id)) continue
    viewedChecked.add(id)
    ids.push(id)
  }
  if (!ids.length) return
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200)
    try {
      const data = unwrap(await fetchViewedIds(chunk)) || {}
      const found = Array.isArray(data.viewed) ? data.viewed.map(Number) : []
      if (found.length) {
        const next = new Set(viewedIds.value)
        let changed = false
        for (const id of found) {
          if (!next.has(id)) { next.add(id); changed = true }
        }
        if (changed) {
          viewedIds.value = next
          scheduleReadLine()
        }
      }
    } catch (err) {
      for (const id of chunk) viewedChecked.delete(id)
    }
  }
}

/** 盯当前视图里的卡片：露出面积 ≥ 80% 才算在视口。rows / 视图变化后重绑（旧卡片可能已卸载） */
function bindViewedObserver() {
  const wrap = listWrapRef.value
  if (!wrap || typeof IntersectionObserver === 'undefined') return
  if (!viewedIO) {
    viewedIO = new IntersectionObserver((entries) => {
      const wrap = listWrapRef.value
      for (const en of entries) {
        const el = en.target
        if (!el || !el.isConnected || (wrap && !wrap.contains(el))) continue
        const id = Number(el.getAttribute && el.getAttribute('data-post-id'))
        if (!Number.isFinite(id) || id <= 0) continue
        if (en.isIntersecting && en.intersectionRatio >= VIEWED_VISIBLE_RATIO) viewedVisible.set(id, en.intersectionRatio)
        else viewedVisible.delete(id)
      }
    }, { threshold: [0, VIEWED_VISIBLE_RATIO, 1] })
  }
  viewedIO.disconnect()
  viewedVisible.clear()
  wrap.querySelectorAll('[data-post-id]').forEach((el) => viewedIO.observe(el))
}

/** 250ms 一跳：给视口内还没记已浏览的帖子累计可见时间，达到动态阈值就标记 */
function viewedTick() {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const dt = Math.min(VIEWED_TICK_MS * 2, Math.max(0, now - viewedLastTick))
  viewedLastTick = now
  if (detail.open || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return
  const n = viewedVisible.size
  if (!n) return
  const threshold = Math.min(VIEWED_MAX_MS, Math.max(VIEWED_MIN_MS, VIEWED_BASE_MS * n))
  const marks = []
  for (const id of viewedVisible.keys()) {
    if (viewedIds.value.has(id)) continue
    const acc = (viewedDwell.get(id) || 0) + dt
    viewedDwell.set(id, acc)
    if (acc >= threshold) marks.push(id)
  }
  viewedTickCount += 1
  window.__mrViewed = { n, threshold, viewed: viewedIds.value.size, tick: viewedTickCount }
  if (marks.length) {
    for (const id of marks) viewedDwell.delete(id)
    addViewedIds(marks)
  }
}

/** 按当前布局的「行」重新算竖线：该行已浏览占比 > 50% 绿段 */
function scheduleReadLine() {
  if (typeof window === 'undefined' || readLineRaf) return
  readLineRaf = window.requestAnimationFrame(() => {
    readLineRaf = 0
    recalcReadLine()
  })
}
function recalcReadLine() {
  const wrap = listWrapRef.value
  if (!wrap) {
    readLineBox.value = { top: 0, height: 0 }
    readSegs.value = []
    return
  }
  const cards = Array.from(wrap.querySelectorAll('[data-post-id]'))
  const wrapTop = wrap.getBoundingClientRect().top
  const rows = []
  for (const el of cards) {
    const r = el.getBoundingClientRect()
    if (!r.width && !r.height) continue
    const top = r.top - wrapTop
    const bottom = r.bottom - wrapTop
    const id = Number(el.getAttribute('data-post-id'))
    const seen = viewedIds.value.has(id)
    const last = rows[rows.length - 1]
    if (last && Math.abs(top - last.top) <= 4) {
      last.total += 1
      if (seen) last.viewed += 1
      if (bottom > last.bottom) last.bottom = bottom
    } else {
      rows.push({ top, bottom, total: 1, viewed: seen ? 1 : 0 })
    }
  }
  if (!rows.length) {
    readLineBox.value = { top: 0, height: 0 }
    readSegs.value = []
    return
  }
  const segs = []
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]
    const end = i + 1 < rows.length ? rows[i + 1].top : row.bottom
    // 严格过半才算绿：2/6=33% 灰，3/6=50% 灰，4/6=67% 绿
    if (row.viewed * 2 > row.total) segs.push({ top: row.top, height: Math.max(0, end - row.top) })
  }
  const lineTop = rows[0].top
  const lineBottom = rows[rows.length - 1].bottom
  readLineBox.value = { top: lineTop, height: Math.max(0, lineBottom - lineTop) }
  readSegs.value = segs.map((s) => ({ top: s.top - lineTop, height: s.height }))
}
function onViewedResize() {
  scheduleReadLine()
}

// rows / 视图 / 看过集合变化：重绑 observer + 重算竖线；rows 变了登录态再向服务端对一次已浏览状态
// （用 ref 本身而不是 visibleRows 计算属性：block 在 setup 前部，取 visibleRows 会踩 TDZ）
watch([rows, view, seenIds, userFilter], async () => {
  await nextTick()
  bindViewedObserver()
  scheduleReadLine()
}, { flush: 'post' })
watch(rows, (list) => {
  if (hasAccountToken()) syncViewedStatus(list)
}, { flush: 'post' })

function readView() {
  if (typeof window === 'undefined') return 'grid'
  const raw = String(window.location.hash || '').replace(/^#/, '')
  try {
    const fromHash = new URLSearchParams(raw).get('view')
    if (fromHash && VIEWS.some((v) => v.value === fromHash)) return fromHash
  } catch (err) {
    /* hash 不是 query 形态：忽略 */
  }
  try {
    const stored = window.localStorage.getItem(VIEW_KEY)
    if (stored && VIEWS.some((v) => v.value === stored)) return stored
  } catch (err) {
    /* 隐私模式忽略 */
  }
  return 'grid'
}

function setView(value) {
  if (!VIEWS.some((v) => v.value === value) || value === view.value) return
  view.value = value
  try {
    window.localStorage.setItem(VIEW_KEY, value)
  } catch (err) {
    /* 存不进去只影响下次打开 */
  }
  if (typeof window !== 'undefined' && window.history) {
    const params = new URLSearchParams(String(window.location.hash || '').replace(/^#/, ''))
    params.set('view', value)
    try {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + '#' + params.toString())
    } catch (err) {
      /* 无 history API：hash 不写 */
    }
  }
}

function ymd(d) {
  const p = (n) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}

/** 某月最后一天：按月筛选时把整月展开成 from/to，后端只认日期区间 */
function monthEnd(d) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0)
}

/** 这个月里有没有任何可用日期（按月模式用） */
function monthHasDate(d) {
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  for (const key of dateHave.value) {
    const parts = key.split('-')
    if (Number(parts[0]) === y && Number(parts[1]) === m) return true
  }
  return false
}

/** Element Plus 的 disabled-date：返回 true 表示该日期不可选（没有内容的日期置灰） */
function isDateDisabled(d) {
  if (!dateHave.value.size) return false
  if (dateMode.value === 'month') return !monthHasDate(d)
  return !dateHave.value.has(ymd(d))
}

/** 「多久之前」：两条悬浮提示（上次看到 / 上次浏览）共用同一口径——不设过期，所以必须写清时间；<1 分钟或没有时间戳一律「刚刚」 */
function agoText(at) {
  if (!at) return '刚刚'
  const mins = Math.floor((Date.now() - at) / 60000)
  if (mins < 1) return '刚刚'
  if (mins < 60) return mins + ' 分钟前'
  const hours = Math.floor(mins / 60)
  if (hours < 24) return hours + ' 小时前'
  const days = Math.floor(hours / 24)
  return days < 30 ? days + ' 天前' : Math.floor(days / 30) + ' 个月前'
}

/** 上次浏览位置（滚动锚点）是多久以前 */
const anchorAgo = computed(() => agoText(lastAnchor.value && lastAnchor.value.at))

const anchorTitle = computed(() => {
  const a = lastAnchor.value
  if (!a) return ''
  const row = rows.value.find((r) => Number(r.id) === Number(a.id))
  return (row && row.title) || a.title || ''
})

function dismissAnchor() {
  lastAnchor.value = null
  try { window.localStorage.removeItem(ANCHOR_KEY) } catch (err) { /* 忽略 */ }
}

async function jumpToAnchor() {
  const a = lastAnchor.value
  if (!a || locating.value) return
  locating.value = true
  try {
    const ok = await focusPost(a.id, { silent: false, top: typeof a.top === 'number' ? a.top : undefined })
    if (ok) {
      anchorRestored.value = { at: a.at || Date.now() }
      lastAnchor.value = null
    }
  } finally {
    locating.value = false
  }
}

/** 「多久之前」：隔得越久越需要这个提示（不做 30 天过期，所以必须写清是什么时候的） */
const lastSeenAgo = computed(() => agoText(lastSeen.value && lastSeen.value.at))

const hotTags = computed(() => (facets.tags || []).slice(0, HOT_TAG_COUNT))
const tagTotalDisplay = computed(() => Number(facets.tagTotal) || (facets.tags || []).length)
const drawerTags = computed(() => (tagQuery.value.trim() ? tagSearchRows.value : (facets.tags || [])))
const selectedTagObjects = computed(() => tagsSelected.value.map((name) => ({
  name,
  count: Object.prototype.hasOwnProperty.call(tagCountCache, name) ? tagCountCache[name] : null
})))
const userMode = computed(() => userFilter.value === 'fav' || userFilter.value === 'seen')

/** 多选标签：包含任一即可（OR） */
function toggleTag(name) {
  const list = tagsSelected.value.slice()
  const i = list.indexOf(name)
  if (i >= 0) list.splice(i, 1)
  else {
    if (list.length >= 20) {
      ElMessage.warning('最多选择 20 个标签')
      return
    }
    list.push(name)
  }
  tagsSelected.value = list
  applyFilterChange()
}

function clearTags() {
  if (!tagsSelected.value.length) return
  tagsSelected.value = []
  applyFilterChange()
}

/** 屏蔽 / 取消屏蔽：写库 → 重拉 facets、列表、日历与抽屉里的搜索结果 */
async function toggleBlockTag(name) {
  if (blockingTag.value) return
  const blocked = blockedTags.value.includes(name)
  blockingTag.value = name
  try {
    const res = await request({
      url: '/tool/web/tag-blocks',
      method: 'post',
      silent: true,
      headers: ownerHeaders(),
      params: { tag: name, on: blocked ? 0 : 1 }
    })
    const data = unwrap(res) || {}
    if (!data.ok) {
      ElMessage.error('屏蔽失败：' + (data.error || '归属键无效或标签不合法'))
      return
    }
    blockedTags.value = Array.isArray(data.tags) ? data.tags : blockedTags.value
    if (!blocked) tagsSelected.value = tagsSelected.value.filter((t) => t !== name)
  } catch (err) {
    ElMessage.error('屏蔽失败：' + ((err && err.message) || '网络异常'))
    return
  } finally {
    blockingTag.value = ''
  }
  loadFacets()
  loadFeatured()
  loadPinned()
  await applyFilterChange()
  if (tagDrawer.value && tagQuery.value.trim()) runTagSearch()
}

function isUserMode() {
  return userMode.value
}

/** 所有列表请求共用的筛选参数（不再发送旧的单值 tag） */
function filterParams(extra = {}) {
  const bounds = dateBounds()
  return {
    source: SOURCE,
    q: q.value || undefined,
    category: category.value || undefined,
    tags: tagsSelected.value.length ? tagsSelected.value.join(',') : undefined,
    dateFrom: bounds.from,
    dateTo: bounds.to,
    videoType: bounds.videoType,
    minVideos: bounds.minVideos,
    orientation: bounds.orientation,
    ...extra
  }
}

async function reloadList() {
  if (userMode.value) await loadUserList(userFilter.value, false)
  else await load(true)
}

/** 筛选变化：清掉旧日历缓存并重拉列表；收藏/浏览模式下重载 user-items */
async function applyFilterChange() {
  dateJumped.value = ''
  // 非「只看这段时间」时，日期只是上一次的跳转锚点；切换其它筛选后不再展示它
  if (!dateAsFilter.value) {
    dateFrom.value = ''
    dateTo.value = ''
    datePickerValue.value = null
  }
  invalidateDayCounts()
  await reloadList()
}

/**
 * 列表请求的筛选参数。
 *
 * 日期**不再作为过滤条件**下发：它现在是"跳到那一天的位置"，
 * 过滤会把结果裁掉，反而不符合"我就想看那段时间附近有什么"的用法。
 */
function dateBounds() {
  const filterMode = dateAsFilter.value
  return {
    from: filterMode ? (dateFrom.value || undefined) : undefined,
    to: filterMode ? (dateTo.value || undefined) : undefined,
    videoType: videoType.value || undefined,
    minVideos: minVideos.value === '' ? undefined : Number(minVideos.value),
  orientation: orientation.value || undefined
  }
}

/** 日期选择器回调：按日直接用；按月展开成整月（例：2025-11 → 2025-11-01 ~ 2025-11-30） */
async function onDatePick(val) {
  // 收藏/浏览模式下日期跳转不可用；先拦截，别让选择器把日期写进状态条造成"像已生效"
  if (!dateAsFilter.value && userMode.value) {
    warnUserModeDateJump()
    return
  }
  datePickerValue.value = val
  if (!val || !val.length) {
    dateFrom.value = ''
    dateTo.value = ''
  } else if (dateMode.value === 'day') {
    dateFrom.value = ymd(val[0])
    dateTo.value = ymd(val[1])
  } else {
    dateFrom.value = ymd(new Date(val[0].getFullYear(), val[0].getMonth(), 1))
    dateTo.value = ymd(monthEnd(val[1]))
  }
  if (dateAsFilter.value) {
    await applyFilterChange()
    dateJumped.value = dateFrom.value || ''
  } else {
    await jumpToDate(dateFrom.value)
  }
}

/**

/**
 * 跳到某个日期在列表里的位置（不过滤）。
 * 后端按"该日期之后有多少条 / 每页条数"算出页码，前端取那一页并对齐到当天的第一条。
 */
/** 月历切到哪个月，就拉哪个月的每日数量（组件挂载时会先触发一次） */

function monthRange(month) {
  const [y, m] = String(month || '').split('-').map(Number)
  if (!y || !m) return null
  const mm = String(m).padStart(2, '0')
  const last = new Date(y, m, 0).getDate()
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, '0')}` }
}

/** 筛选变化时清掉旧的月历结果；如果日历正开着，立刻按新筛选重拉当前月 */
function invalidateDayCounts() {
  for (const key of Object.keys(monthCounts)) delete monthCounts[key]
  dayCountsSeq += 1
  if (dayCountsTimer) { clearTimeout(dayCountsTimer); dayCountsTimer = 0 }
  dayCountsError.value = ''
  dayCountsLoading.value = false
  if (calOpen.value && calMonth.value) loadDayCounts(calMonth.value)
}

/** 拉取某个月每天的条数（带筛选 + 独立请求序号 + 防抖） */
function loadDayCounts(month) {
  const range = monthRange(month)
  if (!range) return
  if (dayCountsTimer) { clearTimeout(dayCountsTimer); dayCountsTimer = 0 }
  const seq = ++dayCountsSeq
  dayCountsError.value = ''
  dayCountsLoading.value = true
  dayCountsTimer = setTimeout(async () => {
    dayCountsTimer = 0
    try {
      const data = unwrap(await request({
        url: '/tool/web/day-counts',
        method: 'get',
        silent: true,
        headers: ownerHeaders(),
        params: filterParams({ from: range.from, to: range.to })
      })) || {}
      if (seq !== dayCountsSeq) return
      const map = {}
      for (const row of data.rows || []) map[row.day] = Number(row.c) || 0
      monthCounts[month] = map
    } catch (err) {
      if (seq !== dayCountsSeq) return
      delete monthCounts[month]
      dayCountsError.value = '日历数量加载失败：' + ((err && err.message) || '请求失败')
    } finally {
      if (seq === dayCountsSeq) dayCountsLoading.value = false
    }
  }, 120)
}

/** 月历已选区间（v-model） */
const calRange = ref([])

/** 月历选择回调：第一个日期就是跳转目标 */
async function onCalendarPick(range) {
  if (!range || !range.length) return
  if (!dateAsFilter.value && userMode.value) {
    warnUserModeDateJump()
    return
  }
  dateFrom.value = range[0]
  dateTo.value = range.length > 1 ? range[range.length - 1] : range[0]
  datePickerValue.value = null
  calOpen.value = false
  if (dateAsFilter.value) {
    await applyFilterChange()
    dateJumped.value = dateFrom.value
  } else {
    await jumpToDate(dateFrom.value)
  }
}

/** 「只看这段时间」开关：关掉时把日期从过滤条件里摘掉并回到跳转语义 */
async function onDateFilterToggle() {
  if (dateAsFilter.value) {
    await applyFilterChange()
    dateJumped.value = dateFrom.value || ''
    return
  }
  invalidateDayCounts()
  await jumpToDate(dateFrom.value)
}

/** 月历切到哪个月，就拉哪个月的每日数量（首月由组件挂载时的 month 事件触发） */
async function onCalendarMonth(month) {
  if (!month) return
  calMonth.value = month
  if (!monthCounts[month] || dayCountsError.value) loadDayCounts(month)
}

function warnUserModeDateJump() {
  ElMessage.info('收藏/浏览记录模式下不支持日期跳转，请先切回「全部」')
}

async function jumpToDate(day) {
  if (userMode.value) {
    warnUserModeDateJump()
    return
  }
  if (!day) {
    await loadPage(1)
    return
  }
  locating.value = true
  try {
    const loc = unwrap(await request({
      url: '/tool/web/locate-date',
      method: 'get',
      silent: true,
      headers: ownerHeaders(),
      params: filterParams({ date: day, size: size.value })
    })) || {}
    if (loc.found === false || loc.anchorId == null) {
      ElMessage.info('这一天在当前筛选下没有内容')
      return
    }
    const targetPage = Number(loc.page) || 1
    // 后端已经把"那天（含）之前最新的一条"的 id 给出来了，直接对齐它最准。
    // 之前是在前端按 publishedAt 匹配：那是源站文案（"10 月 7 日"），取数字得到 107，
    // 于是一进页面就匹配到第一行，永远对齐到页首（用户看到的"跳到 10 月 7 日"就是这么来的）。
    const anchorId = Number(loc.anchorId)
    const ok = await loadPage(targetPage)
    if (!ok) return
    await nextTick()
    const hit = rows.value.find((r) => Number(r.id) === anchorId)
      || rows.value.find((r) => r.publishedTs && r.publishedTs <= day)
    if (hit) {
      suppressUpUntil = Date.now() + 2600
      userScrolled = false
      alignToTarget(hit.id, Math.round(window.innerHeight * 0.2), 1400)
      dateJumped.value = day
    } else {
      ElMessage.info('已定位到该日期所在页，但没有找到对应条目')
    }
  } catch (err) {
    ElMessage.error('跳转到该日期失败：' + ((err && err.message) || '网络异常'))
  } finally {
    locating.value = false
  }
}

/** 窄屏的两个单值选择器：把 dateFrom/dateTo 反显成 Date，选完直接落到同一套状态上 */
/** 行内样式最稳：Element 的 .el-input 自带 width:100%，用 class 会被各种优先级纠缠 */
const halfPickerStyle = { width: 'auto', flex: '1 1 0', minWidth: '0' }

const mobileFromDate = computed(() => (dateFrom.value ? new Date(dateFrom.value + 'T00:00:00') : null))
const mobileToDate = computed(() => (dateTo.value ? new Date(dateTo.value + 'T00:00:00') : null))

async function onMobileFrom(val) {
  if (!val) {
    dateFrom.value = ''
  } else {
    dateFrom.value = dateMode.value === 'day' ? ymd(val) : ymd(new Date(val.getFullYear(), val.getMonth(), 1))
  }
  // 起点晚于终点时把终点顶上去，避免"空结果"让人以为坏了
  if (dateFrom.value && dateTo.value && dateFrom.value > dateTo.value) dateTo.value = dateFrom.value
  await applyFilterChange()
}

async function onMobileTo(val) {
  if (!val) {
    dateTo.value = ''
  } else {
    dateTo.value = dateMode.value === 'day' ? ymd(val) : ymd(monthEnd(val))
  }
  if (dateFrom.value && dateTo.value && dateFrom.value > dateTo.value) dateFrom.value = dateTo.value
  await applyFilterChange()
}

/** 按日 / 按月 切换：取值语义不同，切换时清空避免误解 */
function setDateMode(mode) {
  if (dateMode.value === mode) return
  dateMode.value = mode
  datePickerValue.value = null
  dateFrom.value = ''
  dateTo.value = ''
}

/** 从"跳到某天"回到最新内容 */
async function backToLatestFromDate() {
  dateJumped.value = ''
  dateFrom.value = ''
  dateTo.value = ''
  calRange.value = []
  await backToLatest()
}

async function clearDate() {
  dateJumped.value = ''
  calRange.value = []
  dateFrom.value = ''
  dateTo.value = ''
  datePickerValue.value = null
  await applyFilterChange()
}

const dateLabel = computed(() => {
  if (!dateFrom.value && !dateTo.value) return ''
  return (dateFrom.value || '…') + ' ~ ' + (dateTo.value || '…')
})

/** 当前页里还没有详情的条目 → 交给 sidecar 串行抓；抓完静默换图 */
let prefetchTimer = null

async function prefetchVisible() {
  const ids = rows.value.filter((r) => Number(r.hasDetail) === 0).map((r) => r.id).slice(0, 24)
  if (!ids.length) return
  try {
    await request({ url: '/tool/web/prefetch', method: 'post', data: { ids, priority: 'view' }, silent: true })
  } catch (err) {
    return
  }
  if (prefetchTimer) return
  let rounds = 0
  prefetchTimer = setInterval(async () => {
    rounds += 1
    // 用户已经往下翻页了就别再刷第一页（会打断阅读）；预取在后台继续，下次进来就有图
    const stillPending = rows.value.some((r) => Number(r.hasDetail) === 0)
    if (rounds > 8 || !stillPending || page.value > 1 || loading.value) {
      clearInterval(prefetchTimer)
      prefetchTimer = null
      return
    }
    await reloadList()
  }, 12000)
}

function unwrap(body) {
  if (body && typeof body === 'object' && typeof body.code === 'number') return body.data
  return body
}

async function load(reset) {
  if (!reset && (loading.value || loadingMore.value)) return
  const target = reset ? 1 : page.value + 1
  const seq = ++listSeq
  if (reset) { loading.value = true; loadingMore.value = false; listError.value = '' }
  else { loadingMore.value = true }
  try {
    const data = unwrap(await request({
      url: '/tool/web/posts',
      method: 'get',
      silent: true,
      // 带归属键：服务端据此应用标签黑名单（不带等于屏蔽无效）
      headers: ownerHeaders(),
      params: filterParams({ page: target, size: size.value })
    })) || {}
    if (seq !== listSeq) return
    const list = Array.isArray(data.rows) ? data.rows : []
    if (reset) {
      rows.value = list
    } else {
      const seen = new Set(rows.value.map((r) => String(r.id)))
      rows.value = rows.value.concat(list.filter((r) => !seen.has(String(r.id))))
    }
    total.value = Number(data.total) || 0
    page.value = target
    if (reset) pageStart.value = 1
    prefetchVisible()
  } catch (err) {
    if (seq !== listSeq) return
    if (reset) rows.value = []
    listError.value = '条目加载失败：' + ((err && err.message) || '请求失败')
  } finally {
    if (seq === listSeq) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

/** 精选带：源站首页那批编辑精选。数据量小（30 条），单独拉一次就够 */
async function loadFeatured() {
  try {
    const data = unwrap(await request({
      url: '/tool/web/posts',
      method: 'get',
      silent: true,
      headers: ownerHeaders(),
      params: { source: SOURCE, page: 1, size: 30, featured: 'home' }
    })) || {}
    featured.value = Array.isArray(data.rows) ? data.rows : []
    void 0
  } catch (err) {
    featured.value = []
  }
}

/** 置顶块：源站每日大赛分类页顶部固定那 3 条，只在选中该分类时展示 */
async function loadPinned() {
  try {
    const data = unwrap(await request({
      url: '/tool/web/posts',
      method: 'get',
      silent: true,
      headers: ownerHeaders(),
      params: { source: SOURCE, page: 1, size: 3, featured: 'pinned' }
    })) || {}
    pinned.value = Array.isArray(data.rows) ? data.rows : []
  } catch (err) {
    pinned.value = []
  }
}

async function loadUserFlags() {
  try {
    const data = unwrap(await fetchUserFlags()) || {}
    favIds.value = new Set((data.fav || []).map(Number))
    seenIds.value = new Set((data.seen || []).map(Number))
  } catch (err) {
    favIds.value = new Set()
    seenIds.value = new Set()
  }
}

async function loadFacets() {
  const seq = ++facetsSeq
  try {
    const data = unwrap(await request({
      url: '/tool/web/facets',
      method: 'get',
      silent: true,
      headers: ownerHeaders(),
      params: { source: SOURCE }
    })) || {}
    if (seq !== facetsSeq) return
    facets.categories = Array.isArray(data.categories) ? data.categories : []
    facets.tags = Array.isArray(data.tags) ? data.tags : []
    for (const t of facets.tags) tagCountCache[t.name] = Number(t.count) || 0
    facets.tagTotal = Number(data.tagTotal) || facets.tags.length
    facets.dates = Array.isArray(data.dates) ? data.dates : []
    facets.orientations = Array.isArray(data.orientations) ? data.orientations : []
    blockedTags.value = Array.isArray(data.blockedTags) ? data.blockedTags : []
    if (blockedTags.value.length) {
      const blockedSet = new Set(blockedTags.value)
      tagsSelected.value = tagsSelected.value.filter((t) => !blockedSet.has(t))
    }
    facets.dated = Number(data.dated) || 0
    facets.total = Number(data.total) || 0
    facetsError.value = ''
  } catch (err) {
    if (seq !== facetsSeq) return
    facetsError.value = '标签统计加载失败，点击重试'
  }
}

/** 抽屉里的全量标签搜索（250ms 防抖 + 独立序号，旧响应不覆盖新输入） */
function scheduleTagSearch() {
  if (tagSearchTimer) { clearTimeout(tagSearchTimer); tagSearchTimer = 0 }
  const kw = tagQuery.value.trim()
  const seq = ++tagSearchSeq
  if (!kw) {
    tagSearchRows.value = []
    tagSearchTotal.value = 0
    tagSearchError.value = ''
    tagSearchLoading.value = false
    return
  }
  tagSearchLoading.value = true
  tagSearchError.value = ''
  tagSearchTimer = setTimeout(() => { tagSearchTimer = 0; runTagSearch(seq) }, 250)
}

async function runTagSearch(seqArg) {
  const kw = tagQuery.value.trim()
  const seq = typeof seqArg === 'number' ? seqArg : ++tagSearchSeq
  if (!kw) {
    tagSearchRows.value = []
    tagSearchTotal.value = 0
    tagSearchError.value = ''
    tagSearchLoading.value = false
    return
  }
  tagSearchLoading.value = true
  tagSearchError.value = ''
  try {
    const data = unwrap(await request({
      url: '/tool/web/tags',
      method: 'get',
      silent: true,
      headers: ownerHeaders(),
      params: { source: SOURCE, q: kw, limit: 60 }
    })) || {}
    if (seq !== tagSearchSeq) return
    const list = Array.isArray(data.rows) ? data.rows : []
    tagSearchRows.value = list
    tagSearchTotal.value = Number(data.total) || list.length
    for (const t of list) tagCountCache[t.name] = Number(t.count) || 0
    if (Number(data.tagTotal)) facets.tagTotal = Number(data.tagTotal)
  } catch (err) {
    if (seq !== tagSearchSeq) return
    tagSearchRows.value = []
    tagSearchTotal.value = 0
    tagSearchError.value = '标签搜索失败：' + ((err && err.message) || '请求失败')
  } finally {
    if (seq === tagSearchSeq) tagSearchLoading.value = false
  }
}

/** 内容类型：视频 / 图文（切换即刷新列表） */
function pickVideoType(v) {
  if (videoType.value === v) return
  videoType.value = v
  // 「图文」和「≥N 段视频」互斥：图文帖本来就没有视频，两个一起选必然是 0 条
  if (v === 'image') minVideos.value = ''
  applyFilterChange()
}

/** 视频数量下限（≥N 段） */
function pickMinVideos(v) {
  if (minVideos.value === v) return
  minVideos.value = v
  if (v && videoType.value === 'image') videoType.value = ''
  applyFilterChange()
}

/** 方向（横屏/竖屏）：只筛已判定方向的条目 */
function pickOrientation(v) {
  if (orientation.value === v) return
  orientation.value = v
  applyFilterChange()
}

function pickCategory(name) {
  category.value = category.value === name ? '' : name
  applyFilterChange()
}

function onSearch() {
  applyFilterChange()
}

function readLastSeen() {
  try {
    const raw = window.localStorage.getItem(LAST_SEEN_KEY)
    if (!raw) return null
    const obj = JSON.parse(raw)
    // 不做过期：这个功能就是为"隔很久回来"准备的，记到用户主动关掉或换一条为止
    return obj && obj.id ? obj : null
  } catch (err) {
    return null
  }
}

/**
 * 触底自动加载：距离底部 600px 就提前加载下一页。
 * 用 scroll 监听而不是 IntersectionObserver —— 哨兵节点会被 v-if 反复重建，容易漏绑定。
 */
let scrollTimer = 0

/** 用户是否真的自己滚过（避免页面刚打开/恢复位置时自动往上加载） */
let userScrolled = false
/** 最近一次真实用户输入的时间，用于避免和用户操作抢滚动 */
let lastUserInputAt = 0
/**
 * 前插对齐的令牌：插入时 +1，用户一动手也 +1。
 * 定时/观察器只在令牌没变时才对齐——用户已经自己滚开了还去"拉回原位"，
 * 会把用户刚滚的那一段吃掉（实测表现为滚了 700 却纹丝不动）。
 */
let alignToken = 0
/** 恢复位置后的短守卫定时器（见 armRestoreGuard） */
let restoreGuardTimer = 0
/** 往上加载的冷却，防止一次滚到顶连续触发多页 */
let upCooldownUntil = 0
/** 「回到顶部」期间禁止往上加载，否则一接近顶部就补内容，永远到不了顶 */
let suppressUpUntil = 0
/**
 * 距离"列表顶部"还有多少屏就开始补更上面的内容。
 * 用列表元素的位置而不是固定像素：上面的精选/置顶/筛选区高度会变，
 * 写死像素就会出现"某天要滑到顶部区域才开始加载"。
 */
const UP_TRIGGER_SCREENS = 1.6

/** 列表区在文档中的顶端位置（拿不到时退回一个保守值） */
function listTopOffset() {
  const el = document.querySelector('.mr-grid, .mr-list, .mrds')
  if (!el) return 1200
  return el.getBoundingClientRect().top + window.scrollY
}

/** 是否已经接近"上方还有内容"的位置（已经退到列表上方看精选区时不再补，避免无限加载） */
function nearListTop() {
  const d = window.scrollY - listTopOffset()
  return d > -200 && d < window.innerHeight * UP_TRIGGER_SCREENS
}

/** 只有真实的用户输入才算"自己滚动"，程序滚动（恢复位置/居中）不触发往上加载 */
function markUser() {
  userScrolled = true
  lastUserInputAt = Date.now()
  alignToken += 1
}

/** 滚轮上翻：已经在最顶部时页面不会再滚动，scroll 事件不触发，靠滚轮自己补 */
function onUserWheel(e) {
  markUser()
  if (e.deltaY < 0 && nearListTop() && pageStart.value > 1 && !loading.value
      && Date.now() > upCooldownUntil && Date.now() > suppressUpUntil) {
    upCooldownUntil = Date.now() + 700
    loadNewer()
  }
}

function onWindowScroll() {
  if (!userScrolled) userScrolled = true
  if (scrollTimer) return
  scrollTimer = window.setTimeout(() => {
    scrollTimer = 0
    if (loading.value || loadingMore.value) return
    if (userFilter.value === 'fav' || userFilter.value === 'seen') return
    const el = document.documentElement
    // 滑回顶部时补上被推迟的那次刷新（此时重置不会把视口顶走）
    if (pendingAutoRefresh && el.scrollTop < 200) {
      pendingAutoRefresh = false
      reloadList()
      return
    }
    showTopBtn.value = el.scrollTop > 800
    // 往下：快到底自动加载更旧的
    if (canShowMore.value && el.scrollHeight - el.scrollTop - el.clientHeight < 600) loadMore()
    // 往上：快到顶自动加载更新的（和往下滑动一样的手感）
    if (userScrolled && nearListTop() && pageStart.value > 1
        && Date.now() > upCooldownUntil && Date.now() > suppressUpUntil) {
      upCooldownUntil = Date.now() + 700
      loadNewer()
    }
  }, 150)
}

/**
 * 往上加载"更新的内容"：跳转到第 N 页后，上方还有 N-1 页更新的条目。
 * 前插时记录滚动高度差做补偿，避免内容把视口顶跑。
 */
async function loadNewer() {
  const target = pageStart.value - 1
  if (target < 1 || loading.value || userMode.value) return
  const seq = ++listSeq
  loading.value = true
  try {
    const data = unwrap(await request({
      url: '/tool/web/posts',
      method: 'get',
      silent: true,
      headers: ownerHeaders(),
      params: filterParams({ page: target, size: size.value })
    })) || {}
    if (seq !== listSeq) return
    const list = Array.isArray(data.rows) ? data.rows : []
    if (!list.length) {
      pageStart.value = 1
      return
    }
    // 用户还在滚的时候不要插内容：滚动带着惯性时插入，浏览器会把在途的滚动量
    // 叠加到新布局上，补偿算出来就会多跳约 290px。等滚动停下 200ms 再插入（最多等 1.5s）。
    const idleDeadline = Date.now() + 2000
    while (Date.now() - lastUserInputAt < 350 && Date.now() < idleDeadline) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 50))
    }
    if (seq !== listSeq) return
    // 锚点在"请求已回、DOM 还没改"的这一刻量，才是用户当前真正看到的画面。
    // 若在发请求前量，用的是 300ms 前的旧位置：用户这期间已往上滚了一段，
    // 补偿会把视口拽回旧位置，看起来就是内容突然往下跳了一屏。
    const anchorEl = (() => {
      for (const el of document.querySelectorAll('[data-post-id]')) {
        if (el.getBoundingClientRect().bottom > 90) return el
      }
      return null
    })()
    const anchorId = anchorEl && anchorEl.getAttribute('data-post-id')
    const anchorViewTop = anchorEl ? anchorEl.getBoundingClientRect().top : 0
    // 前插只会让文档在上方长高，所以"文档高度增加多少，就往下滚多少"是最精确的补偿；
    // 按某张卡的坐标算会受卡片自身高度变化（图片解码、标题折行）干扰，实测差 290px。
    const heightBefore = document.documentElement.scrollHeight
    const scrollBefore = window.scrollY
    // 按 id 去重：相邻页会重叠，重复 DOM 会让下面按 id 查到另一份
    const seen = new Set(rows.value.map((r) => String(r.id)))
    const prepend = list.filter((r) => !seen.has(String(r.id)))
    rows.value = prepend.concat(rows.value)
    pageStart.value = target
    await nextTick()
    const myToken = ++alignToken
    const settle = () => {
      // 用户已经动手 / 又有新的前插：这一次的对齐作废，别和用户抢滚动
      if (alignToken !== myToken) return
      if (!anchorId) return
      const want = Math.round(scrollBefore + (document.documentElement.scrollHeight - heightBefore))
      // 前插只会让内容往下推，所以补偿只能是"往下滚"。
      // 布局还没稳时算出来的 want 可能小很多，照它滚就会瞬间甩到页面顶部（用户看到"跳到顶部再跳回来"）。
      if (want < 0 || Math.abs(want - window.scrollY) > 5000) return
      if (Math.abs(want - window.scrollY) > 1) window.scrollTo(0, want)
    }
    settle()
    // 前插后文档高度还会继续变（图片解码、标题折行），只补固定几帧追不上。
    // 用 ResizeObserver 盯住列表高度：每次变化就重新对齐一次，1.2 秒后自动停。
    // 这样无论布局分几次长完，锚点最终都回到原位置。
    const listEl = document.querySelector('.mr-grid, .mr-list, .mrds')
    let ro = null
    if (listEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => settle())
      ro.observe(listEl)
      // 有些封面要 1 秒后才解码完成，观察窗留长一点，避免"最后又长高 290px 没人管"
      setTimeout(() => { if (ro) ro.disconnect() }, 2000)
    }
    ;[80, 250, 600, 1200].forEach((ms) => setTimeout(settle, ms))
  } catch (err) {
    if (seq !== listSeq) return
    listError.value = '加载更新内容失败：' + ((err && err.message) || '')
  } finally {
    if (seq === listSeq) loading.value = false
  }
}

/** 回到最新：重新从第 1 页开始 */
async function backToLatest() {
  // 用户自己要回最新：取消进行中的位置守卫，别再把他拉回旧位置
  alignToken += 1
  if (userMode.value) await loadUserList(userFilter.value, false)
  else await loadPage(1)
  try { window.localStorage.removeItem(ANCHOR_KEY) } catch (err) { /* 忽略 */ }
  anchorRestored.value = null
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

/**
 * 定位到指定条目并高亮：服务端算偏移 → 直接取那一页 → 滚动对齐。
 * 「返回列表（focus=）」与「上次浏览位置」共用这一套。
 */
async function focusPost(id, opts) {
  const target = Number(id)
  if (!target) return false
  if (userMode.value) {
    ElMessage.info('收藏/浏览记录模式下不支持定位，请先切回「全部」')
    return false
  }
  const flash = !(opts && opts.silent)
  let found = rows.value.find((r) => Number(r.id) === target)
  if (!found) {
    const loc = unwrap(await request({
      url: '/tool/web/locate',
      method: 'get',
      silent: true,
      headers: ownerHeaders(),
      params: filterParams({ postId: target, size: size.value })
    })) || {}
    if (loc.found === false) {
      ElMessage.warning('这条内容不在当前筛选结果里')
      if (page.value !== 1 || pageStart.value !== 1) await loadPage(1)
      return false
    }
    const targetPage = Number(loc.page) || 1
    if (targetPage !== page.value) {
      const ok = await loadPage(targetPage)
      if (!ok) return false
    }
    found = rows.value.find((r) => Number(r.id) === target)
  }
  await nextTick()
  const el = document.querySelector('[data-post-id="' + target + '"]')
  if (!el) {
    ElMessage.warning('定位失败，没有找到这条内容')
    return false
  }
  // 按保存时的视口偏移对齐（不固定居中）：原来停在屏幕上方，回去也应该在屏幕上方。
  // 注意"回去"之后上方会出现「当前从第 N 页开始」「已回到上次浏览的位置」等提示条，
  // 它们插进来会把内容顶下去；封面图解码后高度也会变。所以对齐要在接下来的 1 秒里反复做，
  // 直到这张卡真的稳定在目标位置（否则用户会看到"锚点从左上角跑到左下角"）。
  // 跳转/恢复后不要马上自动补页：补页会把刚对齐的内容顶走（实测 1~2 秒后突然涌入一大段）
  suppressUpUntil = Date.now() + 2600
  userScrolled = false
  const wantTop = opts && typeof opts.top === 'number' ? opts.top : Math.round(window.innerHeight * 0.18)
  alignToTarget(target, wantTop, 1200)
  if (flash) {
    el.classList.add('mr-hit')
    setTimeout(() => el.classList.remove('mr-hit'), 2400)
  }
  return true
}

/**
 * 把某张卡对齐到指定视口位置，并在一段时间内反复校正。
 * 提示条插入、图片解码都会在首帧之后继续改变布局，只滚一次必然偏。
 */
function alignToTarget(id, wantTop, durationMs) {
  const deadline = Date.now() + (durationMs || 0)
  let frames = 0
  const tick = () => {
    const el = document.querySelector('[data-post-id="' + id + '"]')
    if (!el) return
    const delta = Math.round(el.getBoundingClientRect().top) - wantTop
    if (Math.abs(delta) > 1) window.scrollBy(0, delta)
    frames += 1
    if (Date.now() < deadline || frames < 3) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/** 加载指定页（替换当前列表）：跳转定位用，避免为目标翻十几页 */
async function loadPage(target) {
  const seq = ++listSeq
  loading.value = true
  loadingMore.value = false
  listError.value = ''
  try {
    const data = unwrap(await request({
      url: '/tool/web/posts',
      method: 'get',
      silent: true,
      headers: ownerHeaders(),
      params: filterParams({ page: target, size: size.value })
    })) || {}
    if (seq !== listSeq) return false
    rows.value = Array.isArray(data.rows) ? data.rows : []
    total.value = Number(data.total) || 0
    page.value = target
    pageStart.value = target
    return true
  } catch (err) {
    if (seq !== listSeq) return false
    listError.value = '跳转失败：' + ((err && err.message) || '')
    return false
  } finally {
    if (seq === listSeq) loading.value = false
  }
}

/**
 * 记录滚动锚点：取视口顶部那张卡（而不是存像素偏移）。
 * 存像素的致命问题——隔几天回来上面新增几十条，同样的像素位置已是完全不同的内容。
 * 存"哪张卡 + 它在视口里的偏移"，还原时先定位这条再对齐，新内容插入也不影响。
 */
let anchorTimer = 0

function saveAnchor() {
  const cards = document.querySelectorAll('[data-post-id]')
  if (!cards.length) return
  let target = null
  for (const el of cards) {
    if (el.getBoundingClientRect().bottom > 80) { target = el; break }
  }
  if (!target) return
  try {
    window.localStorage.setItem(ANCHOR_KEY, JSON.stringify({
      id: target.getAttribute('data-post-id'),
      title: (target.querySelector('.mr-title') || {}).textContent || '',
      page: page.value,
      top: Math.round(target.getBoundingClientRect().top),
      at: Date.now()
    }))
  } catch (err) { /* 隐私模式忽略 */ }
}

function onAnchorScroll() {
  if (anchorTimer) return
  anchorTimer = window.setTimeout(() => {
    anchorTimer = 0
    saveAnchor()
  }, 800)
}

/** 还原到锚点：服务端定位它排第几 → 直接加载那一页 → 让这条回到原来的视口位置 */
function readAnchor() {
  try {
    const raw = window.localStorage.getItem(ANCHOR_KEY)
    return raw ? JSON.parse(raw) : null
  } catch (err) {
    return null
  }
}

/** 用户点了"回去"才执行定位（默认什么都不做） */
async function restoreAnchor() {
  const anchor = lastAnchor.value || readAnchor()
  if (!anchor || !anchor.id || locating.value) return
  if (userMode.value) {
    ElMessage.info('收藏/浏览记录模式下不支持定位，请先切回「全部」')
    return
  }
  locating.value = true
  try {
    const found = rows.value.find((r) => Number(r.id) === Number(anchor.id))
    if (!found) {
      const loc = unwrap(await request({
        url: '/tool/web/locate',
        method: 'get',
        silent: true,
        headers: ownerHeaders(),
        params: filterParams({ postId: anchor.id, size: size.value })
      })) || {}
      if (loc.found === false) {
        ElMessage.warning('上次浏览的位置不在当前筛选结果里')
        if (page.value !== 1 || pageStart.value !== 1) await loadPage(1)
        return
      }
      const targetPage = Number(loc.page) || 1
      if (targetPage !== page.value) {
        const ok = await loadPage(targetPage)
        if (!ok) return
      }
    }
    await nextTick()
    const el = document.querySelector('[data-post-id="' + anchor.id + '"]')
    if (!el) {
      ElMessage.warning('没有找到上次浏览的位置（可能已被筛选条件排除）')
      return
    }
    const offset = Number(anchor.top) || 0
    window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - offset), behavior: 'auto' })
    el.classList.add('mr-hit')
    setTimeout(() => el.classList.remove('mr-hit'), 2400)
    anchorRestored.value = { at: anchor.at || Date.now() }
  } finally {
    locating.value = false
  }
}

function dismissAnchorRestored() {
  anchorRestored.value = null
}

// ========== 下载记录面板 ==========
const dlRecords = ref([])
const dlOpen = ref(false)
let dlTimer = 0

async function loadDownloads() {
  try {
    const data = unwrap(await request({ url: '/tool/web/download-records', method: 'get', silent: true, params: { limit: 20 } })) || {}
    dlRecords.value = Array.isArray(data.rows) ? data.rows : []
  } catch (err) {
    /* 记录读不到不影响主流程 */
  }
}

const dlDialog = ref(false)

async function dlDelete(id) {
  try {
    await request({ url: '/tool/web/download-record/' + id, method: 'delete', silent: true })
    await loadDownloads()
  } catch (err) {
    /* 删不掉不影响查看 */
  }
}

function toggleDownloadPanel() {
  dlOpen.value = !dlOpen.value
  if (dlOpen.value) loadDownloads()
}

const DL_STATE = {
  queued: '排队中', preparing: '准备中', importing: '入库中', done: '完成',
  error: '失败', pending_import: '待入库'
}

function dlStateText(r) {
  const base = DL_STATE[r.state] || r.state || '—'
  // 多段帖子入库后后台还在逐段补 v2..vN（8~10 分钟），后端把进度并成 note（"补段 3/12"）
  const note = r.note ? ' · ' + r.note : ''
  return r.state === 'importing' || r.state === 'preparing'
    ? base + note + ' ' + (r.percent || 0) + '%'
    : base
}

function dlTime(t) {
  if (!t) return ''
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return String(t).slice(5, 16)
  const p = (n) => String(n).padStart(2, '0')
  return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

// 阶段文案 + 进度条宽度（浮窗与弹窗共用）：只给状态词看不出"卡在哪一步、还有多少"
function dlPhase(r) {
  const pct = Math.max(0, Math.min(100, Number(r.percent) || 0))
  if (r.state === 'error' || r.state === 'failed') return { label: '失败', bar: pct, tone: 'error' }
  if (r.state === 'done') return { label: '完成', bar: 100, tone: 'done' }
  if (r.state === 'queued') {
    return { label: '排队中', bar: pct, tone: 'queue' }
  }
  if (r.state === 'running') {
    if (pct >= 90) return { label: '处理中 ' + pct + '%', bar: pct, tone: 'import' }
    return { label: '下载中 ' + pct + '%', bar: pct, tone: 'run' }
  }
  const tone = r.state === 'importing' || r.state === 'pending_import' ? 'import' : 'run'
  return { label: dlStateText(r), bar: pct, tone }
}

// mode 语义：local 是保存到本地；auto / media 是历史遗留的媒体站入库记录（已下线），只做展示兼容
function dlModeText(r) {
  if (r.mode === 'auto' || r.mode === 'media') return '保存到媒体站（已下线）'
  if (r.mode === 'local') return '保存到本地'
  return r.mode || '—'
}

function dlModeShort(r) {
  if (r.mode === 'auto' || r.mode === 'media') return '媒体站(历史)'
  if (r.mode === 'local') return '本地'
  return r.mode || '—'
}

const dlRows = computed(() => dlRecords.value.map((r) => ({ r, ph: dlPhase(r) })))

// 点记录 → 打开对应帖子；先把浮窗/弹窗关掉，别让它们压在新页面上。
// 这是一次普通路由跳转（没有走 goFullPage 那套快照），所以离开前在这里补一份：
// 否则返回列表时无快照可用 —— 整页重载、回到第 1 页，而且以前会卡在骨架屏上。
function dlOpenPost(r) {
  if (!r || !r.postId) return
  dlOpen.value = false
  dlDialog.value = false
  saveListState(viewportAnchorInfo() || { id: '', top: 0, page: page.value })
  router.push('/tool/mrds/post/' + encodeURIComponent(String(r.postId)))
}



async function scrollToTop() {
  // 滚回顶部的途中会经过"接近顶部"的区域，如果不屏蔽就会被补页把视口又推下去，
  // 表现就是"点了回到顶部却永远回不到顶"
  suppressUpUntil = Date.now() + 2500
  // 用户主动回顶部：取消恢复守卫
  alignToken += 1
  userScrolled = false
  // 「回到顶部」对用户意味着"看最新内容"，不只是把滚动条拉上去。
  // 如果当前停留在深层页（上方还有几百条更新的），先切回第 1 页，否则第一条还是旧内容，
  // 而且一往下滑就会触发"往上补页"。
  if (pageStart.value > 1) {
    await backToLatest()
  }
  window.scrollTo({ top: 0, behavior: 'smooth' })
  setTimeout(() => window.scrollTo(0, 0), 260)
}



/**
 * 定位到上次浏览的那条。
 * 先看当前已加载的行；不在就请后端算偏移量（它排第几条），直接加载那一页——
 * 不管隔了多久、排到第几千条，都只要一次请求。
 */
async function gotoLastSeen() {
  const target = lastSeen.value
  if (!target || locating.value) return
  if (userMode.value) {
    ElMessage.info('收藏/浏览记录模式下不支持定位，请先切回「全部」')
    return
  }
  locating.value = true
  try {
    let found = rows.value.find((r) => Number(r.id) === Number(target.id))
    if (!found) {
      const loc = unwrap(await request({
        url: '/tool/web/locate',
        method: 'get',
        silent: true,
        headers: ownerHeaders(),
        params: filterParams({ postId: target.id, size: size.value })
      })) || {}
      if (loc.found === false) {
        ElMessage.warning('上次那条不在当前筛选结果里')
        if (page.value !== 1 || pageStart.value !== 1) await loadPage(1)
        return
      }
      const targetPage = Number(loc.page) || 1
      if (targetPage !== page.value || pageStart.value !== targetPage) {
        const ok = await loadPage(targetPage)
        if (!ok) return
      }
      found = rows.value.find((r) => Number(r.id) === Number(target.id))
    }
    await nextTick()
    const el = found ? document.querySelector('[data-post-id="' + target.id + '"]') : null
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.classList.add('mr-hit')
      setTimeout(() => el.classList.remove('mr-hit'), 2600)
      lastSeen.value = null
      try { window.localStorage.removeItem(LAST_SEEN_KEY) } catch (err) { /* 忽略 */ }
    } else {
      ElMessage.warning('没找到上次那条（可能已被筛选条件排除）')
      if (page.value !== 1 || pageStart.value !== 1) await loadPage(1)
    }
  } catch (err) {
    ElMessage.error('定位失败：' + ((err && err.message) || '网络异常'))
  } finally {
    locating.value = false
  }
}

function dismissLastSeen() {
  lastSeen.value = null
  try { window.localStorage.removeItem(LAST_SEEN_KEY) } catch (err) { /* 忽略 */ }
}

/**
 * 打开动画：卡片本身长成弹窗。
 *
 * 只动一个元素——卡片封面。它从卡片里的矩形一路铺到弹窗的播放器位置，
 * 与此同时弹窗框架淡入包围上来；落位时把真实播放器换上去。
 * 不做标题飞行、不做多元素编舞，所以观感是"这张卡片撑开了"，而不是"有东西飞过去"。
 */
const grow = reactive({ on: false, cover: '', from: null, to: null, moving: false, landed: false })

/**
 * 飞行层的矩形：起点是卡片封面，moving 之后落到播放器矩形。
 * 用 left/top/width/height 过渡，不用 scale：卡片是 16:10 横版、竖版视频的播放器是 9:16，
 * 非等比 scale 会把封面直接拉变形（用户看到的第一张"图"就是它）。
 */
const growStyle = computed(() => {
  const r = (grow.moving && grow.to) || grow.from
  if (!r) return { display: 'none' }
  return { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }
})

function rectOf(el) {
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }
}

/** 等弹窗里的播放器出现（详情是异步请求的），出现后再算目标矩形 */
function growToSheet(sourceRect, coverSrc) {
  const started = Date.now()
  const step = () => {
    const stage = document.querySelector('.mr-sheet .md-hero-target')
    if (!stage) {
      if (Date.now() - started > 700) { grow.on = false; grow.moving = false; return }
      setTimeout(step, 40)
      return
    }
    grow.to = rectOf(stage)
    // 两帧之后再开过渡，保证浏览器先画出起始位置
    requestAnimationFrame(() => requestAnimationFrame(() => { grow.moving = true }))
    setTimeout(() => {
      grow.landed = true
      setTimeout(() => { grow.on = false; grow.moving = false; grow.landed = false }, 120)
    }, 300)
  }
  nextTick(() => setTimeout(step, 20))
}

/**
 * 弹窗不产生路由，所以安卓的"系统返回"会直接跳回上一页（主页）。
 * 打开时压一条历史，返回时先把弹窗关掉，符合用户预期。
 * 合集里每钻一层再压一条：一层历史对应栈里一层，浏览器返回即是退回上一层。
 */
function pushSheetEntry(id) {
  try {
    window.history.pushState({ ...(window.history.state || {}), mrdsSheet: Number(id) || 1 }, '')
  } catch (err) { /* 隐私模式忽略 */ }
}

/** 当前最上层条目 */
function topDetail() {
  return detail.stack.length ? detail.stack[detail.stack.length - 1] : null
}

/** 彻底关闭弹窗（清栈） */
function closeDetailNow() {
  detail.open = false
  detail.row = null
  detail.stack.splice(0, detail.stack.length)
}

/** 退一层栈（不碰历史：历史由浏览器前进/后退或 closeSheet 驱动） */
function popDetailLayer() {
  if (detail.stack.length <= 1) return
  detail.stack.pop()
  const top = topDetail()
  detail.row = top ? top.row : null
  nextTick(() => restorePageScroll(top))
}

/** 关闭整个弹窗：优先走 history.go(-层数)，让"系统返回"和"点关闭"走同一条路 */
function closeSheet() {
  try {
    if (window.history.state && window.history.state.mrdsSheet) {
      window.__mrdsNoScroll = true
      window.history.go(-Math.max(1, detail.stack.length))
      return
    }
  } catch (err) { /* 忽略 */ }
  closeDetailNow()
}

/** 回到上一层（合集）：有历史条目就后退一条，否则直接弹栈 */
function backToCollection() {
  if (detail.stack.length <= 1) return
  try {
    if (window.history.state && window.history.state.mrdsSheet) {
      window.history.back()
      return
    }
  } catch (err) { /* 忽略 */ }
  popDetailLayer()
}

/** 系统返回：栈里还有上一层就退一层，否则把弹窗关掉 */
function onSheetPopState() {
  if (!detail.open) return
  let st = null
  try { st = window.history.state || null } catch (err) { st = null }
  if (st && st.mrdsSheet && detail.stack.length > 1) {
    popDetailLayer()
    return
  }
  closeDetailNow()
}

/** 离开一层前把它正在播的视频暂停（隐藏层保留实例，不暂停会继续出声） */
function pauseSheetVideos(pageEl) {
  try {
    (pageEl || document).querySelectorAll('video').forEach((v) => { try { v.pause() } catch (err) { /* 忽略 */ } })
  } catch (err) { /* 忽略 */ }
}

/**
 * 隐藏的层是 position:absolute 不在文档流里，布局会塌掉，浏览器会把里面两栏的 scrollTop 归零。
 * 所以压栈前把当前层各栏的滚动位置记在那一层上，退回来渲染完再恢复。
 */
function capturePageScroll() {
  const act = document.querySelector('.mr-sheet-page.is-active')
  const out = {}
  if (act) act.querySelectorAll('.md-side, .md-main').forEach((el, i) => { out[i] = Math.round(el.scrollTop) })
  return out
}

function restorePageScroll(entry) {
  if (!entry || !entry.scroll) return
  const pages = document.querySelectorAll('.mr-sheet-page')
  const page = pages[pages.length - 1]
  if (!page) return
  page.querySelectorAll('.md-side, .md-main').forEach((el, i) => {
    const v = entry.scroll[i]
    if (v != null) el.scrollTop = v
  })
}

/** 有没有打开的灯箱 / Element 弹框（Esc 先给它们） */
function hasVisibleOverlay() {
  const list = document.querySelectorAll('.md-lb, .el-overlay')
  for (const el of list) {
    if (el.offsetWidth || el.offsetHeight || el.getClientRects().length) return true
  }
  return false
}

/** Esc：有上一层就退一层（回到合集），否则关弹窗。灯箱 / 弹框 / 全屏时让给它们处理 */
function onSheetKey(e) {
  if (!detail.open || !e || e.key !== 'Escape' || e.defaultPrevented) return
  const t = e.target
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
  if (document.fullscreenElement) return
  if (hasVisibleOverlay()) return
  e.preventDefault()
  if (detail.stack.length > 1) backToCollection()
  else closeSheet()
}

// 封面加载失败有两种原因：文件真的没了，或者浏览器缓存里还是旧的坏字节
// （nginx 对 /web/ 是 30 天强缓存，文件名又固定叫 cover.jpg）。
// 所以先换一个带时间戳的 URL 重试一次——缓存键变了就会回源拿新字节；
// 还失败才认定文件真没了，清成空串让模板换成占位文字，不留在页面上当破图。
function coverFail(row) {
  if (!row || !row.cover) return
  const src = String(row.cover)
  if (!src.startsWith('/') || row.coverRetried) {
    row.cover = ''
    return
  }
  row.coverRetried = true
  row.cover = src.split('?')[0] + '?r=' + Date.now()
}

function openDetail(row, ev) {
  // 窄屏不弹窗：直接进整页路由（/tool/mrds/post/:id）。
  // 系统返回时靠 ?restore=1 那套"页窗口 + 滚动位置"快照恢复，弹窗方案做不到（会被钳到顶）。
  if (isNarrow.value) { goFullPage(row); return }
  const cardEl = ev && ev.currentTarget
  const coverEl = cardEl && (cardEl.querySelector('.mr-cover') || cardEl.querySelector('.mr-pcard-cover'))
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const from = rectOf(coverEl)
  if (!reduce && from && row && row.cover) {
    grow.cover = row.cover
    grow.from = from
    grow.to = null
    grow.moving = false
    grow.landed = false
    grow.on = true
    growToSheet(from, row.cover)
  }
  detail.stack.splice(0, detail.stack.length, { key: ++detail.seq, id: row && row.id, row, index: 0, total: 0, fromTitle: '' })
  detail.row = row
  detail.open = true
  if (row && row.id) {
    try {
      window.localStorage.setItem(LAST_SEEN_KEY, JSON.stringify({ id: row.id, title: row.title, at: Date.now() }))
    } catch (err) { /* 隐私模式忽略 */ }
  }
  if (row && row.id && !seenIds.value.has(Number(row.id))) {
    seenIds.value.add(Number(row.id))
    markSeen(row.id).catch(() => {})
  }
  if (row && row.id) pushSheetEntry(row.id)
}

/**
 * 合集帖正文里的「查看详情帖」卡片：同一个弹窗里往上压一层（不销毁合集那一层），
 * 压一条历史；返回按钮 / 浏览器返回 / Esc 逐层退回合集，关闭 / 关闭遮罩一次清栈回列表。
 */
function onOpenLinkedPost(payload) {
  const id = Number(payload && payload.id)
  const top = topDetail()
  if (!id || !top || Number(top.id) === id) return
  // 离开这一层：把它正在播的视频暂停（实例还在，不暂停会继续出声）
  const activePage = document.querySelector('.mr-sheet-page.is-active')
  pauseSheetVideos(activePage)
  const target = rows.value.find((r) => Number(r.id) === id)
  const entry = {
    key: ++detail.seq,
    id,
    row: {
      ...(target || {}),
      id,
      title: (target && target.title) || (payload && payload.title) || ''
    },
    fromTitle: (top.row && top.row.title) || '',
    index: Number(payload && payload.index) || 0,
    total: Number(payload && payload.total) || 0
  }
  // 离开的这一层：隐藏后它的两栏会失去滚动位置，先记下来，退回来时恢复
  top.scroll = capturePageScroll()
  detail.stack.push(entry)
  detail.row = entry.row
  try {
    window.history.pushState({ ...(window.history.state || {}), mrdsSheet: id }, '')
  } catch (err) { /* 隐私模式忽略 */ }
  if (id && !seenIds.value.has(id)) {
    seenIds.value.add(id)
    markSeen(id).catch(() => {})
  }
}

/** 弹窗头部：当前这一层的定位（在上一层合集里是第几条） */
const topPosText = computed(() => {
  const t = topDetail()
  if (!t || !t.index || !t.total) return ''
  return '第 ' + t.index + ' / ' + t.total + ' 条'
})

/** 弹窗头部：上一层（合集）的标题 */
const parentTitle = computed(() => {
  const n = detail.stack.length
  if (n < 2) return ''
  const parent = detail.stack[n - 2]
  const cur = detail.stack[n - 1]
  return String((parent && parent.row && parent.row.title) || (cur && cur.fromTitle) || '')
})

/** 网格卡片上的收藏开关（不打开详情也能收藏） */
async function toggleCardFav(row, ev) {
  if (ev) ev.stopPropagation()
  const id = Number(row.id)
  const on = !favIds.value.has(id)
  if (on) favIds.value.add(id)
  else favIds.value.delete(id)
  favIds.value = new Set(favIds.value)
  try {
    await toggleFav(id, on)
    ElMessage.success(on ? '已加入保存队列，进度见详情页徽标' : '已取消收藏（本地副本保留）')
  } catch (err) {
    if (on) favIds.value.delete(id)
    else favIds.value.add(id)
    favIds.value = new Set(favIds.value)
    ElMessage.error('操作失败，请重试')
  }
}

const visibleRows = computed(() => {
  if (userFilter.value === 'unseen') return rows.value.filter((r) => !seenIds.value.has(Number(r.id)))
  return rows.value
})

/** 切换「收藏 / 浏览记录」：这两类是服务端分页列表，不走主列表（主列表只装了已加载的几页） */
async function pickUserFilter(v) {
  const next = userFilter.value === v ? '' : v
  userFilter.value = next
  dateJumped.value = ''
  if (!dateAsFilter.value) {
    dateFrom.value = ''
    dateTo.value = ''
    datePickerValue.value = null
  }
  if (next === 'fav' || next === 'seen') {
    await loadUserList(next, false)
  } else {
    await load(true)
  }
}

/** 收藏 / 浏览记录：服务端分页（60 条/页）+ 当前全部筛选 */
async function loadUserList(kind, append = false) {
  if (append && (loading.value || loadingMore.value)) return
  const target = append ? userPage.value + 1 : 1
  const seq = ++listSeq
  if (append) loadingMore.value = true
  else { loading.value = true; loadingMore.value = false; listError.value = '' }
  try {
    const data = unwrap(await fetchUserItems(kind, target, USER_PAGE_SIZE, filterParams())) || {}
    if (seq !== listSeq) return
    const list = Array.isArray(data.rows) ? data.rows : []
    if (append) {
      const seen = new Set(rows.value.map((r) => String(r.id)))
      rows.value = rows.value.concat(list.filter((r) => !seen.has(String(r.id))))
    } else {
      rows.value = list
    }
    total.value = Number(data.total) || 0
    userPage.value = target
    page.value = target
    pageStart.value = 1
  } catch (err) {
    if (seq !== listSeq) return
    if (!append) rows.value = []
    listError.value = (append ? '加载更多失败：' : '加载失败：') + ((err && err.message) || '请求失败')
  } finally {
    if (seq === listSeq) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

function loadMore() {
  if (loading.value || loadingMore.value || !canShowMore.value) return
  if (userMode.value) loadUserList(userFilter.value, true)
  else load(false)
}

function retryList() {
  listError.value = ''
  if (userMode.value) loadUserList(userFilter.value, false)
  else load(true)
}

/** 详情弹层里收藏后，列表的星标要跟着变：关掉弹层就重拉一次标记 */
watch(() => detail.open, (open) => {
  if (!open) loadUserFlags()
})

/** 弹窗 → 整页：刷新、分享、收藏都以这个地址为准 */
/** 离开列表（去整页详情）前快照当前列表状态 */
function saveListState(anchorInfo) {
  const payload = {
    total: total.value,
    page: page.value,
    pageStart: pageStart.value,
    size: size.value,
    scrollY: Math.round(currentScrollY()),
    // 锚点用"用户点的那张卡"：它在当前窗口里，恢复时一定存在；
    // 之前取"视口第一张卡"，一开弹窗它可能已被滚出视口、甚至不在恢复的页窗口内，
    // 于是对齐失效、位置整体错掉。
    anchor: anchorInfo,
    at: Date.now(),
    // 连条目一起存：返回时直接铺上，不用再等一轮 0.5–1.1s 的接口往返（返回慢的主因）。
    // 条目很轻（封面是 URL 不是 base64，24 条约 11KB），一个页窗口远不到 5MB 配额。
    // 分类/精选/置顶也一起存：它们异步长出来会把列表往下顶，返回时看到的位置会"跳"一下。
    rows: rows.value,
    featured: featured.value,
    pinned: pinned.value,
    facets: { ...facets },
    // 筛选条件也一起存：以前返回列表 chip 会变回「全部」、数据也跟着变，
    // 而快照里的 pageStart/page/anchor 是按筛选后的数据集算的 ——
    // 等于用"过滤后的行号"去索引"全量数据"，位置必然错。
    filters: {
      q: q.value,
      category: category.value,
      tags: tagsSelected.value.slice(),
      userFilter: userFilter.value,
      dateFrom: dateFrom.value,
      dateTo: dateTo.value,
      dateMode: dateMode.value,
      dateAsFilter: dateAsFilter.value,
      datePickerValue: datePickerValue.value,
      dateJumped: dateJumped.value,
      videoType: videoType.value,
      minVideos: minVideos.value,
      orientation: orientation.value
    }
  }
  try {
    window.sessionStorage.setItem(LIST_STATE_KEY, JSON.stringify(payload))
  } catch (err) {
    // 隐私模式 / 万一超限：退化成只存位置，恢复时按老路子重新拉条目
    try {
      delete payload.rows
      delete payload.featured
      delete payload.pinned
      delete payload.facets
      window.sessionStorage.setItem(LIST_STATE_KEY, JSON.stringify(payload))
    } catch (err2) {
      /* 放弃快照，回退成普通加载 */
    }
  }
}

/**
 * 把快照里的筛选条件回填到当前 ref。
 * 必须在首屏取数之前调用：列表的 POST 参数（q/category/tag/date/...）都读这些 ref，
 * 先恢复条件再取数，页码和锚点才和离开时是同一个数据集。
 * 注意：只能碰 setup 上半段声明的这些 ref，未声明的字段一律跳过（老快照/字段缺失都不会炸）。
 */
function applySnapshotFilters(f) {
  if (!f || typeof f !== 'object') return
  const setStr = (ref, v) => { if (typeof v === 'string') ref.value = v }
  setStr(q, f.q)
  setStr(category, f.category)
  const legacyTag = typeof f.tag === 'string' && f.tag ? [f.tag] : []
  const mergedTags = [...(Array.isArray(f.tags) ? f.tags.filter((x) => typeof x === 'string') : []), ...legacyTag]
  tagsSelected.value = Array.from(new Set(mergedTags)).slice(0, 20)
  setStr(dateFrom, f.dateFrom)
  setStr(dateTo, f.dateTo)
  setStr(dateMode, f.dateMode)
  setStr(dateJumped, f.dateJumped)
  setStr(videoType, f.videoType)
  setStr(minVideos, f.minVideos)
  setStr(orientation, f.orientation)
  if (typeof f.dateAsFilter === 'boolean') dateAsFilter.value = f.dateAsFilter
  if (f.datePickerValue !== undefined) datePickerValue.value = f.datePickerValue
  if (typeof f.userFilter === 'string' && ['', 'fav', 'seen', 'unseen'].includes(f.userFilter)) userFilter.value = f.userFilter
}

function readListState() {
  try {
    const raw = window.sessionStorage.getItem(LIST_STATE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch (err) {
    return null
  }
}

function clearListState() {
  try {
    window.sessionStorage.removeItem(LIST_STATE_KEY)
  } catch (err) {
    /* 忽略 */
  }
}

/**
 * 当前视口顶部那张卡 → 快照锚点（"我正在看这一条"）。
 * 收藏、下载记录这类入口没经过 goFullPage，离开前用它在现场补一份快照。
 */
function viewportAnchorInfo() {
  const cards = document.querySelectorAll('[data-post-id]')
  for (const el of cards) {
    if (el.getBoundingClientRect().bottom <= 80) continue
    const id = el.getAttribute('data-post-id')
    const idx = rows.value.findIndex((r) => String(r.id) === String(id))
    return {
      id: String(id),
      top: Math.round(el.getBoundingClientRect().top),
      page: idx >= 0 ? pageStart.value + Math.floor(idx / size.value) : page.value
    }
  }
  return null
}

/**
 * 把视口对齐到"离开时那张卡"。
 * 反复对齐是因为文档高度还在长（图片按比例占位后才稳定）；预算给短：
 * 命中快照缓存时文档一两帧就到位，没必要固定等满 1200ms，对不上就按 scrollY 收尾即刻放行。
 */
async function alignListAnchor(anchor, targetY, budget) {
  const t0 = Date.now()
  await new Promise((resolve) => {
    const tick = () => {
      const el = anchor && anchor.id ? document.querySelector('[data-post-id="' + anchor.id + '"]') : null
      if (el && typeof anchor.top === 'number') {
        const delta = Math.round(el.getBoundingClientRect().top) - anchor.top
        if (Math.abs(delta) > 1) window.scrollBy(0, delta)
      } else {
        window.scrollTo(0, targetY)
      }
      const ok = el && typeof anchor.top === 'number'
        ? Math.abs(Math.round(el.getBoundingClientRect().top) - anchor.top) <= 2
        : Math.abs(window.scrollY - targetY) <= 2
      if (ok || Date.now() - t0 > budget) resolve()
      else requestAnimationFrame(tick)
    }
    tick()
  })
}

/**
 * 恢复位置后的短守卫（~2.5s）：只防"外部在恢复完成之后又把页面顶回顶部"。
 * 实测过 router 的 scrollBehavior 在恢复后 1ms 调 scrollTo(0) 把位置清掉；
 * 浏览器的历史滚动恢复同样可能晚一拍落笔。只认"掉到顶部"这一种信号，
 * 用户自己一动手（alignToken 变了）就立刻放手，不跟用户抢。
 */
function armRestoreGuard(anchor, targetY) {
  window.clearTimeout(restoreGuardTimer)
  if (!(targetY > 400)) return
  const token = alignToken
  const until = Date.now() + 2500
  // 导航瞬间本身就会先落到 0 再对齐，那一次也算一次"被顶回顶部"，
  // 所以不能只补一次（补完这次，后面真正的抢占就没人管了）；给 3 次上限。
  let tries = 0
  const check = () => {
    restoreGuardTimer = 0
    if (alignToken !== token || Date.now() > until || tries >= 3) return
    if (window.scrollY > 200) {
      restoreGuardTimer = window.setTimeout(check, 200)
      return
    }
    tries += 1
    alignListAnchor(anchor, targetY, 300).then(() => {
      if (tries < 3 && Date.now() <= until && alignToken === token) restoreGuardTimer = window.setTimeout(check, 200)
    })
  }
  restoreGuardTimer = window.setTimeout(check, 150)
}

/**
 * 「展开整页」：新标签页打开，列表页保持原样。
 *
 * 之前是同标签页路由跳转，列表会被卸载重建，要靠快照恢复已加载的页与滚动位置，
 * 而恢复过程中文档高度、异步区块、图片占位都在变，很容易出现"先闪一下再跳"。
 * 开新标签页从根上避免这套状态迁移：原来那一页从头到尾没被动过。
 */
/**
 * 「展开整页」：当前标签页跳转（看完点「返回列表」回到原处）。
 *
 * 列表状态（已加载的条目 + 滚动位置）在跳走前存进 sessionStorage，
 * 返回时靠 restore=1 原样恢复；恢复期间 .mrds 是隐藏的（restoring），
 * 等位置真正对齐后才显示，所以不会出现"先闪一下再跳"。
 */
/**
 * 详情抓完后就地更新列表那一行。
 * 之前只有弹窗里变了，卡片还是占位块/「待抓」角标，用户关掉弹窗看到"没更新"。
 */
function onDetailLoaded(data, entry) {
  if (!data || !data.id) return
  // 栈里那一层的行也换成完整数据：返回合集时标题 / 面包屑才准
  if (entry && entry.id != null && Number(entry.id) === Number(data.id)) {
    entry.row = { ...(entry.row || {}), ...data }
    if (entry === topDetail()) detail.row = entry.row
  }
  const idx = rows.value.findIndex((r) => Number(r.id) === Number(data.id))
  if (idx < 0) return
  const row = rows.value[idx]
  rows.value[idx] = {
    ...row,
    // 封面只在原本没有时才用图集第一张兜底：原来这里无条件取第一张图，
    // 点开一次卡片封面就从源站封面被换成 p1.jpg，再点开播放器封面层也跟着变
    cover: row.cover || data.cover || (Array.isArray(data.blocks) && data.blocks.find((b) => b && b.type === 'image' && b.url)?.url) || '',
    hasDetail: 1,
    hasVideo: Number(data.videoCount) > 0 ? 1 : row.hasVideo,
    videoCount: data.videoCount ?? row.videoCount,
    imageCount: data.imageCount ?? row.imageCount,
    publishedAt: data.publishedAt || row.publishedAt
  }
}

/** 卡片上的日期：优先完整日期（带年份），没有就退回源站原文 */
function cardDate(row) {
  return (row && (row.publishedTs || row.publishedAt)) || ''
}

function goFullPage(row, extra) {
  const id = row && row.id
  if (id == null) return
  // 点的那张卡此刻在视口里的位置 + 它属于第几页（用于只恢复必要的那几页）
  const el = document.querySelector('[data-post-id="' + id + '"]')
  const rect = el ? el.getBoundingClientRect() : null
  const idx = rows.value.findIndex((r) => String(r.id) === String(id))
  const anchorPage = idx >= 0 ? pageStart.value + Math.floor(idx / size.value) : page.value
  saveListState({ id: String(id), top: rect ? Math.round(rect.top) : 0, page: anchorPage })
  closeDetailNow()
  try { window.history.replaceState({ ...(window.history.state || {}), mrdsSheet: undefined }, '') } catch (err) { /* 忽略 */ }
  // 从合集里钻进来再「展开整页」：带上来源，独立页也能「返回合集」
  const query = {}
  if (extra && extra.from) {
    query.from = String(extra.from)
    if (extra.index) query.n = String(extra.index)
    if (extra.total) query.total = String(extra.total)
  }
  router.push({ path: '/tool/mrds/post/' + encodeURIComponent(String(id)), query })
}

/** 模板里用 @click="openFullPage"，Vue 会把事件对象传进来，所以这里不接参数 */
function openFullPage() {
  const top = topDetail()
  const parent = detail.stack.length > 1 ? detail.stack[detail.stack.length - 2] : null
  goFullPage(top ? top.row : detail.row, parent ? { from: parent.id, index: top.index, total: top.total } : null)
}

const visibleFeatured = computed(() => (featuredOpen.value ? featured.value : featured.value.slice(0, FEATURED_COLLAPSED)))
const canShowMore = computed(() => rows.value.length < total.value)

/**
 * 打开/刷新页面时顺带拉一次"最新一层"。
 * 后端 POST /tool/web/refresh?quick=1 是异步的（sidecar 里跑，约 20 秒），
 * 所以这里不阻塞首屏：先把已有数据显示出来，20 秒后再静默刷新一次列表。
 */
const REFRESH_KEY = 'ms.mrds.lastRefresh'
const REFRESH_COOLDOWN = 3 * 60 * 1000
let refreshTimer = null
// 已经往下翻过、被推迟的那次刷新：等用户自己滑回顶部再执行
let pendingAutoRefresh = false

async function autoRefresh() {
  if (typeof window === 'undefined') return
  if (userMode.value) return
  if (refreshTimer) return
  let last = 0
  try {
    last = Number(window.localStorage.getItem(REFRESH_KEY) || 0)
  } catch (err) {
    last = 0
  }
  if (Date.now() - last < REFRESH_COOLDOWN) return
  try {
    window.localStorage.setItem(REFRESH_KEY, String(Date.now()))
  } catch (err) {
    /* 存不进去只是下次多点一次请求 */
  }
  request({ url: '/tool/web/refresh', method: 'post', params: { quick: 1 }, silent: true }).catch(() => {})
  refreshTimer = setTimeout(() => {
    refreshTimer = null
    if (userMode.value) return
    // 只在「还停在列表顶部、且没有往下翻出更多页」时整体重置。
    // load(true) 会把 rows 砍回第 1 页（实测 120 条 -> 24 条，视口被顶走 5000+ 像素，
    // 手机上表现出来就是"莫名回到顶部"）。已经往下翻过就不动，等用户自己回来再刷。
    if (rows.value.length <= size.value && window.scrollY < 200) {
      load(true)
    } else {
      pendingAutoRefresh = true
    }
    loadFacets()
  }, 22000)
}

onMounted(async () => {
  reportToolVisit('/tool/mrds')
  // 关掉浏览器自带的滚动锚定：它会和我们的"前插补偿"抢着改滚动位置，叠加后多跳约 290px。
  // 注意不能写在 scoped <style> 里——那里 html/body 会被加上 data-v 属性，永远匹配不到。
  document.documentElement.style.overflowAnchor = 'none'
  document.body.style.overflowAnchor = 'none'
  lastSeen.value = readLastSeen()
  // 已浏览（2026-12-31 终版）：未登录用 localStorage 兜底；250ms 一跳给视口内帖子累计停留
  if (!hasAccountToken()) viewedIds.value = new Set(readViewedLocal())
  viewedLastTick = typeof performance !== 'undefined' ? performance.now() : Date.now()
  viewedTickTimer = window.setInterval(viewedTick, VIEWED_TICK_MS)
  window.addEventListener('resize', onViewedResize)
  await nextTick()
  bindViewedObserver()
  if (typeof ResizeObserver !== 'undefined' && listWrapRef.value) {
    readLineRO = new ResizeObserver(scheduleReadLine)
    readLineRO.observe(listWrapRef.value)
  }
  const widgetLoads = Promise.allSettled([loadFacets(), loadFeatured(), loadPinned()])
  loadUserFlags()
  window.addEventListener('scroll', onWindowScroll, { passive: true })
  window.addEventListener('wheel', onUserWheel, { passive: true })
  window.addEventListener('touchmove', markUser, { passive: true })
  window.addEventListener('keydown', markUser)
  window.addEventListener('keydown', onSearchKey)
  window.addEventListener('scroll', onAnchorScroll, { passive: true })
  window.addEventListener('resize', onResize)
  window.addEventListener('popstate', onSheetPopState)
  window.addEventListener('keydown', onSheetKey)
  loadDownloads()
  // 面板有未结束的记录时才定时刷新，结束了就停
  dlTimer = setInterval(() => {
    const pending = dlRecords.value.some((r) => ['queued', 'preparing', 'importing', 'pending_import'].includes(r.state))
    if (dlOpen.value || pending) loadDownloads()
  }, 4000)
  // 从整页详情返回：把离开前的列表原样恢复（条目、页窗口、滚动位置）。
  // 必须在首屏 load 之前接管，否则 load(true) 会先把列表重置成第 1 页，
  // 文档高度不够时 scrollTo 会被钳到顶（就是"回到最上方"的成因）。
  // 快照能不能用已经在 setup 里算过（bootRestore）：不能用就根本不进这个分支，
  // 也就不会留下骨架屏状态（以前无快照的返回会永久卡在骨架上）。
  const snapshot = bootRestore ? bootSnapshot : null
  if (snapshot) applySnapshotFilters(snapshot.filters)
  if (snapshot && userMode.value) {
    clearListState()
    restoring.value = false
    await loadUserList(userFilter.value, false)
    autoRefresh()
    return
  }
  if (snapshot) {
    restoring.value = true
    try {
      clearListState()
      const from = Math.max(1, Number(snapshot.pageStart) || 1)
      const to = Math.max(from, Number(snapshot.page) || from)
      // 只恢复"离开时所在页附近"的窗口，而不是从第 1 页一路拉过来：
      // 否则翻到第 30 页再返回，就要拉 30 个页面的数据，白屏时间随深度线性变长。
      // 取 to-1..to 两页，配合上方"↑ 加载更新的"逐页往上补。
      const anchorPage = snapshot.anchor && snapshot.anchor.page ? Number(snapshot.anchor.page) : to
      const winTo = Math.max(1, Math.min(to, anchorPage))
      const winFrom = Math.max(1, winTo - 1)
      // 快照里带着离开时那几页的条目（还有分类/精选/置顶）：直接铺上，
      // 返回时就不用再等一轮 0.5–1.1s 的接口（这是"返回慢"的主因）。
      // 老版本快照没有这些字段，退回按页重拉，行为与以前一致。
      const cached = Array.isArray(snapshot.rows) && snapshot.rows.length > 0
      if (snapshot.size) size.value = Number(snapshot.size) || size.value
      if (cached) {
        rows.value = snapshot.rows
        total.value = Number(snapshot.total) || total.value
        if (snapshot.facets && typeof snapshot.facets === 'object') Object.assign(facets, snapshot.facets)
        if (Array.isArray(snapshot.featured)) featured.value = snapshot.featured
        if (Array.isArray(snapshot.pinned)) pinned.value = snapshot.pinned
      } else {
        // 按离开前的页窗口把这几页重新拉回来（一页 24 条，几页也就几个请求）
        const pageNums = []
        for (let n = winFrom; n <= winTo; n += 1) pageNums.push(n)
        const pageResults = await Promise.all(pageNums.map((n) => request({
          url: '/tool/web/posts',
          method: 'get',
          silent: true,
          headers: ownerHeaders(),
          params: filterParams({ page: n, size: size.value })
        }).catch(() => null)))
        const collected = []
        for (const res of pageResults) {
          const data = unwrap(res) || {}
          const list = Array.isArray(data.rows) ? data.rows : []
          const seen = new Set(collected.map((r) => String(r.id)))
          collected.push(...list.filter((r) => !seen.has(String(r.id))))
          total.value = Number(data.total) || total.value
        }
        rows.value = collected
      }
      // page/pageStart 必须等于"当前 rows 实际覆盖的页范围"：
      // 有缓存时 rows 是快照里的 pageStart..page（可能是两页），若照旧只写 winTo，
      // 之后点「加载更多」会把已经加载过的那页再请求一遍 —— 去重后一条都不新增。
      if (cached) {
        pageStart.value = from
        page.value = to
      } else {
        pageStart.value = winFrom
        page.value = winTo
      }
      if (!cached) {
        // ★ 先等精选/置顶/分类这些异步区块渲染完再滚：
        //   它们没渲染时文档矮，scrollTo 会被钳到中途（先看到图一的位置），
        //   等区块出现文档变高，再补一次滚动就"跳"到图二 —— 用户看到的两次跳跃就是这么来的。
        await widgetLoads
      }
      await nextTick()
      const targetY = Number(snapshot.scrollY) || 0
      // 命中快照缓存时文档一两帧就到位，给 240ms 足够；没有缓存时区块还在长，留原来的 1200ms。
      await alignListAnchor(snapshot.anchor || null, targetY, cached ? 240 : 1200)
      armRestoreGuard(snapshot.anchor || null, targetY)
      if (window.__mrDebugRestore) {
        console.log('[restore]', JSON.stringify({ targetY, y: Math.round(window.scrollY), h: document.documentElement.scrollHeight, cards: rows.value.length, cached }))
      }
    } finally {
      // 无论如何都要揭幕：复位以前只写在正常路径上，元素缺失或中途抛错就会永久停在骨架屏
      // （数据其实都在 DOM 里，只是整页 opacity:0 且不可点）。
      restoring.value = false
    }
    // 清掉 URL 上的 restore/focus 参数用 history.replaceState，而不是 router.replace：
    // router.replace 会触发一次导航，路由的 scrollBehavior 立刻把页面顶回 0（刚恢复的位置就没了）
    try {
      window.history.replaceState(window.history.state, '', '/tool/mrds')
    } catch (err) {
      /* 忽略 */
    }
    const focusRestore = Number(route.query && route.query.focus)
    if (focusRestore) {
      const el = document.querySelector('[data-post-id="' + focusRestore + '"]')
      if (el) {
        el.classList.add('mr-hit')
        setTimeout(() => el.classList.remove('mr-hit'), 2400)
      }
    }
    autoRefresh()
    return
  }

  if (userMode.value) await loadUserList(userFilter.value, false)
  else await load(true)
  autoRefresh()
  await nextTick()
  scheduleReadLine()

  // 从详情页返回（?focus=id）：以用户点的那一条为准，其它定位逻辑一律让路
  const focusId = Number(route.query && route.query.focus)
  if (focusId) {
    await focusPost(focusId)
    router.replace({ path: '/tool/mrds' })
    return
  }

  // 上次浏览位置只做"提示"，不自动滚——大多数时候用户就是想从最新开始看
  const anchor = readAnchor()
  if (anchor && anchor.id && Number(anchor.id) !== Number(rows.value[0] && rows.value[0].id)) {
    lastAnchor.value = anchor
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onWindowScroll)
  window.removeEventListener('wheel', onUserWheel, { passive: true })
  window.removeEventListener('touchmove', markUser, { passive: true })
  window.removeEventListener('keydown', markUser)
  window.removeEventListener('keydown', onSearchKey)
  window.removeEventListener('scroll', onAnchorScroll)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('popstate', onSheetPopState)
  window.removeEventListener('keydown', onSheetKey)
  if (scrollTimer) window.clearTimeout(scrollTimer)
  if (restoreGuardTimer) window.clearTimeout(restoreGuardTimer)
  if (anchorTimer) window.clearTimeout(anchorTimer)
  if (tagSearchTimer) window.clearTimeout(tagSearchTimer)
  if (dayCountsTimer) window.clearTimeout(dayCountsTimer)
  if (dlTimer) clearInterval(dlTimer)
  window.removeEventListener('resize', onViewedResize)
  if (viewedTickTimer) { window.clearInterval(viewedTickTimer); viewedTickTimer = 0 }
  if (viewedSyncTimer) { window.clearTimeout(viewedSyncTimer); viewedSyncTimer = 0 }
  flushViewedSync()
  if (viewedIO) { viewedIO.disconnect(); viewedIO = null }
  viewedVisible.clear()
  if (readLineRO) { readLineRO.disconnect(); readLineRO = null }
  if (readLineRaf) { window.cancelAnimationFrame(readLineRaf); readLineRaf = 0 }
  listSeq += 1
  facetsSeq += 1
  tagSearchSeq += 1
  dayCountsSeq += 1
})

/* ===== 改版 v2（2026-12-29）：页头统计 / 更多筛选计数 / 已选条件摘要 / 关键词快捷键 ===== */
const searchInput = ref(null)
const fmtCount = (n) => Number(n || 0).toLocaleString('en-US')
function orientNum(key) {
  const hit = (facets.orientations || []).find((x) => String(x.o || '') === key)
  const n = hit ? Number(hit.c || 0) : 0
  return n ? n.toLocaleString('en-US') : ''
}
/** 今日新增：facets.dates 里日期等于今天的那一项 */
const todayCount = computed(() => {
  const d = new Date()
  const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
  const hit = (facets.dates || []).find((x) => x && x.date === key)
  return hit ? Number(hit.count || 0) : 0
})
const headStatText = computed(() => {
  const base = fmtCount(Number(facets.total) || total.value || 0) + ' 条'
  return todayCount.value ? base + ' · 今日 ' + fmtCount(todayCount.value) : base
})
/** 「更多筛选」按钮上的角标：收在面板里的已选项 */
const moreFilterCount = computed(() => (minVideos.value ? 1 : 0) + (userFilter.value ? 1 : 0) + (tagsSelected.value.length ? 1 : 0))
/** 已选条件摘要：让当前生效的筛选一眼可见，并支持单个移除 */
const activeChips = computed(() => {
  const list = []
  if (videoType.value) list.push({ key: 'type', label: '类型', text: videoType.value === 'video' ? '视频' : '图文', arg: '' })
  if (orientation.value) list.push({ key: 'orient', label: '方向', text: orientation.value === 'l' ? '横屏' : '竖屏', arg: '' })
  if (dateFrom.value || dateTo.value) {
    const range = dateFrom.value ? (dateTo.value && dateTo.value !== dateFrom.value ? dateFrom.value + ' ~ ' + dateTo.value : dateFrom.value) : '截至 ' + dateTo.value
    list.push({ key: 'date', label: '时间', text: range + (dateAsFilter.value ? ' · 只看这段时间' : ''), arg: '' })
  }
  if (minVideos.value) list.push({ key: 'minV', label: '段数', text: '≥' + minVideos.value + ' 段', arg: '' })
  if (userFilter.value) list.push({ key: 'user', label: '我的', text: userFilter.value === 'fav' ? '收藏' : (userFilter.value === 'seen' ? '浏览记录' : '未看'), arg: '' })
  for (const t of tagsSelected.value) list.push({ key: 'tag', label: '#', text: t, arg: t })
  if (category.value) list.push({ key: 'category', label: '分类', text: category.value, arg: '' })
  const kw = String(q.value || '').trim()
  if (kw) list.push({ key: 'q', label: '搜索', text: kw, arg: '' })
  return list
})
function clearChip(chip) {
  if (!chip) return
  switch (chip.key) {
    case 'type': pickVideoType(''); break
    case 'orient': pickOrientation(''); break
    case 'date': clearDate(); break
    case 'minV': pickMinVideos(''); break
    case 'user': pickUserFilter(userFilter.value); break
    case 'tag': toggleTag(chip.arg); break
    case 'category': pickCategory(category.value); break
    case 'q': q.value = ''; onSearch(); break
  }
}
function clearAllFilters() {
  q.value = ''
  category.value = ''
  videoType.value = ''
  minVideos.value = ''
  orientation.value = ''
  userFilter.value = ''
  tagsSelected.value = []
  dateJumped.value = ''
  calRange.value = []
  dateFrom.value = ''
  dateTo.value = ''
  datePickerValue.value = null
  applyFilterChange()
}
/** 空态标题：收藏/浏览记录空与筛选无命中，说法不同 */
const emptyTitle = computed(() => {
  const filtered = Boolean(q.value || category.value || tagsSelected.value.length
    || (dateAsFilter.value && (dateFrom.value || dateTo.value))
    || videoType.value || minVideos.value || orientation.value)
  if (userFilter.value === 'fav' && !filtered) return '还没有收藏'
  if (userFilter.value === 'seen' && !filtered) return '还没有浏览记录'
  return '没有找到匹配的内容'
})
/** 全局按 / 聚焦搜索框（弹层打开或在输入时不抢） */
function onSearchKey(e) {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
  if (detail.open) return
  const t = e.target
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
  const el = searchInput.value
  if (!el) return
  e.preventDefault()
  el.focus()
  if (el.select) el.select()
}
/** 搜索框内按 Esc：清空关键词并失焦（清空后重新拉列表） */
function onSearchEsc(e) {
  if (e.key !== 'Escape') return
  const el = searchInput.value
  if (!el || document.activeElement !== el) return
  if (q.value) { q.value = ''; applyFilterChange() }
  el.blur()
}

watch(() => [q.value], () => { /* 由 onSearch 触发，避免每次输入都请求 */ })
watch(tagQuery, () => {
  if (tagDrawer.value) scheduleTagSearch()
})
watch(tagDrawer, (open) => {
  if (open) {
    scheduleTagSearch()
    return
  }
  if (tagSearchTimer) { clearTimeout(tagSearchTimer); tagSearchTimer = 0 }
  tagSearchSeq += 1
  tagSearchLoading.value = false
})
watch(calOpen, (open) => {
  if (open && calMonth.value && (!monthCounts[calMonth.value] || dayCountsError.value)) loadDayCounts(calMonth.value)
})
</script>

<template>
  <ToolLayout
    class="mrds-tl"
    title="每日大赛"
    :local-only="false"
    max-width="none"
    hide-crumbs
  >
    <template #titleExtra>
      <span class="head-stat">{{ headStatText }}</span>
    </template>
    <template #headActions>
      <div class="head-tools">
        <label class="search-box">
          <el-icon :size="16"><Search /></el-icon>
          <input
            ref="searchInput"
            v-model="q"
            type="search"
            placeholder="搜索标题 / 标签 / 分类…"
            aria-label="搜索标题 / 标签 / 分类"
            autocomplete="off"
            @keyup.enter="onSearch"
            @keydown="onSearchEsc"
          />
          <kbd>/</kbd>
        </label>
        <!-- 人工复核过的情境片单；静态页，不占接口，新窗口打开以免打乱这里的滚动位置 -->
        <a
          class="mr-curation"
          href="/curation/"
          target="_blank"
          rel="noopener"
          title="按情境整理的专题片单：隔墙、墙洞、桌下、夫前、电话里、不知情…"
        >隐秘在场 ↗</a>
      </div>
    </template>
    <!-- 从整页返回时的骨架屏：避免"白屏一大片" -->
    <div v-if="restoring" class="mr-skel-wrap" aria-hidden="true">
      <div class="mr-skel-line"></div>
      <div class="mr-skel-grid">
        <div v-for="n in 12" :key="n" class="mr-skel-card">
          <div class="mr-skel-cover"></div>
          <div class="mr-skel-text"></div>
          <div class="mr-skel-text short"></div>
        </div>
      </div>
    </div>
    <div class="mrds" :class="{ 'mr-restoring': restoring }">
      <!-- 控制台：分类轨 + 一行筛选 + 折叠的更多筛选 + 已选条件摘要 -->
      <div class="deck">
        <div class="cat-rail" role="tablist" aria-label="分类">
          <button
            type="button"
            class="cat"
            :class="{ 'is-on': category === '' }"
            role="tab"
            :aria-selected="category === ''"
            @click="pickCategory('')"
          ><span>全部</span><span class="cnt">{{ fmtCount(facets.total) }}</span></button>
          <button
            v-for="c in facets.categories"
            :key="c.name"
            type="button"
            class="cat"
            :class="{ 'is-on': category === c.name }"
            role="tab"
            :aria-selected="category === c.name"
            @click="pickCategory(c.name)"
          ><span>{{ c.name }}</span><span class="cnt">{{ fmtCount(c.count) }}</span></button>
        </div>

        <div class="deck-row">
          <div class="seg" role="group" aria-label="内容类型">
            <span class="seg-label">类型</span>
            <button type="button" :class="{ 'is-on': videoType === '' }" :aria-pressed="videoType === ''" @click="pickVideoType('')">全部</button>
            <button type="button" :class="{ 'is-on': videoType === 'video' }" :aria-pressed="videoType === 'video'" @click="pickVideoType('video')">视频</button>
            <button type="button" :class="{ 'is-on': videoType === 'image' }" :aria-pressed="videoType === 'image'" @click="pickVideoType('image')">图文</button>
          </div>
          <div class="seg" role="group" aria-label="画面方向">
            <span class="seg-label">方向</span>
            <button type="button" :class="{ 'is-on': orientation === '' }" :aria-pressed="orientation === ''" @click="pickOrientation('')">全部</button>
            <button type="button" :class="{ 'is-on': orientation === 'l' }" :aria-pressed="orientation === 'l'" :title="orientationHint" @click="pickOrientation('l')">横屏<span v-if="orientNum('l')" class="cnt">{{ orientNum('l') }}</span></button>
            <button type="button" :class="{ 'is-on': orientation === 'p' }" :aria-pressed="orientation === 'p'" :title="orientationHint" @click="pickOrientation('p')">竖屏<span v-if="orientNum('p')" class="cnt">{{ orientNum('p') }}</span></button>
          </div>
          <div class="seg" role="group" aria-label="时间">
            <span class="seg-label">时间</span>
            <button type="button" :class="{ 'is-on': !dateFrom && !dateTo }" :aria-pressed="!dateFrom && !dateTo" @click="clearDate">全部时间</button>
            <button type="button" :class="{ 'is-on': Boolean(dateFrom || dateTo) && dateMode === 'day' }" :aria-pressed="Boolean(dateFrom || dateTo) && dateMode === 'day'" @click="setDateMode('day')">按日</button>
            <button type="button" :class="{ 'is-on': Boolean(dateFrom || dateTo) && dateMode === 'month' }" :aria-pressed="Boolean(dateFrom || dateTo) && dateMode === 'month'" @click="setDateMode('month')">按月</button>
            <!-- 自建月历：每格显示当天条数，点一天就跳过去（Element 的日期控件不支持自定义每格内容） -->
            <el-popover v-model:visible="calOpen" placement="bottom-start" :width="320" trigger="click" popper-class="mr-cal-popper">
              <template #reference>
                <button type="button" class="mr-cal-btn" :class="{ 'is-on': Boolean(calOpen || dateFrom || dateTo) }">
                  {{ dateFrom ? (dateTo && dateTo !== dateFrom ? dateFrom + ' ~ ' + dateTo : dateFrom) : (dateTo ? '截至 ' + dateTo : '选择日期') }}
                </button>
              </template>
              <MrdsCalendar
                v-model="calRange"
                :counts="dayCounts"
                :init-month="dateFrom ? dateFrom.slice(0, 7) : ''"
                @pick="onCalendarPick"
                @month="onCalendarMonth"
              />
              <p v-if="dayCountsError" class="mr-drawer-hint mr-err">
                {{ dayCountsError }}
                <button type="button" class="mr-chip mr-chip-sm" @click="loadDayCounts(calMonth)">重试</button>
              </p>
              <p v-else-if="dayCountsLoading" class="mr-drawer-hint">正在统计本月每天的数量…</p>
              <div class="mr-cal-foot">
                <label class="mr-cal-filter">
                  <input v-model="dateAsFilter" type="checkbox" @change="onDateFilterToggle" />
                  只看这段时间
                </label>
                <button type="button" class="mr-chip mr-chip-sm" @click="clearDate">清除</button>
              </div>
            </el-popover>
          </div>
          <div class="deck-right">
            <button
              type="button"
              class="more-btn"
              :aria-expanded="filtersOpen ? 'true' : 'false'"
              @click="filtersOpen = !filtersOpen"
            >
              <el-icon :size="14"><Operation /></el-icon>
              更多筛选
              <span v-if="moreFilterCount" class="badge">{{ moreFilterCount }}</span>
              <el-icon class="chev" :size="14"><ArrowDown /></el-icon>
            </button>
          </div>
        </div>

        <div v-show="filtersOpen" class="deck-extra">
          <div class="seg" role="group" aria-label="视频段数">
            <span class="seg-label">段数</span>
            <button type="button" :class="{ 'is-on': minVideos === '' }" :aria-pressed="minVideos === ''" @click="pickMinVideos('')">不限</button>
            <button type="button" :class="{ 'is-on': minVideos === '1' }" :aria-pressed="minVideos === '1'" title="至少 1 段视频" @click="pickMinVideos('1')">≥1</button>
            <button type="button" :class="{ 'is-on': minVideos === '2' }" :aria-pressed="minVideos === '2'" title="至少 2 段视频" @click="pickMinVideos('2')">≥2</button>
            <button type="button" :class="{ 'is-on': minVideos === '3' }" :aria-pressed="minVideos === '3'" title="至少 3 段视频" @click="pickMinVideos('3')">≥3</button>
          </div>
          <div class="seg" role="group" aria-label="我的内容">
            <span class="seg-label">我的</span>
            <button type="button" :class="{ 'is-on': userFilter === 'fav' }" :aria-pressed="userFilter === 'fav'" @click="pickUserFilter('fav')">★ 收藏<span class="cnt">{{ favIds.size }}</span></button>
            <button type="button" :class="{ 'is-on': userFilter === 'seen' }" :aria-pressed="userFilter === 'seen'" @click="pickUserFilter('seen')">浏览记录<span class="cnt">{{ seenIds.size }}</span></button>
            <button type="button" :class="{ 'is-on': userFilter === 'unseen' }" :aria-pressed="userFilter === 'unseen'" @click="pickUserFilter('unseen')">未看</button>
          </div>
          <div v-if="facets.tags.length" class="seg seg-tags" role="group" aria-label="标签">
            <span class="seg-label">标签</span>
            <button
              v-for="t in hotTags"
              :key="t.name"
              type="button"
              class="tag-chip"
              :class="{ 'is-on': tagsSelected.includes(t.name) }"
              :aria-pressed="tagsSelected.includes(t.name)"
              @click="toggleTag(t.name)"
            >#{{ t.name }}</button>
            <button type="button" class="tag-chip dashed" @click="tagDrawer = true">搜索全部标签（{{ tagTotalDisplay }}）…</button>
            <button v-if="tagsSelected.length" type="button" class="tag-chip dashed" @click="clearTags">清空已选 {{ tagsSelected.length }}</button>
          </div>
          <p class="deck-hint" title="后台正在逐条补真实日期；只有补到日期的条目才能被日期筛到">
            已有日期 {{ fmtCount(facets.dated) }} / {{ fmtCount(facets.total) }} · 只有补到真实日期的条目才能被日期筛到
          </p>
        </div>

        <div v-if="activeChips.length" class="active-row">
          <span v-for="c in activeChips" :key="c.key + ':' + (c.arg || '')" class="af-chip">
            <b>{{ c.label }}</b> {{ c.text }}
            <button type="button" :aria-label="'移除筛选 ' + c.label" @click="clearChip(c)">×</button>
          </span>
          <button type="button" class="af-clear" @click="clearAllFilters">清除全部</button>
        </div>
      </div>

      <div v-if="facetsError" class="mr-resume">
        <span class="mr-resume-text mr-err">{{ facetsError }}</span>
        <button type="button" class="mr-chip mr-chip-date" @click="loadFacets">重试</button>
      </div>

      <!-- 悬浮提示（2026-12-31；2027-01-01 统一格式）：上次看到 / 上次浏览 两条统一为「上次看到（X）：标题」句式 + 同宽 + 同按钮「回到那条」 -->
      <div v-if="lastSeen || lastAnchor" class="mr-float-stack" role="region" aria-label="浏览位置提示">
        <div v-if="lastSeen" class="mr-float-item" data-testid="float-last-seen">
          <span class="mr-float-text" :title="'上次看到（' + lastSeenAgo + '）：' + lastSeen.title">上次看到（{{ lastSeenAgo }}）：{{ lastSeen.title }}</span>
          <button type="button" class="mr-chip mr-chip-date" :disabled="locating" @click="gotoLastSeen">
            {{ locating ? '定位中…' : '回到那条' }}
          </button>
          <button type="button" class="mr-chip mr-chip-date mr-resume-x" @click="dismissLastSeen">×</button>
        </div>
        <div v-if="lastAnchor" class="mr-float-item" data-testid="float-last-anchor">
          <span class="mr-float-text" :title="'上次浏览（' + anchorAgo + '）：' + anchorTitle">上次浏览（{{ anchorAgo }}）：{{ anchorTitle }}</span>
          <button type="button" class="mr-chip mr-chip-date" :disabled="locating" @click="jumpToAnchor">
            {{ locating ? '定位中…' : '回到那条' }}
          </button>
          <button type="button" class="mr-chip mr-chip-date mr-resume-x" @click="dismissAnchor">×</button>
        </div>
      </div>

      <!-- 日期跳转提示：让用户知道现在不在最新位置，并给一键返回 -->
      <div v-if="dateJumped" class="mr-resume mr-datejump">
        <span class="mr-resume-text">已跳到 {{ dateJumped }}{{ dateTo && dateTo !== dateJumped ? ' 起（区间到 ' + dateTo + '）' : '' }}{{ dateAsFilter ? ' · 只看这段时间' : '' }}</span>
        <button type="button" class="mr-chip mr-chip-date" @click="backToLatestFromDate">回到最新</button>
        <button type="button" class="mr-chip mr-chip-date mr-resume-x" @click="clearDate">×</button>
      </div>

      <!-- 上次浏览停在… 已并入上方 .mr-float-stack 悬浮提示（2026-12-31） -->

      <!-- 已经从上次位置跳回来之后，给一个"回到最新"的出口 -->
      <div v-if="anchorRestored" class="mr-newer">
        <span class="mr-newer-text">已回到上次浏览的位置</span>
        <button type="button" class="mr-chip mr-chip-date" @click="backToLatest(); dismissAnchorRestored()">回到最新</button>
        <button type="button" class="mr-chip mr-chip-date" @click="dismissAnchorRestored">×</button>
      </div>

      <!-- 跳转到深层后：上面还有更新的内容，给一个往上加载的入口，不把"追新"堵死 -->
      <div v-if="pageStart > 1" class="mr-newer">
        <span class="mr-newer-text">当前从第 {{ pageStart }} 页开始（上方还有 {{ (pageStart - 1) * size }} 条更新的内容）</span>
        <button type="button" class="mr-chip mr-chip-date" :disabled="loading" @click="loadNewer">↑ 加载更新的</button>
        <button type="button" class="mr-chip mr-chip-date" :disabled="loading" @click="backToLatest">回到最新</button>
      </div>

      <!-- 编辑精选：源站首页那批编辑精选（和分类 feed 不重叠），横向滑，可展开 -->
      <section v-if="featured.length && !hasActiveFilter" class="mr-featured">
        <header class="band-head">
          <div class="band-title">
            <el-icon :size="16" class="band-ico"><MagicStick /></el-icon>
            <h2>编辑精选</h2>
          </div>
          <button
            v-if="featured.length > FEATURED_COLLAPSED"
            type="button"
            class="link-btn"
            @click="featuredOpen = !featuredOpen"
          >
            {{ featuredOpen ? '收起' : '查看全部 ' + featured.length + ' 条' }}
          </button>
        </header>
        <div class="feat-strip">
          <article
            v-for="row in visibleFeatured"
            :key="row.id"
            class="fcard"
            @click="openDetail(row)"
          >
            <div class="fcover">
              <img v-if="row.cover" :src="row.cover" alt="" loading="lazy" @error="coverFail(row)" />
              <span v-else class="cover-ph">{{ row.category || '视频' }}</span>
            </div>
            <h3 class="ftitle" :title="row.title">{{ row.title }}</h3>
          </article>
        </div>
      </section>

      <!-- 置顶块：在「全部」下展示。我们的"全部"对应源站的每日大赛分类页，
           那 3 条置顶本来就是这个分类页顶部的固定内容 -->
      <section v-if="!hasActiveFilter && pinned.length" class="mr-pinned">
        <header class="band-head">
          <div class="band-title"><h2>置顶推荐</h2></div>
        </header>
        <div class="pinned-grid">
          <article v-for="row in pinned" :key="row.id" class="pcard" @click="openDetail(row, $event)">
            <div class="pcover">
              <img v-if="row.cover" :src="row.cover" alt="" loading="lazy" @error="coverFail(row)" />
              <span v-else class="cover-ph">{{ row.category || '视频' }}</span>
              <span class="pin">置顶</span>
            </div>
            <h3 class="ptitle" :title="row.title">{{ row.title }}</h3>
            <p class="pmeta">{{ cardDate(row) }}</p>
          </article>
        </div>
      </section>

      <!-- 标签抽屉：搜索 + 多选（包含任一即可）+ 逐个屏蔽 -->
      <el-drawer v-model="tagDrawer" title="标签" :size="drawerSize" :append-to-body="true">
        <div class="mr-drawer">
          <input v-model="tagQuery" class="mr-drawer-search" type="search" placeholder="搜索全部标签…" />
          <p class="mr-drawer-hint">
            已选 {{ tagsSelected.length }} 个（包含任一即命中）· 已屏蔽 {{ blockedTags.length }} 个 · 共 {{ tagTotalDisplay }} 个标签
          </p>
          <template v-if="tagsSelected.length">
            <h4 class="mr-drawer-sub">已选标签</h4>
            <div class="mr-drawer-tags">
              <span v-for="t in selectedTagObjects" :key="'s' + t.name" class="mr-drawer-tag on">
                <button type="button" class="mr-drawer-pick" @click="toggleTag(t.name)">
                  #{{ t.name }} <em v-if="t.count !== null">{{ t.count }}</em>
                </button>
                <button type="button" class="mr-drawer-block" :disabled="blockingTag === t.name" @click="toggleBlockTag(t.name)">屏蔽</button>
              </span>
            </div>
          </template>
          <p v-if="tagSearchLoading" class="mr-drawer-hint">搜索中…</p>
          <p v-else-if="tagSearchError" class="mr-drawer-hint mr-err">
            {{ tagSearchError }}
            <button type="button" class="mr-chip mr-chip-sm" @click="runTagSearch()">重试</button>
          </p>
          <p v-else-if="tagQuery.trim() && tagSearchRows.length" class="mr-drawer-hint">
            匹配 {{ tagSearchTotal }} 个标签{{ tagSearchTotal > tagSearchRows.length ? '，显示前 ' + tagSearchRows.length + ' 个' : '' }}
          </p>
          <div class="mr-drawer-tags">
            <span v-for="t in drawerTags" :key="t.name" class="mr-drawer-tag" :class="{ on: tagsSelected.includes(t.name) }">
              <button type="button" class="mr-drawer-pick" @click="toggleTag(t.name)">
                #{{ t.name }} <em>{{ t.count }}</em>
              </button>
              <button
                type="button"
                class="mr-drawer-block"
                :disabled="blockingTag === t.name"
                :title="blockedTags.includes(t.name) ? '取消屏蔽' : '屏蔽这个标签'"
                @click="toggleBlockTag(t.name)"
              >
                {{ blockedTags.includes(t.name) ? '取消屏蔽' : '屏蔽' }}
              </button>
            </span>
            <p v-if="!drawerTags.length && !tagSearchLoading && !tagSearchError" class="mr-drawer-hint">
              {{ tagQuery.trim() ? '没有匹配的标签' : '暂无标签' }}
            </p>
          </div>
          <template v-if="blockedTags.length">
            <h4 class="mr-drawer-sub">已屏蔽（列表里不再出现）</h4>
            <div class="mr-drawer-tags">
              <span v-for="b in blockedTags" :key="b" class="mr-drawer-tag blocked">
                <button type="button" class="mr-drawer-pick" @click="toggleBlockTag(b)">#{{ b }}</button>
                <button type="button" class="mr-drawer-block" :disabled="blockingTag === b" @click="toggleBlockTag(b)">取消屏蔽</button>
              </span>
            </div>
          </template>
        </div>
      </el-drawer>

      <div v-if="listError" class="mr-resume">
        <span class="mr-resume-text mr-err">{{ listError }}</span>
        <button type="button" class="mr-chip mr-chip-date" @click="retryList">重试</button>
        <button type="button" class="mr-chip mr-chip-date mr-resume-x" @click="listError = ''">×</button>
      </div>

      <section class="list-sec">
        <header class="band-head list-head">
          <div class="band-title"><h2>最新内容</h2></div>
          <div class="views" role="tablist" aria-label="视图">
            <button
              v-for="v in VIEWS"
              :key="v.value"
              type="button"
              role="tab"
              :aria-selected="view === v.value"
              :class="{ 'is-on': view === v.value }"
              :title="v.title"
              @click="setView(v.value)"
            >{{ v.label }}</button>
          </div>
        </header>

        <!-- 只有"一条都没有"时才用整页占位；已经有内容时加载更多/更新，
             绝不能把列表卸载掉：文档会瞬间塌陷，滚动位置被浏览器钳到顶部 -->
        <!-- 列表内容外包一层：右侧「已浏览」竖线以它为坐标基准（绝对定位，不占布局） -->
        <div ref="listWrapRef" class="mr-listwrap">
        <p v-if="loading && !rows.length" class="mr-state">加载中…</p>
        <div v-else-if="!rows.length && !listError" class="empty">
          <b>{{ emptyTitle }}</b>
          <p>{{ emptyHint }}</p>
        </div>
        <p v-else-if="!rows.length" class="mr-state">加载失败，请重试</p>
        <p v-else-if="!visibleRows.length" class="mr-state">这一页都看过了，继续「加载更多」吧</p>

        <!-- 网格 / 海报 / 大卡 -->
        <div v-else-if="view === 'grid' || view === 'poster' || view === 'big'" class="grid" :class="'view-' + view">
          <article
            v-for="row in visibleRows"
            :key="row.id"
            class="card"
            :data-post-id="row.id"
            @click="openDetail(row, $event)"
          >
            <div class="mr-cover cover">
              <img v-if="row.cover" :src="row.cover" alt="" loading="lazy" @error="coverFail(row)" />
              <span v-else class="cover-ph">{{ row.category || '视频' }}</span>
              <span v-if="!Number(row.hasDetail)" class="todo">待抓</span>
              <button
                type="button"
                class="fav"
                :class="{ 'is-on': favIds.has(Number(row.id)) }"
                :title="favIds.has(Number(row.id)) ? '取消收藏' : '收藏'"
                :aria-label="favIds.has(Number(row.id)) ? '取消收藏' : '收藏'"
                :aria-pressed="favIds.has(Number(row.id))"
                @click="toggleCardFav(row, $event)"
              >
                <el-icon :size="15"><component :is="favIds.has(Number(row.id)) ? StarFilled : Star" /></el-icon>
              </button>
              <span v-if="seenIds.has(Number(row.id))" class="seen-tag">看过</span>
              <span v-if="row.hasVideo" class="play-dot" aria-hidden="true">
                <svg viewBox="0 0 12 12"><path d="M3 1.5l7 4.5-7 4.5z" /></svg>
              </span>
            </div>
            <div class="body">
              <h3 class="mr-title title" :title="row.title">{{ row.title }}</h3>
              <div v-if="(row.tags || []).length" class="tags">
                <span v-for="t in (row.tags || []).slice(0, 3)" :key="t">#{{ t }}</span>
              </div>
              <div class="meta"><span>{{ cardDate(row) }}</span><span v-if="row.category">{{ row.category }}</span></div>
            </div>
          </article>
        </div>

        <!-- 列表 -->
        <div v-else-if="view === 'list'" class="rows">
          <article v-for="row in visibleRows" :key="row.id" class="row" :data-post-id="row.id" @click="openDetail(row, $event)">
            <div class="row-cover">
              <img v-if="row.cover" :src="row.cover" alt="" loading="lazy" @error="coverFail(row)" />
              <span v-else>{{ row.category || '视频' }}</span>
            </div>
            <div class="row-main">
              <h3 class="mr-title row-title" :title="row.title">{{ row.title }}</h3>
              <div v-if="(row.tags || []).length" class="row-tags"><span v-for="t in (row.tags || [])" :key="t">#{{ t }}</span></div>
            </div>
            <div class="row-side">
              <span v-if="seenIds.has(Number(row.id))" class="seen-tag">看过</span>
              <span>{{ cardDate(row) }}</span>
              <button
                type="button"
                class="fav"
                :class="{ 'is-on': favIds.has(Number(row.id)) }"
                :title="favIds.has(Number(row.id)) ? '取消收藏' : '收藏'"
                :aria-label="favIds.has(Number(row.id)) ? '取消收藏' : '收藏'"
                :aria-pressed="favIds.has(Number(row.id))"
                @click="toggleCardFav(row, $event)"
              >
                <el-icon :size="15"><component :is="favIds.has(Number(row.id)) ? StarFilled : Star" /></el-icon>
              </button>
            </div>
          </article>
        </div>

        <!-- 紧凑 -->
        <div v-else class="compact">
          <article v-for="(row, i) in visibleRows" :key="row.id" class="crow" :data-post-id="row.id" @click="openDetail(row, $event)">
            <span class="crow-idx">{{ i + 1 }}</span>
            <span class="mr-title crow-title" :title="row.title">{{ row.title }}</span>
            <span class="crow-tags">{{ (row.tags || []).slice(0, 2).map((t) => '#' + t).join(' ') }}</span>
            <span class="crow-date">{{ cardDate(row) }}</span>
            <button
              type="button"
              class="fav"
              :class="{ 'is-on': favIds.has(Number(row.id)) }"
              :title="favIds.has(Number(row.id)) ? '取消收藏' : '收藏'"
              :aria-label="favIds.has(Number(row.id)) ? '取消收藏' : '收藏'"
              :aria-pressed="favIds.has(Number(row.id))"
              @click="toggleCardFav(row, $event)"
            >
              <el-icon :size="15"><component :is="favIds.has(Number(row.id)) ? StarFilled : Star" /></el-icon>
            </button>
          </article>
        </div>

        <!-- 触底会自动加载；按钮保留，作为自动加载失效时的兜底与"还有多少"的提示 -->
        <div v-if="visibleRows.length" class="load-more">
          <button v-if="canShowMore" type="button" class="btn-more" :disabled="loadingMore" @click="loadMore">
            {{ loadingMore ? '正在加载更多…' : '加载更多（已加载 ' + rows.length + ' / 共 ' + total + ' 条）' }}
          </button>
          <span v-else class="mr-done">已全部加载（{{ total }} 条）</span>
        </div>

        <!-- 已浏览竖线（2026-12-31 终版）：与当前已加载列表等高、随无限加载延长；按行着色 —— 行内已浏览帖子 > 一半 → 绿，否则灰 -->
        <div
          v-if="readLineBox.height > 0"
          class="mr-readline"
          :style="{ top: readLineBox.top + 'px', height: readLineBox.height + 'px' }"
          aria-hidden="true"
        >
          <div
            v-for="(s, i) in readSegs"
            :key="i"
            class="mr-readline__seg"
            :style="{ top: s.top + 'px', height: s.height + 'px' }"
          ></div>
        </div>
        </div>
      </section>
    </div>

    <!-- 下载记录：右下角的浮窗，能看进度与结果 -->
    <!-- 按钮常驻：没有记录时也要能点开看"还没有记录"。
         之前写成 v-if="dlRecords.length"，清空记录后按钮整个消失了，用户找不到入口 -->
    <div class="mr-dl">
      <button type="button" class="mr-dl-toggle" @click="toggleDownloadPanel">
        下载记录{{ dlRecords.length ? ' · ' + dlRecords.length : '' }}
      </button>
      <div v-if="dlOpen" class="mr-dl-panel">
        <header class="mr-dl-head">
          <b>下载记录</b>
          <button type="button" class="mr-dl-expand" @click="dlDialog = true">展开</button>
          <button type="button" class="mr-dl-x" @click="dlOpen = false">✕</button>
        </header>
        <p v-if="!dlRecords.length" class="mr-dl-empty">还没有记录</p>
        <ul class="mr-dl-list">
          <li
            v-for="row in dlRows"
            :key="row.r.id"
            class="mr-dl-item"
            :title="row.r.title"
            role="button"
            tabindex="0"
            @click="dlOpenPost(row.r)"
            @keydown.enter.prevent="dlOpenPost(row.r)"
          >
            <img v-if="row.r.cover" class="mr-dl-mini" :src="row.r.cover" alt="" loading="lazy" />
            <span v-else class="mr-dl-mode" :class="row.r.mode">{{ dlModeShort(row.r) }}</span>
            <div class="mr-dl-body">
              <div class="mr-dl-line">
                <span class="mr-dl-title">{{ row.r.title || ('#' + row.r.postId) }}</span>
                <span class="mr-dl-state" :class="row.r.state">{{ row.ph.label }}</span>
                <span class="mr-dl-time">{{ dlTime(row.r.createdAt) }}</span>
              </div>
              <div class="mr-dl-bar" :class="row.ph.tone">
                <i :style="{ width: row.ph.bar + '%' }"></i>
              </div>
            </div>
          </li>
        </ul>
      </div>
    </div>

    <!-- 下载记录全屏弹窗：浮窗只放最近几条，看全部用这个 -->
    <el-dialog v-model="dlDialog" title="下载记录" width="720px" append-to-body align-center draggable>
      <div class="mr-dl-full">
        <p v-if="!dlRecords.length" class="mr-dl-empty">还没有记录</p>
        <div
          v-for="row in dlRows"
          :key="'f' + row.r.id"
          class="mr-dl-fitem"
          role="button"
          tabindex="0"
          @click="dlOpenPost(row.r)"
          @keydown.enter.prevent="dlOpenPost(row.r)"
        >
          <img v-if="row.r.cover" class="mr-dl-thumb" :src="row.r.cover" alt="" loading="lazy" />
          <span v-else class="mr-dl-thumb mr-dl-thumb-ph">无图</span>
          <div class="mr-dl-fmain">
            <b :title="row.r.title">{{ row.r.title || ('#' + row.r.postId) }}</b>
            <span class="mr-dl-fmeta">
              <span>{{ dlModeText(row.r) }}</span>
              <span>{{ row.ph.label }}{{ row.r.state === 'done' && row.r.finishedAt ? ' · ' + dlTime(row.r.finishedAt) : '' }}</span>
              <span>{{ dlTime(row.r.createdAt) }}</span>
            </span>
            <div class="mr-dl-bar" :class="row.ph.tone">
              <i :style="{ width: row.ph.bar + '%' }"></i>
            </div>
            <span v-if="row.r.error" class="mr-dl-ferr" :title="row.r.error">{{ row.r.error }}</span>
          </div>
          <button type="button" class="mr-dl-del" title="删除这条记录" @click.stop="dlDelete(row.r.id)">删除</button>
        </div>
      </div>
    </el-dialog>

    <!-- 回到顶部：长列表刷到几百条后，滚回顶部很痛苦 -->
    <Transition name="mr-fade">
      <button v-if="showTopBtn" type="button" class="mr-top" title="回到顶部" @click="scrollToTop">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M12 5l7 7-1.4 1.4L13 8.8V19h-2V8.8l-4.6 4.6L5 12z" fill="currentColor" />
        </svg>
      </button>
    </Transition>

    <!-- 卡片长成弹窗：只动这一块封面，弹窗框架同步淡入包围它 -->
    <div
      v-if="grow.on && grow.cover"
      class="mr-grow"
      :class="{ moving: grow.moving, landed: grow.landed }"
      :style="growStyle"
    >
      <img class="mr-grow-cut" :src="grow.cover" alt="" />
      <img class="mr-grow-fit" :src="grow.cover" alt="" />
    </div>

    <!-- 详情弹层：与深链页共用 MrdsDetail（混合布局） -->
    <Transition name="mr-zoom">
      <div
        v-if="detail.open"
        class="mr-mask"
        :class="{ 'mr-mask-grow': grow.on }"
        @click.self="closeSheet()"
        @wheel.self.prevent
        @touchmove.self.prevent
      >
        <div class="mr-sheet" :class="{ 'mr-sheet-grow': grow.on, 'mr-sheet-landed': grow.landed }">
        <button type="button" class="mr-sheet-close" title="关闭" @click="closeSheet()">✕</button>
        <div class="mr-sheet-head">
          <span class="mr-sheet-head-left">
            <template v-if="detail.stack.length > 1">
              <button
                type="button"
                class="mr-sheet-back"
                :title="parentTitle ? '返回合集《' + parentTitle + '》' : '返回合集'"
                @click="backToCollection()"
              >← 返回合集</button>
              <span v-if="parentTitle" class="mr-sheet-crumb" :title="parentTitle">{{ parentTitle }}</span>
              <span v-if="topPosText" class="mr-sheet-pos">{{ topPosText }}</span>
            </template>
            <span v-else class="mr-sheet-title">条目详情</span>
          </span>
          <span class="mr-sheet-tools">
            <button type="button" class="mr-btn mr-btn-sm" @click="openFullPage">展开整页</button>
            <button type="button" class="mr-btn mr-btn-sm" @click="closeSheet()">关闭</button>
          </span>
        </div>
        <div class="mr-sheet-body">
          <div
            v-for="(it, i) in detail.stack"
            :key="it.key"
            class="mr-sheet-page"
            :class="{ 'is-active': i === detail.stack.length - 1 }"
            :aria-hidden="i === detail.stack.length - 1 ? 'false' : 'true'"
          >
            <MrdsDetail :post-id="it.row && it.row.id" @loaded="(d) => onDetailLoaded(d, it)" @open-post="onOpenLinkedPost" />
          </div>
        </div>
        </div>
      </div>
    </Transition>
  </ToolLayout>
</template>

<style lang="scss" scoped>
.mrds { display: flex; flex-direction: column; gap: 12px; }
/* 从整页返回、正在恢复位置时：内容淡出/淡入，而不是硬切 */
.mrds { transition: opacity .18s ease; }

.mr-restoring { opacity: 0; pointer-events: none; }

/* 骨架屏：恢复期间顶住页面高度，视觉上不是白屏 */
.mr-skel-wrap { position: fixed; inset: 60px 0 0 var(--qt-rail-w); z-index: 5; padding: 16px 24px; pointer-events: none; }
.mr-skel-line { height: 14px; width: 180px; border-radius: 6px; margin-bottom: 14px; background: var(--el-fill-color); animation: mr-skel-pulse 1.2s ease-in-out infinite; }
.mr-skel-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; }
.mr-skel-card { border-radius: 12px; overflow: hidden; background: var(--el-fill-color-lighter); padding-bottom: 10px; }
.mr-skel-cover { aspect-ratio: 16 / 10; background: var(--el-fill-color); animation: mr-skel-pulse 1.2s ease-in-out infinite; }
.mr-skel-text { height: 12px; margin: 10px 12px 0; border-radius: 6px; background: var(--el-fill-color); animation: mr-skel-pulse 1.2s ease-in-out infinite; }
.mr-skel-text.short { width: 55%; }
@keyframes mr-skel-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .55; } }
.mr-bar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.mr-chip { font-size: 12.5px; padding: 4px 12px; border-radius: 999px; border: 1px solid var(--el-border-color); background: transparent; color: var(--el-text-color-regular); cursor: pointer; }
.mr-chip.on { border-color: var(--el-color-primary); color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
.mr-chip-sm { font-size: 11.5px; padding: 2px 10px; }
/* ---------- 卡片长成弹窗 ---------- */
/* 这块副本就是"卡片封面本人"：从卡片矩形长到播放器矩形。
   只过渡几何，不缩放（见 growStyle 的注释）。 */
.mr-grow {
  position: fixed;
  z-index: 2400;
  overflow: hidden;
  border-radius: 10px;
  background: #000;
  pointer-events: none;
  transition: opacity .16s ease;
}
.mr-grow.moving {
  transition: left .3s cubic-bezier(.22, .68, .32, 1), top .3s cubic-bezier(.22, .68, .32, 1),
    width .3s cubic-bezier(.22, .68, .32, 1), height .3s cubic-bezier(.22, .68, .32, 1),
    opacity .16s ease;
}
/* 起飞时按卡片的裁切方式（cover），落位前换成播放器封面层的显示方式（contain）。
   落位那一帧必须和 Player 的封面层长得一模一样，否则交接时会"换一张图"。 */
.mr-grow img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  transition: opacity .3s cubic-bezier(.22, .68, .32, 1);
}
.mr-grow .mr-grow-cut { object-fit: cover; }
.mr-grow .mr-grow-fit { object-fit: contain; opacity: 0; }
.mr-grow.moving .mr-grow-cut { opacity: 0; }
.mr-grow.moving .mr-grow-fit { opacity: 1; }
.mr-grow.landed { opacity: 0; }

/* 弹窗：框架先淡入，但播放器与文字先隐身，等封面落位再淡入 */
.mr-zoom-enter-active { transition: opacity .26s ease; }
.mr-zoom-enter-from { opacity: 0; }
.mr-zoom-leave-active { transition: opacity .16s ease; }
.mr-zoom-leave-to { opacity: 0; }

.mr-sheet-grow .mr-sheet-body { opacity: 0; }
.mr-sheet-grow.mr-sheet-landed .mr-sheet-body { opacity: 1; transition: opacity .18s ease; }
.mr-sheet-grow .md-hero-target { opacity: 0; }
.mr-sheet-grow.mr-sheet-landed .md-hero-target { opacity: 1; transition: opacity .18s ease; }

@media (prefers-reduced-motion: reduce) {
  .mr-grow { display: none; }
  .mr-sheet-grow .mr-sheet-body, .mr-sheet-grow .md-hero-target { opacity: 1; }
}
.mr-sheet { will-change: transform, opacity;   overscroll-behavior: contain;
}

.mr-top { position: fixed; right: 26px; bottom: 32px; z-index: 60; width: 44px; height: 44px; display: grid; place-items: center; border: 1px solid var(--el-border-color); border-radius: 50%; background: var(--el-bg-color-overlay, #1b2027); color: var(--el-text-color-primary); cursor: pointer; box-shadow: 0 6px 20px rgba(0, 0, 0, .28); transition: transform .15s ease, border-color .15s ease; }
.mr-top:hover { transform: translateY(-2px); border-color: var(--el-color-primary); color: var(--el-color-primary); }
.mr-fade-enter-active, .mr-fade-leave-active { transition: opacity .18s ease; }
.mr-fade-enter-from, .mr-fade-leave-to { opacity: 0; }
.mr-newer { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; padding: 8px 12px; border-radius: 8px; background: var(--el-color-primary-light-9); border: 1px solid var(--el-color-primary-light-7); }
.mr-newer-text { flex: 1 1 auto; min-width: 0; font-size: 12.5px; color: var(--el-text-color-regular); }
.mr-tags-mobile { display: none; }
.mr-sheet-close { display: none; }
.mr-resume { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; padding: 8px 12px; border: 1px dashed var(--el-border-color); border-radius: 8px; background: var(--el-fill-color-lighter); }
.mr-resume-text { flex: 1 1 auto; min-width: 0; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--el-text-color-regular); }
.mr-resume-x { padding: 0 8px; }
.mr-card.mr-hit { outline: 2px solid var(--el-color-primary); outline-offset: 2px; transition: outline-color .3s ease; }
/* 分类独占一行、横向滚动：以前用 display:contents 让它们混排进筛选区，
   十几项分类必然折成两行（用户看着像"两个区域"）。 */
.mr-cats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  width: 100%;
  max-width: 100%;
  align-items: center;
}
/* nowrap 的 flex 行里 chip 默认可以被压缩，压到 39px 宽就会折成竖排（高度飙到 62px）。
   禁止收缩 + 不换行，横向排不下就靠父级滚动。 */
.mr-cats > * { flex: 0 0 auto; white-space: nowrap; }
.mr-more-filters { display: contents; }
.mr-adv-toggle { flex: 0 0 auto; margin-left: auto; padding: 4px 10px; font-size: 12.5px; border-radius: 8px; border: 1px dashed var(--el-border-color); background: transparent; color: var(--el-text-color-regular); cursor: pointer; }
.mr-adv-toggle:hover { border-color: var(--el-color-primary); color: var(--el-color-primary); }
.mr-adv-inline { display: contents; }
.mr-adv-label { font-size: 12px; color: var(--el-text-color-secondary); margin-left: 6px; white-space: nowrap; }
/* 内容类型 / 视频数量 / 日期 / 收藏 全并成一行，放不下才换行 */
.mr-dates-all { flex: 1 1 auto; flex-wrap: wrap; gap: 6px; }
/* 日期选择器默认会抢剩余宽度，导致整行被它撑成两行；给个固定宽度让其它 chip 排得下 */
.mr-dates-all :deep(.mr-datepicker.el-date-editor) { width: 240px; max-width: 240px; flex: 0 0 240px; }
.mr-dates-all .mr-chip { padding-left: 9px; padding-right: 9px; }
.mr-dates-all .mr-date-progress { white-space: nowrap; }
.mr-filter-toggle { display: none; }
.mr-chip-more { border-style: dashed; }
.mr-chip-clear { color: #ffd479; border-color: rgba(255,212,121,.5); }
.mr-drawer { display: flex; flex-direction: column; gap: 10px; }
.mr-drawer-search { width: 100%; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--el-border-color); background: transparent; color: inherit; outline: none; }
.mr-drawer-hint { margin: 0; font-size: 12px; color: var(--el-text-color-secondary); }
.mr-drawer-sub { margin: 6px 0 0; font-size: 12.5px; color: var(--el-text-color-secondary); }
.mr-drawer-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.mr-drawer-tag { display: inline-flex; align-items: center; gap: 4px; padding: 2px 4px 2px 10px; border-radius: 999px; border: 1px solid var(--el-border-color); font-size: 12px; }
.mr-drawer-tag.on { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
.mr-drawer-tag.blocked { opacity: .6; }
.mr-drawer-pick { border: 0; background: transparent; color: inherit; font-size: 12px; cursor: pointer; }
.mr-drawer-pick em { font-style: normal; opacity: .55; font-size: 11px; }
.mr-drawer-block { border: 0; border-radius: 999px; padding: 1px 6px; font-size: 10.5px; background: var(--el-fill-color-light); color: var(--el-text-color-secondary); cursor: pointer; }
.mr-tags { display: flex; gap: 6px; flex-wrap: wrap; }
.mr-pinned { margin: 0 0 14px; padding: 12px 14px; border: 1px solid var(--el-border-color-lighter); border-radius: 16px; background: var(--el-fill-color-blank); }
/* 置顶块做紧凑：固定 240px 宽的小卡，不再拉满整行，避免一条置顶占掉半屏 */
.mr-pinned-grid {
  display: flex;
  gap: 12px;
  /* 三张卡在窄屏放不下；不给滚动容器就会把整个文档撑宽（手机上表现为整页被缩小） */
  overflow-x: auto;
  padding-bottom: 4px;
  scrollbar-width: thin;
}
.mr-pcard { flex: 0 0 240px; max-width: 240px; cursor: pointer; }
.mr-pcover { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden; background: #1b2027; display: flex; align-items: center; justify-content: center; color: #cfd6e2; font-size: 12px; }
.mr-pcover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.mr-pin { position: absolute; left: 8px; top: 8px; padding: 1px 8px; border-radius: 999px; font-size: 10.5px; background: rgba(10,14,20,.66); color: #ffd479; border: 1px solid rgba(255,212,121,.45); }
.mr-ptitle { margin: 6px 0 2px; font-size: 12.5px; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mr-pmeta { margin: 0; font-size: 11.5px; color: var(--el-text-color-secondary); }
.mr-featured { margin: 0 0 14px; padding: 12px 14px; border: 1px solid var(--el-border-color-lighter); border-radius: 16px; background: var(--el-fill-color-blank); }
.mr-featured-head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px; }
.mr-featured-head h2 { margin: 0; font-size: 15px; }
.mr-featured-sub { font-size: 12px; color: var(--el-text-color-secondary); }
.mr-featured-toggle { margin-left: auto; padding: 2px 10px; font-size: 12px; border-radius: 999px; border: 1px solid var(--el-border-color); background: transparent; color: var(--el-text-color-regular); cursor: pointer; }
.mr-featured-strip { display: flex; gap: 10px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: thin; }
/* 展开后要"纵向铺开"而不是继续横向一条：允许换行并取消横向滚动 */
.mr-featured:not(.collapsed) .mr-featured-strip {
  flex-wrap: wrap;
  overflow-x: visible;
  max-height: none;
}
.mr-fcard { flex: 0 0 150px; cursor: pointer; }
.mr-fcover { position: relative; width: 100%; aspect-ratio: 3 / 4; border-radius: 10px; overflow: hidden; background: #1b2027; display: flex; align-items: center; justify-content: center; color: #cfd6e2; font-size: 12px; }
.mr-fcover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.mr-ftitle { margin: 6px 0 0; font-size: 12.5px; line-height: 1.45; height: 2.9em; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.mr-dates { display: inline-flex; gap: 6px; align-items: center; padding-left: 6px; border-left: 1px solid var(--el-border-color-lighter); }
.mr-chip-date { font-size: 12px; }
.mr-datepicker { width: 240px; }
.mr-date-label { font-size: 11.5px; color: var(--el-text-color-secondary); white-space: nowrap; }
.mr-date-progress { font-size: 11px; color: var(--el-text-color-placeholder); white-space: nowrap; padding-left: 4px; }
.mr-search { margin-left: auto; width: 240px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--el-border-color); background: transparent; color: inherit; outline: none; }
.mr-views { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--el-border-color); border-radius: 999px; }
.mr-view { padding: 3px 10px; border: 0; border-radius: 999px; background: transparent; color: var(--el-text-color-regular); font-size: 12.5px; cursor: pointer; }
.mr-view.on { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.mr-curation { padding: 4px 11px; border-radius: 999px; border: 1px solid var(--el-color-primary); color: var(--el-color-primary); font-size: 12.5px; line-height: 1.5; text-decoration: none; white-space: nowrap; }
.mr-curation:hover { background: var(--el-color-primary-light-9); }

.mr-state { padding: 24px 0; color: var(--el-text-color-secondary); }
.mr-err { color: var(--el-color-danger); }

.mr-grid { display: grid; gap: 14px; }
/* 大卡：一行 2~3 张。宽度下限给到 520px，1920 屏是 3 列、1280 屏是 2 列 */
.mr-grid-big { grid-template-columns: repeat(auto-fill, minmax(520px, 1fr)); gap: 22px; }

/* 照源站版式：文字压在封面下沿，底部一层黑渐变保证白字可读 */
.mr-grid-big .mr-card {
  position: relative;
  overflow: hidden;
  border-radius: 12px;
}

.mr-grid-big .mr-cover { aspect-ratio: 16 / 9; }

.mr-grid-big .mr-cover img { transition: transform .35s ease; }

.mr-grid-big .mr-card:hover .mr-cover img { transform: scale(1.03); }

.mr-grid-big .mr-body {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 56px 20px 16px;
  background: linear-gradient(to top, rgba(0, 0, 0, .84) 0%, rgba(0, 0, 0, .52) 42%, rgba(0, 0, 0, 0) 100%);
  pointer-events: none;
}

.mr-grid-big .mr-title {
  font-size: 20px;
  font-weight: 600;
  line-height: 1.4;
  color: #fff;
  text-shadow: 0 1px 8px rgba(0, 0, 0, .75);
  -webkit-line-clamp: 2;
}

.mr-grid-big .mr-tagline { display: none; }

.mr-grid-big .mr-meta {
  margin-top: 6px;
  font-size: 13px;
  color: rgba(255, 255, 255, .84);
  text-shadow: 0 1px 6px rgba(0, 0, 0, .75);
}

/* 源站用「·」分隔，这里同样处理 */
.mr-grid-big .mr-meta span + span::before {
  content: '·';
  margin: 0 6px 0 2px;
  opacity: .7;
}

.mr-grid-big .mr-fav { width: 34px; height: 34px; font-size: 17px; }

.mr-grid-big .mr-seen { font-size: 12px; padding: 3px 9px; }

.mr-grid-grid { grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
.mr-grid-poster { grid-template-columns: repeat(auto-fill, minmax(178px, 1fr)); }
.mr-card { border: 1px solid var(--el-border-color); border-radius: 12px; overflow: hidden; cursor: pointer; transition: transform .16s, border-color .16s; background: var(--el-bg-color-overlay); }
.mr-card:hover { transform: translateY(-2px); border-color: var(--el-color-primary); }
.mr-card-grid .mr-cover { aspect-ratio: 16 / 10; }
.mr-card-poster .mr-cover { aspect-ratio: 2 / 3; }
.mr-cover { position: relative; display: flex; align-items: center; justify-content: center; background: linear-gradient(135deg, #232a36, #14181f); color: #cfd6e2; font-size: 12.5px; overflow: hidden; }
.mr-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.mr-cover-ph { opacity: .75; }
/* 收藏按钮常驻可见（只在悬停时更亮）：触摸屏没有 hover，藏起来就等于不能点 */
.mr-fav { position: absolute; right: 8px; top: 8px; width: 28px; height: 28px; border-radius: 50%; border: 1px solid rgba(255,255,255,.42); background: rgba(10,14,20,.6); color: #fff; font-size: 14px; line-height: 1; cursor: pointer; opacity: .8; transition: opacity .15s ease, transform .15s ease; z-index: 2; }
.mr-card:hover .mr-fav, .mr-row:hover .mr-fav { opacity: 1; transform: scale(1.06); }
.mr-card:hover .mr-fav, .mr-row:hover .mr-fav, .mr-fav.on { opacity: 1; }
.mr-fav.on { color: #ffd479; border-color: rgba(255,212,121,.6); }
.mr-seen { position: absolute; left: 8px; bottom: 8px; padding: 1px 7px; border-radius: 999px; font-size: 10.5px; background: rgba(10,14,20,.55); color: #b8c2d0; border: 1px solid rgba(184,194,208,.35); }
.mr-todo { position: absolute; left: 8px; top: 8px; padding: 1px 7px; border-radius: 999px; font-size: 10.5px; background: rgba(10,14,20,.62); color: #ffd479; border: 1px solid rgba(255,212,121,.45); }
.mr-play { position: absolute; right: 10px; bottom: 10px; width: 28px; height: 28px; border-radius: 50%; background: rgba(8,10,14,.6); border: 1px solid rgba(255,255,255,.25); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 11px; }
.mr-body { padding: 10px 12px 12px; }
.mr-title { margin: 0; font-size: 13.5px; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mr-tagline { display: flex; gap: 5px; flex-wrap: wrap; margin-top: 6px; }
.mr-tag { font-size: 10.5px; padding: 1px 7px; border-radius: 999px; background: var(--el-fill-color-light); color: var(--el-text-color-regular); }
.mr-meta { display: flex; justify-content: space-between; margin-top: 8px; font-size: 11.5px; color: var(--el-text-color-secondary); }

.mr-list { display: flex; flex-direction: column; gap: 8px; }
.mr-row { display: flex; gap: 12px; align-items: center; padding: 8px; border: 1px solid var(--el-border-color); border-radius: 16px; cursor: pointer; }
.mr-row:hover { border-color: var(--el-color-primary); }
.mr-row-cover { width: 120px; aspect-ratio: 16 / 10; flex: 0 0 120px; border-radius: 10px; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #1b2027; color: #cfd6e2; font-size: 11px; }
.mr-row-cover img { width: 100%; height: 100%; object-fit: cover; }
.mr-row-main { flex: 1 1 auto; min-width: 0; }
.mr-row-side { flex: 0 0 auto; font-size: 11.5px; color: var(--el-text-color-secondary); }

.mr-compact { display: flex; flex-direction: column; }
.mr-crow { display: flex; gap: 10px; align-items: center; padding: 7px 4px; border-bottom: 1px dashed var(--el-border-color-lighter); cursor: pointer; }
.mr-crow:hover { color: var(--el-color-primary); }

.mr-more { display: flex; justify-content: center; padding: 12px 0 4px; }
.mr-btn { padding: 7px 16px; border-radius: 8px; border: 1px solid var(--el-border-color); background: transparent; color: inherit; font-size: 13px; cursor: pointer; text-decoration: none; }
.mr-btn:disabled { opacity: .6; cursor: default; }
.mr-btn-link { display: inline-flex; align-items: center; }
.mr-done { font-size: 12px; color: var(--el-text-color-secondary); }

.mr-mask { position: fixed; inset: 0; background: rgba(6,8,12,.72); display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 2000; }
.mr-sheet { width: min(1680px, 100%); max-height: calc(100vh - 48px); display: flex; flex-direction: column; border-radius: 20px; background: var(--el-bg-color-overlay); border: 1px solid var(--el-border-color); overflow: hidden; }
.mr-sheet-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--el-border-color-lighter); }
.mr-sheet-head-left { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }
.mr-sheet-title { font-size: 13.5px; font-weight: 600; white-space: nowrap; }
.mr-sheet-back { display: inline-flex; align-items: center; flex: 0 0 auto; padding: 4px 10px; border-radius: 8px; border: 1px solid var(--el-border-color); background: transparent; color: var(--el-text-color-regular); font-size: 12.5px; cursor: pointer; white-space: nowrap; }
.mr-sheet-back:hover { border-color: var(--el-color-primary); color: var(--el-color-primary); }
.mr-sheet-crumb { font-size: 12.5px; color: var(--el-text-color-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: min(46vw, 560px); }
.mr-sheet-pos { flex: 0 0 auto; padding: 1px 8px; border-radius: 999px; background: var(--el-fill-color-lighter); color: var(--el-text-color-secondary); font-size: 12px; white-space: nowrap; }
.mr-sheet-tools { display: inline-flex; gap: 8px; flex: 0 0 auto; }
/* min-height:0 是关键：flex 子项默认不肯缩到内容高度以下，
   缺了它 body 会被内容撑高、被 .mr-sheet 的 overflow:hidden 裁掉，滚轮也就没东西可滚（实测"鼠标滚不动"） */
/* 详情弹窗里内容是左右两栏各自滚动，外层不再滚（否则会看到两个滚动条打架）。
   其它用这个容器的弹窗（如下载记录展开）内容都很矮，交给内部滚动即可。 */
.mr-sheet-body { position: relative; padding: 16px 18px 18px; flex: 1 1 auto; min-height: 0; overflow: hidden; overscroll-behavior: contain; display: flex; flex-direction: column; }
/* 后退栈：每层一个 .mr-sheet-page。隐藏层用 visibility + 绝对定位（不是 display:none），
   保留组件实例与展开状态；隐藏后脱离文档流会使两栏高度塌陷、scrollTop 被浏览器归零，退回时由 restorePageScroll 手动恢复。 */
.mr-sheet-page { flex: 1 1 auto; min-height: 0; min-width: 0; display: flex; flex-direction: column; }
.mr-sheet-page:not(.is-active) { position: absolute; inset: 0; visibility: hidden; pointer-events: none; }
/* 详情弹窗：左右两栏各自滚动。规则必须写在这里（父组件持有 .mr-sheet-body 的 data-v），
   写在详情组件里用 :deep(.mr-sheet-body) 是选不中的。 */
/* 详情根元素也要能撑满弹窗可视高度，否则两栏会按内容长到 2400px，
   滚动条就出现在整页而不是各栏上 */
.mr-sheet-body :deep(.md) { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.mr-sheet-body :deep(.md-layout) { height: 100%; min-height: 0; align-items: stretch; flex: 1 1 auto; }
.mr-sheet-body :deep(.md-side),
.mr-sheet-body :deep(.md-main) {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 6px;
}
.mr-sheet-body :deep(.md-side) { position: static; top: auto; }
/* 窄屏是单列布局：两栏各自滚动会把播放器裁成一条缝（实测移动端 side 高 125px、视频 201px），
   所以这里恢复成"整个弹窗一起滚"，和之前的行为一致。 */
@media (max-width: 768px) {
  .mr-sheet-body :deep(.md) { display: block; }
  .mr-sheet-body :deep(.md-layout) { height: auto; }
  .mr-sheet-body :deep(.md-side),
  .mr-sheet-body :deep(.md-main) { overflow: visible; min-height: 0; }
}
.mr-btn-sm { padding: 4px 12px; font-size: 12.5px; }
.mr-player { aspect-ratio: 16 / 9; background: radial-gradient(120% 120% at 30% 20%, #1d2430, #0b0e13); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; color: #9aa4b2; font-size: 13px; }
.mr-play-big { width: 62px; height: 62px; border-radius: 50%; border: 1px solid rgba(255,255,255,.28); display: flex; align-items: center; justify-content: center; color: #e8ecf2; font-size: 20px; }
.mr-detail { padding: 16px 18px 18px; }
.mr-detail h2 { margin: 0 0 8px; font-size: 17px; line-height: 1.5; }
.mr-meta-line { margin: 8px 0 0; font-size: 12px; color: var(--el-text-color-secondary); }
.mr-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
/* ---------- 移动端布局（必须放在最后：同权重下后者生效） ---------- */
@media (max-width: 768px) {
  /* 弹窗改成全屏页：手机上留白边框只会挤压内容 */
  .mr-mask { padding: 0; align-items: stretch; }

  .mr-sheet {
    width: 100%;
    max-width: 100%;
    height: 100dvh;
    max-height: 100dvh;
    margin: 0;
    border-radius: 0;
    display: flex;
    flex-direction: column;
  }

  .mr-sheet-head { position: sticky; top: 0; z-index: 3; }
  .mr-sheet-body { flex: 1 1 auto; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 10px 10px 26px; }

  /* 手机上一律单列：两列会把标题挤成两个字一行 */
  .mr-grid-big,
  .mr-grid-grid,
  .mr-grid-poster { grid-template-columns: 1fr; gap: 12px; }

  .mr-grid-big .mr-title { font-size: 16px; }
  .mr-grid-big .mr-body { padding: 44px 14px 12px; }

  .mr-featured { padding: 10px 12px; }
  .mr-fcard { flex: 0 0 140px; }
  .mr-featured-strip { gap: 10px; }

  .mr-pinned { padding: 10px 12px; }
  .mr-pcard { flex: 0 0 160px; }
  .mr-pinned-grid { gap: 10px; }

  /* 筛选区更紧凑，搜索框独占一行 */
  .mr-bar { gap: 6px; }
  .mr-chip { font-size: 11.5px; padding: 3px 9px; }
  .mr-chip-sm { font-size: 11px; padding: 2px 8px; }
  .mr-search { width: 100%; }
  /* 筛选条：横向可滑，避免日期选择器这种宽控件把页面顶宽 */
  /* 手机上筛选区竖排：分类一行横滑 → 筛选按钮 → 搜索框 → （展开后）日期/收藏/视图 */
  .mr-bar { flex-direction: column; align-items: stretch; gap: 8px; overflow: visible; }
  .mr-cats {
    display: flex;
    gap: 6px;
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 4px;
    scrollbar-width: thin;
    -webkit-overflow-scrolling: touch;
  }
  .mr-filter-toggle {
    display: inline-flex;
    align-self: flex-start;
    padding: 4px 12px;
    font-size: 12px;
    border-radius: 999px;
    border: 1px solid var(--el-border-color);
    background: transparent;
    color: var(--el-text-color-regular);
  }
  .mr-more-filters { display: none; }
  .mr-more-filters.on { display: flex; flex-direction: column; gap: 8px; }
  .mr-more-filters .mr-dates { flex-wrap: wrap; gap: 6px; }
  /* 两个单值选择器各占一半，中间箭头固定宽度；弹层本身只有一个月面板，不会超宽 */
  /* 两个日期选择器独占一行，中间箭头固定宽度，绝不换行 */
  .mr-date-row { display: flex; gap: 6px; width: 100%; flex: 0 0 100%; align-items: center; }
  .mr-date-row .mr-datepicker-half { flex: 1 1 0 !important; min-width: 0; width: auto !important; }
  /* 提高优先级：上面的 .mr-dates > * 会把 flex 设成 0 0 auto，这里必须盖回来 */
  .mr-dates .mr-datepicker-half { flex: 0 1 calc(50% - 16px); min-width: 0; width: calc(50% - 16px) !important; }
  .mr-datepicker-half :deep(.el-input__wrapper) { padding-left: 6px; padding-right: 6px; }
  .mr-datepicker-half :deep(.el-input__inner) { font-size: 12px; }
  .mr-date-sep { flex: 0 0 auto; font-size: 12px; color: var(--el-text-color-secondary); }
  .mr-more-filters .mr-views { align-self: flex-start; }
  .mr-more-filters .mr-tags-mobile { display: flex; gap: 6px; align-items: center; }

  /* 列表视图：手机上左侧封面固定 96px，文字区可收缩；之前 flex 挤压导致标题竖排 */
  /* 列表视图：封面占左列两行，右列上标题下日期（日期不再被挤到整行、也不换行） */
  .mr-row {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 2px 10px;
    align-items: start;
    padding: 8px;
  }
  .mr-row-cover { grid-column: 1; grid-row: 1 / span 2; width: 96px; flex: 0 0 96px; aspect-ratio: 4 / 3; }
  .mr-row-main { grid-column: 2; grid-row: 1; min-width: 0; }
  .mr-row-side { grid-column: 2; grid-row: 2; font-size: 11.5px; white-space: nowrap; }
  .mr-row .mr-title { font-size: 13.5px; line-height: 1.45; }
  .mr-row .mr-tagline { flex-wrap: wrap; gap: 4px; margin-top: 4px; }

  /* 区块标题不能被说明文案挤成竖排 */
  .mr-featured-head h2,
  .mr-pinned .mr-featured-head h2 { flex: 0 0 auto; white-space: nowrap; }
  .mr-featured-sub {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mr-featured-toggle { flex: 0 0 auto; }
  /* 只有横滑容器里的 chip 需要禁止压缩；整条 .mr-bar 的子项不能禁，否则会把页面撑宽 */
  .mr-cats > * { flex: 0 0 auto; white-space: nowrap; }
  /* 日期 chip 与两个日期选择器要区别对待：chip 不压缩，选择器各占一半 */
  .mr-dates > .mr-chip { flex: 0 0 auto; white-space: nowrap; }
  .mr-dates > .mr-datepicker-half {
    flex: 0 1 calc(50% - 16px);
    width: calc(50% - 16px) !important;
    min-width: 0;
  }
  .mr-cats { width: 100%; max-width: 100%; min-width: 0; }
  .mr-tags { display: none; }
  .mr-tags-mobile { display: flex; gap: 6px; align-items: center; }
  /* 手机弹窗已经是整页，内层头部那一条纯属重复，隐藏掉，用悬浮叉关闭 */
  .mr-sheet-head { display: none; }
  .mr-sheet-close {
    display: grid;
    place-items: center;
    position: fixed;
    right: 12px;
    top: calc(10px + env(safe-area-inset-top, 0px));
    z-index: 20;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    border: 1px solid var(--el-border-color);
    background: rgba(20, 22, 26, .66);
    backdrop-filter: blur(6px);
    color: #fff;
    font-size: 14px;
    cursor: pointer;
  }
  .mr-fcard { flex: 0 0 140px; width: 140px; }
  .mr-dates { display: flex; align-items: center; gap: 6px; max-width: 100%; }
  :deep(.mr-dates .el-range-input) { font-size: 12px; }
  .mr-toolbar { flex-wrap: wrap; gap: 8px; }
  .mr-views { order: 3; }

  .mr-resume, .mr-newer { flex-wrap: wrap; }

  /* 悬浮按钮贴右下并避开 iPhone 安全区 */
  .mr-top { right: 14px; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); width: 40px; height: 40px; }
}
/* ---------- 下载记录浮窗 ---------- */
.mr-dl { position: fixed; right: 26px; bottom: 88px; z-index: 61; }
.mr-dl-toggle { padding: 7px 14px; border-radius: 999px; border: 1px solid var(--el-border-color); background: var(--el-bg-color-overlay, #1b2027); color: var(--el-text-color-primary); font-size: 12.5px; cursor: pointer; box-shadow: 0 6px 20px rgba(0,0,0,.28); }
.mr-dl-panel { position: absolute; right: 0; bottom: 46px; width: 360px; max-height: 60vh; overflow-y: auto; padding: 10px 12px; border-radius: 20px; border: 1px solid var(--el-border-color); background: var(--el-bg-color-overlay, #1b2027); box-shadow: 0 12px 32px rgba(0,0,0,.36); }
.mr-dl-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; font-size: 13px; }
.mr-dl-x { border: 0; background: transparent; color: var(--el-text-color-secondary); cursor: pointer; }
.mr-dl-expand { margin-left: auto; margin-right: 8px; padding: 1px 8px; font-size: 11.5px; border-radius: 999px; border: 1px solid var(--el-border-color); background: transparent; color: var(--el-text-color-regular); cursor: pointer; }
.mr-dl-fitem { display: flex; gap: 10px; align-items: center; padding: 8px; border-radius: 8px; background: var(--el-fill-color-lighter); cursor: pointer; }
.mr-dl-fitem + .mr-dl-fitem { margin-top: 6px; }
.mr-dl-fitem:hover, .mr-dl-fitem:focus-visible { background: var(--el-fill-color-dark); outline: none; }
.mr-dl-thumb { width: 72px; height: 48px; object-fit: cover; border-radius: 10px; flex: 0 0 72px; }
.mr-dl-thumb-ph { display: grid; place-items: center; font-size: 11px; color: var(--el-text-color-secondary); background: var(--el-fill-color-dark); }
.mr-dl-fmain { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.mr-dl-fmain b { display: block; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mr-dl-fmeta { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 11.5px; color: var(--el-text-color-secondary); }
.mr-dl-fmeta > span { white-space: nowrap; }
.mr-dl-ferr { display: block; font-size: 11.5px; color: var(--el-color-danger); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mr-dl-del { flex: 0 0 auto; border: 0; background: transparent; color: var(--el-color-danger); font-size: 12px; cursor: pointer; white-space: nowrap; }
.mr-dl-full { max-height: 62vh; overflow: auto; }
.mr-dl-empty { margin: 6px 0; font-size: 12px; color: var(--el-text-color-secondary); }
.mr-dl-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
/* 浮窗：窄面板不换行——标题单行省略，右侧状态/时间定宽不被挤压，下面一行进度条 */
.mr-dl-item { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 8px; align-items: center; font-size: 12px; padding: 6px 8px; border-radius: 8px; background: var(--el-fill-color-lighter); cursor: pointer; }
.mr-dl-item:hover, .mr-dl-item:focus-visible { background: var(--el-fill-color-dark); outline: none; }
.mr-dl-mini { width: 46px; height: 30px; object-fit: cover; border-radius: 4px; }
.mr-dl-mode { justify-self: start; padding: 1px 6px; border-radius: 999px; text-align: center; font-size: 11px; background: var(--el-fill-color-dark); white-space: nowrap; }
.mr-dl-mode.media, .mr-dl-mode.auto { background: var(--el-color-primary-light-8); color: var(--el-color-primary); }
.mr-dl-body { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.mr-dl-line { display: flex; align-items: center; gap: 6px; min-width: 0; }
.mr-dl-title { flex: 1 1 auto; min-width: 0; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mr-dl-state { flex: 0 0 auto; font-size: 11.5px; color: var(--el-text-color-secondary); white-space: nowrap; }
.mr-dl-state.error, .mr-dl-state.failed { color: var(--el-color-danger); }
.mr-dl-state.done { color: var(--el-color-success); }
.mr-dl-time { flex: 0 0 auto; font-size: 11px; color: var(--el-text-color-secondary); white-space: nowrap; }
/* 进度条：两层 div，内层宽度 = 阶段百分比（纯 CSS，不引组件库） */
.mr-dl-bar { height: 4px; border-radius: 2px; background: rgba(255,255,255,.12); overflow: hidden; }
.mr-dl-bar > i { display: block; height: 100%; border-radius: 2px; background: var(--el-color-primary); transition: width .3s ease; }
.mr-dl-bar.queue > i { background: var(--el-text-color-disabled); }
.mr-dl-bar.run > i { background: var(--el-color-primary); }
.mr-dl-bar.import > i { background: var(--el-color-warning); }
.mr-dl-bar.done > i { background: var(--el-color-success); }
.mr-dl-bar.error > i { background: var(--el-color-danger); }
@media (max-width: 768px) {
  .mr-dl { right: 12px; bottom: calc(66px + env(safe-area-inset-bottom, 0px)); }
  .mr-dl-panel { width: min(92vw, 360px); }

  /* 骨架屏只在「从详情返回、正在恢复列表」时出现。它原来按桌面侧栏留了 200px 左边距，
     手机上没有侧栏，于是整块内容被挤到屏幕外（返回瞬间看到一片错位的灰块）。 */
  .mr-skel-wrap { inset: 56px 0 0 0; padding: 12px; }
  .mr-skel-grid { grid-template-columns: 1fr; gap: 12px; }
  .mr-skel-line { width: 140px; margin-bottom: 10px; }
}
/* ===== 改版 v2（2026-12-29）：与 doc/design-preview/mrds-redesign.html 同款 —— 页头/控制台/编辑精选/列表头/卡片/空态 ===== */
.mrds-tl :deep(.tl-head) { margin-bottom: 0; }
.mrds-tl :deep(.tl-title-row) { gap: 10px 12px; }
.mrds-tl :deep(.tl-title) { font-size: 30px; line-height: 1.25; font-weight: 600; letter-spacing: .01em; white-space: nowrap; }
.mrds-tl :deep(.tl-head-actions) { align-items: center; }
.head-stat { font-size: 12.5px; color: var(--qt-text-tertiary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.head-tools { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; min-width: 0; }
.search-box { display: flex; align-items: center; gap: 8px; height: 38px; width: 320px; max-width: 100%; padding: 0 10px 0 12px; background: var(--qt-bg-card); border: 1px solid var(--qt-border-strong); border-radius: var(--qt-radius-md); transition: border-color .16s ease, box-shadow .16s ease; cursor: text; }
.search-box:focus-within { border-color: var(--qt-primary); box-shadow: 0 0 0 3px var(--qt-focus); }
.search-box :deep(.el-icon) { color: var(--qt-text-tertiary); }
.search-box input { flex: 1 1 auto; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--qt-text-primary); font: inherit; font-size: 13.5px; }
.search-box input::placeholder { color: var(--qt-text-tertiary); }
.search-box input::-webkit-search-cancel-button { -webkit-appearance: none; appearance: none; }
.search-box kbd { flex: none; font-family: var(--qt-font-sans); font-size: 11px; line-height: 1; color: var(--qt-text-tertiary); padding: 4px 7px; border: 1px solid var(--qt-border-strong); border-radius: 6px; background: var(--qt-bg-subtle); }
.mr-curation { display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 14px; border-radius: var(--qt-radius-md); border: 1px solid transparent; background: var(--qt-primary); color: var(--qt-on-primary); font-size: 13px; font-weight: 600; white-space: nowrap; text-decoration: none; line-height: 1; transition: background-color .16s ease; }
.mr-curation:hover { background: var(--qt-primary-hover); color: var(--qt-on-primary); }

/* 控制台 */
.deck { position: sticky; top: 12px; z-index: 15; margin-top: 16px; padding: 10px 12px; background: var(--qt-bg-card); border: 1px solid var(--qt-border); border-radius: var(--qt-radius-lg); box-shadow: var(--qt-shadow-card); }
.cat-rail { display: flex; gap: 6px; overflow-x: auto; padding: 2px 30px 8px 2px; scrollbar-width: none; -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 36px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 36px), transparent); }
.cat-rail::-webkit-scrollbar { display: none; }
.cat { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border-radius: var(--qt-radius-pill); border: 1px solid transparent; background: transparent; color: var(--qt-text-secondary); font-size: 12.5px; white-space: nowrap; transition: background-color .16s ease, color .16s ease; }
.cat:hover { background: var(--qt-bg-subtle); color: var(--qt-text-primary); }
.cat .cnt { font-size: 11px; color: var(--qt-text-tertiary); font-variant-numeric: tabular-nums; }
.cat.is-on { background: var(--qt-text-primary); color: var(--qt-bg-page); font-weight: 600; }
.cat.is-on .cnt { color: var(--qt-bg-page); opacity: .62; }
.deck-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 18px; padding-top: 10px; border-top: 1px solid var(--qt-border); }
.seg { display: flex; align-items: center; gap: 4px; min-width: 0; }
.seg-label { font-size: 12px; color: var(--qt-text-tertiary); white-space: nowrap; margin-right: 4px; }
.seg button { height: 28px; padding: 0 10px; border-radius: var(--qt-radius-sm); border: 1px solid transparent; background: transparent; color: var(--qt-text-secondary); font-size: 12.5px; white-space: nowrap; transition: background-color .16s ease, color .16s ease; }
.seg button:hover { color: var(--qt-text-primary); background: var(--qt-bg-subtle); }
.seg button.is-on { background: var(--qt-bg-subtle); color: var(--qt-text-primary); font-weight: 600; box-shadow: inset 0 0 0 1px var(--qt-border-strong); }
.seg button .cnt { font-size: 11px; opacity: .7; font-variant-numeric: tabular-nums; margin-left: 3px; font-weight: 400; }
.deck-right { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.more-btn { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px; border-radius: var(--qt-radius-md); border: 1px solid var(--qt-border); background: var(--qt-bg-subtle); color: var(--qt-text-secondary); font-size: 12.5px; white-space: nowrap; transition: border-color .16s ease, color .16s ease, background-color .16s ease; }
.more-btn:hover { color: var(--qt-text-primary); border-color: var(--qt-border-strong); }
.more-btn[aria-expanded="true"] { color: var(--qt-text-primary); border-color: var(--qt-border-strong); background: var(--qt-bg-subtle); }
.more-btn .chev { transition: transform .16s ease; }
.more-btn[aria-expanded="true"] .chev { transform: rotate(180deg); }
.badge { display: inline-grid; place-items: center; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: var(--qt-primary); color: var(--qt-on-primary); font-size: 10.5px; font-weight: 700; line-height: 1; }
.deck-extra { margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--qt-border); display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: center; }
.deck-hint { flex: 1 1 100%; margin: 0; font-size: 11.5px; color: var(--qt-text-tertiary); }
.seg .tag-chip { height: 26px; padding: 0 10px; border-radius: var(--qt-radius-pill); border: 1px solid var(--qt-border); background: transparent; color: var(--qt-text-secondary); font-size: 11.5px; white-space: nowrap; transition: border-color .16s ease, color .16s ease, background-color .16s ease; }
.seg .tag-chip:hover { color: var(--qt-text-primary); border-color: var(--qt-border-strong); }
.seg .tag-chip.is-on { border-color: transparent; background: var(--qt-primary-soft); color: var(--qt-primary); font-weight: 600; box-shadow: none; }
.seg .tag-chip.dashed { border-style: dashed; color: var(--qt-text-tertiary); }
.seg-tags { flex: 1 1 100%; flex-wrap: wrap; row-gap: 6px; }
.active-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--qt-border); }
.af-chip { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 4px 0 10px; border-radius: var(--qt-radius-pill); background: var(--qt-primary-soft); color: var(--qt-primary); font-size: 12px; white-space: nowrap; }
.af-chip b { font-weight: 600; }
.af-chip button { width: 18px; height: 18px; display: grid; place-items: center; border: 0; background: transparent; border-radius: 50%; color: var(--qt-primary); font-size: 13px; line-height: 1; }
.af-chip button:hover { background: var(--qt-focus); }
.af-clear { margin-left: 4px; padding: 2px 6px; border: 0; background: transparent; font-size: 12px; color: var(--qt-text-secondary); text-decoration: underline; text-underline-offset: 2px; }
.af-clear:hover { color: var(--qt-text-primary); }

/* 精选带 / 置顶带 */
.mr-featured { margin: 22px 0 0; padding: 0; border: 0; border-radius: 0; background: transparent; }
.mr-pinned { margin: 22px 0 0; padding: 0; border: 0; border-radius: 0; background: transparent; }
.band-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.band-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.band-title h2 { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.4; white-space: nowrap; }
.band-ico { color: var(--qt-primary); }
.list-head .band-title h2 { font-size: 20px; }
.link-btn { flex: none; border: 0; background: transparent; font-size: 12.5px; color: var(--qt-primary); padding: 4px 8px; border-radius: 8px; white-space: nowrap; }
.link-btn:hover { background: var(--qt-primary-soft); }
.feat-strip { display: flex; gap: 10px; overflow-x: auto; padding: 2px 2px 8px; scrollbar-width: thin; scrollbar-color: var(--qt-border-strong) transparent; -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 30px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 30px), transparent); }
.fcard { flex: 0 0 132px; cursor: pointer; }
.fcover { position: relative; width: 100%; aspect-ratio: 3 / 4; border-radius: var(--qt-radius-md); overflow: hidden; background: var(--qt-bg-subtle); }
.fcover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .3s ease; }
.fcard:hover .fcover img { transform: scale(1.04); }
.ftitle { margin: 7px 0 0; font-size: 12.5px; font-weight: 500; line-height: 1.5; color: var(--qt-text-primary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; transition: color .16s ease; }
.fcard:hover .ftitle { color: var(--qt-primary); }
.cover-ph { position: absolute; inset: 0; display: grid; place-items: center; font-size: 11.5px; color: var(--qt-text-tertiary); }
.pinned-grid { display: flex; gap: 12px; overflow-x: auto; padding: 2px 2px 8px; }
.pcard { flex: 0 0 200px; max-width: 200px; cursor: pointer; }
.pcover { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: var(--qt-radius-md); overflow: hidden; background: var(--qt-bg-subtle); }
.pcover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.pin { position: absolute; left: 8px; top: 8px; height: 20px; padding: 0 7px; display: inline-flex; align-items: center; border-radius: 6px; background: rgba(10, 13, 18, .62); color: #ffd479; font-size: 10.5px; line-height: 1; }
.ptitle { margin: 7px 0 0; font-size: 12.5px; font-weight: 600; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.pmeta { margin: 4px 0 0; font-size: 11.5px; color: var(--qt-text-tertiary); }

/* 列表区 + 视图切换 */
.list-sec { margin-top: 22px; }
.list-head { margin-bottom: 12px; }
.views { display: inline-flex; gap: 2px; padding: 3px; border-radius: var(--qt-radius-pill); background: var(--qt-bg-subtle); border: 1px solid var(--qt-border); }
.views button { height: 26px; padding: 0 12px; border: 0; background: transparent; border-radius: var(--qt-radius-pill); color: var(--qt-text-secondary); font-size: 12.5px; white-space: nowrap; transition: background-color .16s ease, color .16s ease; }
.views button:hover { color: var(--qt-text-primary); }
.views button.is-on { background: var(--qt-bg-elevated); color: var(--qt-text-primary); font-weight: 600; box-shadow: var(--qt-shadow-card); }

/* 卡片（网格 / 海报 / 大卡共用） */
.grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
.grid.view-poster { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
.grid.view-big { grid-template-columns: repeat(auto-fill, minmax(430px, 1fr)); gap: 18px; }
.card { position: relative; display: flex; flex-direction: column; background: var(--qt-bg-card); border: 1px solid var(--qt-border); border-radius: var(--qt-radius-lg); overflow: hidden; cursor: pointer; transition: transform .18s cubic-bezier(.2, .8, .2, 1), border-color .18s ease, background-color .18s ease, box-shadow .18s ease; }
.card:hover { transform: translateY(-2px); border-color: var(--qt-border-strong); background: var(--qt-bg-card-hover); box-shadow: var(--qt-shadow-card-hover); }
.cover { position: relative; width: 100%; aspect-ratio: 16 / 10; background: var(--qt-bg-subtle); overflow: hidden; }
.cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .35s ease; }
.cover::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, rgba(0, 0, 0, .42), rgba(0, 0, 0, 0) 44%); pointer-events: none; }
.card:hover .cover img { transform: scale(1.03); }
.view-poster .cover { aspect-ratio: 2 / 3; }
.view-big .cover { aspect-ratio: 16 / 9; }
.fav { position: absolute; top: 8px; right: 8px; z-index: 2; width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 50%; background: rgba(10, 13, 18, .55); color: #e6ebf2; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); transition: transform .16s ease, color .16s ease, background-color .16s ease; }
.fav:hover { transform: scale(1.06); background: rgba(10, 13, 18, .78); }
.fav.is-on { color: var(--qt-star); }
.fav.is-on :deep(.el-icon) { color: var(--qt-star); }
.seen-tag { position: absolute; top: 8px; left: 8px; z-index: 2; height: 20px; padding: 0 7px; display: inline-flex; align-items: center; border-radius: 6px; background: rgba(10, 13, 18, .6); color: #dfe6ef; font-size: 10.5px; line-height: 1; }
.todo { position: absolute; left: 8px; top: 8px; z-index: 2; height: 20px; padding: 0 7px; display: inline-flex; align-items: center; border-radius: 6px; background: rgba(10, 13, 18, .62); color: #ffd479; font-size: 10.5px; line-height: 1; }
.play-dot { position: absolute; right: 8px; bottom: 8px; z-index: 2; width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 50%; background: rgba(10, 13, 18, .58); color: #fff; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); transition: background-color .16s ease, color .16s ease; }
.card:hover .play-dot { background: var(--qt-primary); color: var(--qt-on-primary); }
.play-dot svg { width: 12px; height: 12px; margin-left: 1px; fill: currentColor; stroke: none; }
.body { display: flex; flex-direction: column; flex: 1 1 auto; padding: 11px 13px 12px; }
.title { font-size: 13.5px; font-weight: 600; line-height: 1.55; color: var(--qt-text-primary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 3.1em; transition: color .16s ease; }
.card:hover .title { color: var(--qt-primary); }
.tags { display: flex; flex-wrap: nowrap; gap: 6px; margin-top: 6px; overflow: hidden; white-space: nowrap; font-size: 11.5px; color: var(--qt-text-tertiary); -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 14px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 14px), transparent); }
.tags span { flex: none; }
.meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; font-size: 11.5px; color: var(--qt-text-tertiary); font-variant-numeric: tabular-nums; }
.meta span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.view-poster .body { padding: 9px 11px 11px; }
.view-poster .title { font-size: 12.5px; }
.view-big .body { padding: 13px 16px 15px; }
.view-big .title { font-size: 17px; line-height: 1.5; min-height: 0; }
.view-big .tags { font-size: 12px; margin-top: 8px; }
.view-big .meta { font-size: 12px; margin-top: 10px; }

/* 列表视图 */
.rows { display: flex; flex-direction: column; gap: 8px; }
.row { display: flex; align-items: center; gap: 14px; padding: 9px 12px 9px 9px; background: var(--qt-bg-card); border: 1px solid var(--qt-border); border-radius: var(--qt-radius-md); cursor: pointer; transition: border-color .16s ease, background-color .16s ease, transform .16s ease; }
.row:hover { border-color: var(--qt-border-strong); background: var(--qt-bg-card-hover); transform: translateX(2px); }
.row-cover { position: relative; flex: 0 0 112px; width: 112px; aspect-ratio: 16 / 10; border-radius: 10px; overflow: hidden; background: var(--qt-bg-subtle); display: grid; place-items: center; color: var(--qt-text-tertiary); font-size: 11px; }
.row-cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.row-main { flex: 1 1 auto; min-width: 0; }
.row-title { font-size: 14px; font-weight: 600; line-height: 1.5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color .16s ease; }
.row:hover .row-title { color: var(--qt-primary); }
.row-tags { display: flex; gap: 8px; margin-top: 4px; font-size: 11.5px; color: var(--qt-text-tertiary); white-space: nowrap; overflow: hidden; }
.row-side { flex: 0 0 auto; display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--qt-text-tertiary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.row .fav { position: static; width: 28px; height: 28px; flex: none; background: transparent; backdrop-filter: none; -webkit-backdrop-filter: none; color: var(--qt-text-tertiary); }
.row .fav:hover { background: var(--qt-bg-subtle); color: var(--qt-text-primary); transform: none; }
.row .seen-tag { position: static; flex: none; }

/* 紧凑视图 */
.compact { background: var(--qt-bg-card); border: 1px solid var(--qt-border); border-radius: var(--qt-radius-lg); overflow: hidden; }
.crow { display: flex; align-items: center; gap: 12px; height: 40px; padding: 0 14px; border-bottom: 1px solid var(--qt-border); cursor: pointer; transition: background-color .14s ease; }
.crow:last-child { border-bottom: 0; }
.crow:hover { background: var(--qt-bg-hover); }
.crow-idx { flex: 0 0 26px; font-size: 11px; color: var(--qt-text-tertiary); font-variant-numeric: tabular-nums; }
.crow-title { flex: 1 1 auto; min-width: 0; font-size: 13px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color .16s ease; }
.crow:hover .crow-title { color: var(--qt-primary); }
.crow-tags { flex: 0 1 32%; min-width: 0; font-size: 11.5px; color: var(--qt-text-tertiary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.crow-date { flex: none; font-size: 11.5px; color: var(--qt-text-tertiary); font-variant-numeric: tabular-nums; }
.crow .fav { position: static; width: 26px; height: 26px; flex: none; background: transparent; backdrop-filter: none; -webkit-backdrop-filter: none; color: var(--qt-text-tertiary); }
.crow .fav:hover { background: var(--qt-bg-subtle); color: var(--qt-text-primary); transform: none; }

/* 空状态 / 加载更多 / 提示条（令牌化覆盖旧样式） */
.empty { padding: 40px 20px; text-align: center; border: 1px dashed var(--qt-border-strong); border-radius: var(--qt-radius-lg); }
.empty b { display: block; font-size: 14px; font-weight: 600; margin-bottom: 4px; color: var(--qt-text-primary); }
.empty p { margin: 0; font-size: 12.5px; color: var(--qt-text-secondary); }
.load-more { display: flex; justify-content: center; margin-top: 20px; }
.btn-more { height: 38px; padding: 0 20px; border-radius: var(--qt-radius-pill); border: 1px solid var(--qt-border); background: var(--qt-bg-card); color: var(--qt-text-secondary); font-size: 12.5px; transition: border-color .16s ease, color .16s ease; }
.btn-more:hover { border-color: var(--qt-border-strong); color: var(--qt-text-primary); }
.btn-more:disabled { opacity: .6; cursor: default; }
.mr-state { padding: 24px 0; color: var(--qt-text-secondary); font-size: 13px; }
.mr-done { font-size: 12.5px; color: var(--qt-text-tertiary); }
.mr-resume, .mr-newer { display: flex; align-items: center; gap: 8px; margin: 0; padding: 8px 12px; border: 1px dashed var(--qt-border-strong); border-radius: var(--qt-radius-md); background: var(--qt-bg-subtle); }
.mr-resume-text, .mr-newer-text { flex: 1 1 auto; min-width: 0; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--qt-text-secondary); }
.mr-btn { padding: 7px 16px; border-radius: var(--qt-radius-md); border: 1px solid var(--qt-border); background: var(--qt-bg-card); color: var(--qt-text-secondary); font-size: 13px; cursor: pointer; text-decoration: none; }
.mr-btn:hover { border-color: var(--qt-border-strong); color: var(--qt-text-primary); }
.card.mr-hit, .row.mr-hit, .crow.mr-hit { outline: 2px solid var(--qt-primary); outline-offset: 2px; }

/* ===== 悬浮提示条（2026-12-31；2027-01-01 加长+统一）：上次看到 / 上次浏览 → fixed 悬浮左下，不占文档流、不再把下方内容顶跳 ===== */
/* 2027-01-01：宽 460 → 680；两条同宽（stack 定宽 + item 100% + align-items:stretch）；文本由单行截断改为最多两行（窄屏本来就顶满屏宽，靠第二行多露一截标题） */
.mr-float-stack { position: fixed; left: calc(var(--qt-rail-w, 208px) + 20px); bottom: 20px; z-index: 58; display: flex; flex-direction: column; align-items: stretch; gap: 8px; width: min(680px, calc(100vw - var(--qt-rail-w, 208px) - 40px)); pointer-events: none; }
.mr-float-item { pointer-events: auto; display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box; padding: 8px 12px; border: 1px solid var(--qt-border); border-radius: var(--qt-radius-md); background: var(--qt-bg-elevated); box-shadow: var(--qt-shadow-pop); }
.mr-float-text { flex: 1 1 auto; min-width: 0; font-size: 12.5px; line-height: 1.5; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; color: var(--qt-text-secondary); }
.mr-float-item .mr-chip { flex: 0 0 auto; white-space: nowrap; }
@media (max-width: 1023.98px) {
  .mr-float-stack { left: 12px; right: 12px; bottom: 12px; width: auto; }
}
/* ===== 已浏览竖线（2026-12-31 终版）：挂在列表容器右侧（绝对定位），与列表等高、随无限加载延长；按行染色 ===== */
.mr-listwrap { position: relative; }
.mr-readline { position: absolute; right: -16px; width: 3px; border-radius: 999px; background: var(--qt-border-strong); overflow: hidden; pointer-events: none; z-index: 2; }
.mr-readline__seg { position: absolute; left: 0; width: 100%; background: var(--qt-success); }
@media (max-width: 767.98px) {
  .mr-readline { right: -9px; }
}

@media (max-width: 1120px) {
  .head-tools { flex: 1 1 100%; }
  .search-box { flex: 1 1 240px; width: auto; }
  .grid.view-big { grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); }
}
@media (max-width: 720px) {
  .mrds-tl :deep(.tl-title) { font-size: 26px; }
  .mr-curation { padding: 0 11px; }
  .deck { position: static; }
  .deck-row { gap: 6px 12px; }
  .seg { max-width: 100%; overflow-x: auto; scrollbar-width: none; }
  .seg::-webkit-scrollbar { display: none; }
  .deck-right { margin-left: 0; }
  .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .grid.view-poster { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .grid.view-big { grid-template-columns: 1fr; }
  .views { max-width: 100%; overflow-x: auto; }
  .fcard { flex-basis: 108px; }
  .crow-tags { display: none; }
  .row-cover { flex-basis: 88px; width: 88px; }
  .row-side .seen-tag { display: none; }
}
</style>
