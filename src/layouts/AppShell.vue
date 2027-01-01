<!--
  AppShell.vue —— 全站唯一外壳（所有前台路由的父级布局）
  用途：取代原先散落在各页面里的 <AppHeader />，为首页 / 工具页 / 每日大赛 / 账号页提供同一套骨架：
        左侧可折叠导航栏 + 右侧 <router-view /> 内容区，移动端切换为「紧凑条 + 全高抽屉」。
  职责边界：本组件只管「框架」（导航、折叠、抽屉、内容留白），不承载任何页面业务逻辑；
            页面主题变量仍由各页面自己负责（统一走 styles/variables.scss 的 --qt-*）。

  折叠手柄（复刻 30aitool 的交互）：
    1) 分割线两侧有一条 22px 宽的竖直透明热区（.qt-rail__hotzone：栏内 12px + 栏外 10px，跨在分割线上），
       手柄是它的子元素（圆心骑在分割线上，指针从热区移向手柄时不会触发 mouseleave）；
       指针进入热区才浮现 28px 圆形按钮（‹ 收起 / › 展开），在左栏其它位置移动不触发；
    2) 按钮纵向位置跟随指针 Y，translateY(clamp(y - railTop - 14, 40, railHeight - 40))，mousemove 用 rAF 节流；
    3) 指针离开热区立即置为隐藏（无延时），视觉上只由 opacity 过渡做平滑；
    4) 点击切换折叠，状态写入 localStorage['qtools-rail-collapsed']（'1' 收起 / '0' 展开），刷新后保持。
    5) 手柄只服务桌面；移动端靠 ☰ 抽屉，热区与手柄都 display: none。

  移动端（<1024px）：无底部 tabbar；顶栏 ☰ 打开全高抽屉（覆盖式 + 半透明遮罩，ESC / 点遮罩关闭，
    打开时锁定 <body> 滚动），抽屉内沿用同一套导航结构（展开态 200px 逻辑）。
    顶栏右侧只放账号入口（未登录「登录」→ 打开全局登录悬浮窗，已登录「我的」→ 打开个人中心弹窗）；手机端不提供主题切换
    （抽屉里也没有），主题由 useTheme 跟随系统偏好。

  账号入口（P5.70）：站内「登录」一律**打开全局悬浮窗**，不跳 /login（URL 与滚动位置都不动）。
    悬浮窗是 components/AuthLoginDialog.vue，在本组件里**只挂一次**（挂在 <body> 下的 Teleport）；
    任何位置都能用 composables/useAuthDialog.js 的 openAuthDialog() 唤起它。
    独立路由 /login 保留给深链 / 直接访问，站内入口不再指过去。

  个人中心（m05094）：/me 整页已取消，改为全站居中弹窗 components/AccountDialog.vue
    （同样只挂一次，URL 以 ?account=<tab> 驱动，可刷新/分享直达；侧栏与顶部入口只改 query，不跳页）。
-->
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
// 图标按名显式导入（本项目没有 unplugin-auto-import，模板里不能凭空出现组件名）
import { Download, House, Menu, Moon, Setting, Sunny, User } from '@element-plus/icons-vue'
import BrandMark from '@/components/BrandMark.vue'
// P5.70：全局登录悬浮窗（全站只挂这一次）+ 它的开关单例
import AuthLoginDialog from '@/components/AuthLoginDialog.vue'
// m05094：个人中心居中弹窗（全站只挂这一次）+ 它的开关单例（URL ?account=<tab> 驱动）
import AccountDialog from '@/components/AccountDialog.vue'
// P5.77：后端不可用兜底 —— 顶部提示条 + 在线服务页的占位页
import BackendBanner from '@/components/BackendBanner.vue'
import BackendOfflinePage from '@/components/BackendOfflinePage.vue'
import { APP_INFO } from '@/utils/constants'
// P4.3：侧栏选中态的纯判定
import { isNavActive } from '@/utils/navActive'
import { useTheme } from '@/composables/useTheme'
import { useAppAuth } from '@/composables/useAppAuth'
import { useAuthDialog } from '@/composables/useAuthDialog'
import { useAccountDialog } from '@/composables/useAccountDialog'
// P5.77：后端可用性探测（模块级单例，全站共享 online/degraded/offline）
import { useBackendHealth } from '@/composables/useBackendHealth'
// 2027-01-01 工具可见权限：侧栏里指向 /tool/* 的入口必须按可见清单隐藏（无权限 = 完全不可见）
import { useToolAccess } from '@/composables/useToolAccess'
// 2027-01-01 侧栏「工具」分类子项：从可见工具里推出有工具的分类（顺序 / 文案与全部工具页同一口径）
import { categoriesOfTools, isKnownCategory } from '@/utils/toolCategories'
// 2027-01-01 每日大赛已拆到独立入口 /mrds：分类子项统计要排除它，不能把隐藏工具算成某个分类
import { isDetachedTool } from '@/utils/serviceCatalog'

const route = useRoute()
const router = useRouter()
// 主题：与站内其它组件共享同一单例（html.dark + localStorage['qtools-theme']）
const { isDark, toggleTheme } = useTheme()
// 登录态：决定底部入口显示「个人中心」还是「登录」
const { state } = useAppAuth()
// 登录悬浮窗的开关：任何入口点「登录」都走 openLogin()，不再跳路由
const { openAuthDialog } = useAuthDialog()
// 个人中心弹窗（m05094）：已登录入口只写入 ?account=profile 打开弹窗，不跳 /me
const { isOpen: accountDialogOpen, openAccountDialog } = useAccountDialog()

/* ================================================================ 后端可用性（P5.77） */
// 探测在 AppShell 启动一次（全站唯一外壳）：页面隐藏时暂停，回到前台补探，恢复后入口自动解锁。
// 解构出来的都是 ref：在模板里直接写 backendStatus / backendOffline 即可（setup 顶层 ref 自动解包）。
const {
  status: backendStatus,
  checking: backendProbing,
  isOffline: backendOffline,
  bannerVisible: backendBannerVisible,
  dismissBanner,
  retryNow,
  start: startBackendProbe
} = useBackendHealth()
startBackendProbe()

// 可见工具清单：AppShell 是全站外壳，在这里拉一次，侧栏 / 个人中心等入口共用（useToolAccess 内部单例只请求一次）
const { state: toolAccessState, ensureVisibleTools } = useToolAccess()
ensureVisibleTools()

// 禁用态的统一提示文案（在线服务入口的 title / 占位页共用）
const LOCKED_HINT = '后端服务暂不可用'

/* ================================================================ 折叠状态 */
const RAIL_STORAGE_KEY = 'qtools-rail-collapsed' // 本地存储键：'1' 收起 / '0' 展开

// 读取上次的折叠状态（隐私模式下 localStorage 可能抛错，按展开处理）
function readRailCollapsed() {
  try {
    return localStorage.getItem(RAIL_STORAGE_KEY) === '1'
  } catch (err) {
    return false
  }
}

const railCollapsed = ref(readRailCollapsed())

// 切换折叠并持久化：宽度由 CSS 变量 --qt-rail-w 驱动（176px ↔ 56px）
function toggleRail() {
  railCollapsed.value = !railCollapsed.value
  try {
    localStorage.setItem(RAIL_STORAGE_KEY, railCollapsed.value ? '1' : '0')
  } catch (err) {
    /* 写入失败只影响「刷新后保持」，本次会话仍然生效 */
  }
}

/* ================================================================ 折叠手柄（跟随鼠标 Y） */
// 手柄归属一条热区（.qt-rail__hotzone：跨在分割线上的 22px 竖直窄条），而不是整个左栏。
// 手柄是该热区的子元素，指针从热区滑到手柄上不会触发 mouseleave，因此不会「移向手柄时消失」。
const railRef = ref(null)
const handleVisible = ref(false)
const handleY = ref(40) // 手柄相对左栏顶端的平移量（px）
const HANDLE_SIZE = 28 // 手柄直径，用于把指针 Y 对准圆心
const HANDLE_EDGE = 40 // 上下各留 40px，避免贴边不可点

let rafId = null

// 指针进入热区：立即显现
function onHotzoneEnter() {
  handleVisible.value = true
}

// 指针离开热区（含离开其子元素手柄）：状态同步立刻变 false，不留延时
function onHotzoneLeave() {
  handleVisible.value = false
}

// mousemove 用 requestAnimationFrame 节流：一帧只读一次布局、只写一次状态
function onHotzoneMove(event) {
  if (rafId !== null) return
  const pointerY = event.clientY
  rafId = requestAnimationFrame(() => {
    rafId = null
    const rail = railRef.value
    if (!rail) return
    const rect = rail.getBoundingClientRect()
    const raw = pointerY - rect.top - HANDLE_SIZE / 2 // 让手柄圆心对准指针
    const max = Math.max(HANDLE_EDGE, rect.height - HANDLE_EDGE) // 栏太矮时退化为贴顶
    handleY.value = Math.min(Math.max(raw, HANDLE_EDGE), max)
  })
}

// 手柄位置：只用 transform，避免触发重排；不加 transition，否则会明显滞后于指针
const handleStyle = computed(() => ({ transform: `translateY(${handleY.value}px)` }))

/* ================================================================ 移动端抽屉 */
const drawerOpen = ref(false)

function openDrawer() {
  drawerOpen.value = true
}

function closeDrawer() {
  drawerOpen.value = false
}

// ESC 关闭抽屉
function onKeydown(event) {
  if (event.key === 'Escape' && drawerOpen.value) closeDrawer()
}

// 抽屉打开时锁定 <body> 滚动，关闭后还原（不写死 ''，避免覆盖页面自己的样式）
let bodyOverflowBeforeLock = ''

function lockBodyScroll() {
  bodyOverflowBeforeLock = document.body.style.overflow
  document.body.style.overflow = 'hidden'
}

function unlockBodyScroll() {
  document.body.style.overflow = bodyOverflowBeforeLock
}

watch(drawerOpen, (open) => {
  if (open) {
    lockBodyScroll()
    window.addEventListener('keydown', onKeydown)
  } else {
    unlockBodyScroll()
    window.removeEventListener('keydown', onKeydown)
  }
})

// 抽屉里点任一导航项后自动收起（路由变化即视为「已完成选择」）
watch(
  () => route.fullPath,
  () => {
    if (drawerOpen.value) closeDrawer()
  }
)

/* ================================================================ 导航数据与选中态 */
const NAV_GROUPS = [
  {
    title: '工具',
    items: [
      { to: '/', label: '首页', icon: House },
      // 独立页面 /tools（首页 Hero 的「开始使用」仍走 /#tools 锚点，与侧栏无关）
      // 2027-01-01：改名「工具」（无箭头）；点击直接进入「全部」工具分类，已在「全部」展开态时点击收起/展开子项，子项「全部」+ 有可见工具的分类
      { to: '/tools', label: '工具', icon: Menu, expandable: 'tool-categories' },
      // 2027-01-01：去水印提升为一级入口（与首页 / 工具同级；后台设为不可见时同样整项隐藏）
      // 每日大赛已拆到独立仓库 QTools-Mrds-Client（/mrds），不再出现在工具站侧栏
      { to: '/tool/watermark', label: '去水印', icon: Download, online: true }
    ]
  }
]

/**
 * 2027-01-01 工具可见权限：侧栏工具入口的隐藏判定。
 *   - 只有指向 /tool/* 的条目才受可见清单约束（首页 / 全部工具 永远显示）；
 *   - 清单已加载（loaded=true）：不在 routes 里 → 整项不渲染（不是禁用置灰，也不留占位）；
 *   - 清单没拿到（接口失败 / 后端挂）：照旧显示，交给路由守卫的未开放页 / 后端 403 兜底——
 *     不在这里用静态表冒充可见清单。
 */
function isToolEntryHidden(item) {
  const to = String((item && item.to) || '')
  if (!to.startsWith('/tool/')) return false
  if (!toolAccessState.loaded) return false
  return !toolAccessState.routes.includes(to)
}

// 模板实际渲染的导航（过滤后的 NAV_GROUPS；空分组不渲染）
const navGroups = computed(() => NAV_GROUPS
  .map((group) => ({ ...group, items: group.items.filter((item) => !isToolEntryHidden(item)) }))
  .filter((group) => group.items.length > 0))

// 当前路径归一化：去掉结尾多余斜杠（/tools/ → /tools），根路径保持 '/'
const normalizedPath = computed(() => {
  const path = (route.path || '/').replace(/\/+$/, '')
  return path === '' ? '/' : path
})

// 选中态：判定逻辑抽到 src/utils/navActive.js（纯函数，可单测）。
//   首页只认 '/'；其余是「自身或子路径」匹配（/tools 命中「全部工具」，与「首页」互不误判）。
function isActive(item) {
  return isNavActive(item, normalizedPath.value)
}

/* ================================================================ 工具 · 分类子项（2027-01-01） */
// 侧栏子项 = 固定「全部」+ 只列「有可见工具」的分类：匿名 8 个公开工具 → 全部/文本/编码/安全/开发/媒体
// （「生成」无工具不显示）；后台调整可见范围后，清单重拉（加载 / 登录刷新）会自然跟着变。
// 清单没拿到时仍保留「全部」入口，不让 /tools 在侧栏失联。
const toolCategoryItems = computed(() => {
  const items = [{ key: 'all', label: '全部', to: { path: '/tools' } }]
  if (toolAccessState.loaded) {
    const siteTools = toolAccessState.items.filter((item) => !isDetachedTool(item.route))
    for (const c of categoriesOfTools(siteTools)) {
      items.push({ key: c.key, label: c.label, to: { path: '/tools', query: { category: c.key } } })
    }
  }
  return items
})

// 当前选中分类：在 /tools 时无 category（或非法值）归「全部」，否则按 ?category=<key>；不在 /tools 返回空串
const currentToolCategory = computed(() => {
  if (normalizedPath.value !== '/tools') return ''
  const raw = Array.isArray(route.query.category) ? route.query.category[0] : route.query.category
  return typeof raw === 'string' && isKnownCategory(raw) ? raw : 'all'
})

// 子项默认收起；直接深链 /tools 或 /tools?category=xxx 时自动展开，保证当前选中的子项看得见
const toolsExpanded = ref(false)
// 点一级「工具」：不在 /tools → 进入「全部」（/tools），进入后由 currentToolCategory watcher 自动展开；
// 已在 /tools 但不是「全部」（如 ?category=text 或 ?category=all）→ 回到「全部」并保持展开；
// 已在「全部」且展开 → 再次点击收起/展开子项（保留展开、收起能力）。
function onToolsBranchClick() {
  if (normalizedPath.value !== '/tools') {
    if (route.fullPath !== '/tools') router.push('/tools')
    return
  }
  if (currentToolCategory.value !== 'all' || route.fullPath !== '/tools') {
    toolsExpanded.value = true
    if (route.fullPath !== '/tools') router.push('/tools')
    return
  }
  toolsExpanded.value = !toolsExpanded.value
}
watch(
  currentToolCategory,
  (key) => {
    if (key) toolsExpanded.value = true
  },
  { immediate: true }
)

/* ================================================================ 侧栏统一选中滑块（2027-01-01） */
// 一级与二级共用同一层绝对定位滑块（2027-01-01 晚：从此前「一级/二级各一层」合并为一层）：
//   - 一级（首页 / 去水印 / 每日大赛 / /tools 且子项收起时的「工具」父项）：浮层白底 + 1px 内描边、圆角 10、高 38；
//   - 二级（/tools 且子项展开时的当前分类子项）：主色浅底小胶囊、圆角 7、高 30、左缩进 26；
// 在两级之间切换时同一元素滑动 + 变形（位置/宽高/圆角/底色/描边一起过渡），不再是两层各自淡入淡出。
const activePrimaryKey = computed(() => {
  for (const group of navGroups.value) {
    for (const item of group.items) {
      if (item.expandable === 'tool-categories') continue
      if (isActive(item)) return item.to
    }
  }
  return ''
})

const activeSelection = computed(() => {
  // /tools 页：子项展开且当前分类在侧栏列表里 → 二级子项；否则落回一级「工具」父项
  if (currentToolCategory.value) {
    const idx = toolCategoryItems.value.findIndex((item) => item.key === currentToolCategory.value)
    if (toolsExpanded.value && idx >= 0) {
      return { key: `cat:${currentToolCategory.value}`, mode: 'secondary', branch: false, categoryIndex: idx }
    }
    return { key: 'branch:tools', mode: 'primary', branch: true, categoryIndex: -1 }
  }
  if (activePrimaryKey.value) {
    return { key: `nav:${activePrimaryKey.value}`, mode: 'primary', branch: false, categoryIndex: -1 }
  }
  return { key: '', mode: '', branch: false, categoryIndex: -1 }
})

const navRef = ref(null)
const selectionIndicator = ref({ x: 0, y: 0, w: 0, h: 0, visible: false })
const selectionIndicatorFollowing = ref(false) // 布局连续变化（展开/收起工具、折叠侧栏、窗口缩放）时关掉位移/尺寸过渡，逐帧贴住目标
const selectionIndicatorSecondary = computed(() => activeSelection.value.mode === 'secondary')
const selectionIndicatorStyle = computed(() => ({
  transform: `translate3d(${selectionIndicator.value.x}px, ${selectionIndicator.value.y}px, 0)`,
  width: `${selectionIndicator.value.w}px`,
  height: `${selectionIndicator.value.h}px`,
  opacity: selectionIndicator.value.visible ? 1 : 0
}))

// 展开态二级子项的固定几何（与 CSS 对应）：首页 38 + 工具按钮 38 = 76；子项首项 margin-top 3 → 79；
// 子项高 30 + gap 2 = 32 步进；左缩进 26；宽 = nav 内容宽 - 26。实测 6 个分类与 DOM rect 完全一致。
const SUB_ITEM_TOP = 79
const SUB_ITEM_STEP = 32
const SUB_ITEM_LEFT = 26
const SUB_ITEM_HEIGHT = 30

let selectionFollowRaf = null
let selectionFollowUntil = 0
let selectionFirstPlacementDone = false

function stopSelectionFollow() {
  if (selectionFollowRaf !== null) {
    cancelAnimationFrame(selectionFollowRaf)
    selectionFollowRaf = null
  }
  selectionFollowUntil = 0
  if (selectionIndicatorFollowing.value) selectionIndicatorFollowing.value = false
}

function syncSelectionIndicator() {
  const nav = navRef.value
  if (!nav) return
  const sel = activeSelection.value
  const cur = selectionIndicator.value
  let rect = null
  if (sel.mode === 'secondary') {
    // 二级位置直接按公式算：子项展开/收起动画中 flex 子项高度会被压扁、实时光标 rect 会抖，
    // 而完全展开后的 DOM 位置与公式严格相等（79 + idx*32 / 26 / nav 宽-26 / 30）
    rect = {
      x: SUB_ITEM_LEFT,
      y: SUB_ITEM_TOP + sel.categoryIndex * SUB_ITEM_STEP,
      w: Math.max(0, Math.round(nav.clientWidth - SUB_ITEM_LEFT)),
      h: SUB_ITEM_HEIGHT
    }
  } else if (sel.mode === 'primary') {
    // 一级目标用 DOM 实测（工具父项用按钮的 data-testid；其余一级入口用 .is-active）
    const target = sel.branch
      ? nav.querySelector('[data-testid="rail-tools-toggle"]')
      : nav.querySelector('.qt-rail__link.is-active')
    if (target) {
      const navRect = nav.getBoundingClientRect()
      const targetRect = target.getBoundingClientRect()
      rect = {
        x: Math.round(targetRect.left - navRect.left + nav.scrollLeft),
        y: Math.round(targetRect.top - navRect.top + nav.scrollTop),
        w: Math.round(targetRect.width),
        h: Math.round(targetRect.height)
      }
    }
  }
  if (!rect) {
    if (cur.visible) selectionIndicator.value = { ...cur, visible: false }
    return
  }
  selectionIndicator.value = { ...rect, visible: true }
}

// 在 duration 毫秒内逐帧同步（目标位置因展开子项 / 折叠侧栏而连续变化时用）
function followSelectionIndicator(duration = 320) {
  stopSelectionFollow()
  if (!activeSelection.value.key) return
  selectionIndicatorFollowing.value = true
  selectionFollowUntil = performance.now() + duration
  const step = () => {
    syncSelectionIndicator()
    if (performance.now() < selectionFollowUntil) {
      selectionFollowRaf = requestAnimationFrame(step)
    } else {
      selectionFollowRaf = null
      selectionIndicatorFollowing.value = false
      syncSelectionIndicator()
    }
  }
  selectionFollowRaf = requestAnimationFrame(step)
}

// 选中目标变化（一级↔一级、二级↔二级、一级↔二级、进入/离开 /tools、/tools 内展开状态改变）：
// 等 DOM 更新后重新定位，同一层滑块用 CSS 过渡滑过去并变形
watch(
  () => activeSelection.value.key,
  async () => {
    stopSelectionFollow()
    await nextTick()
    syncSelectionIndicator()
  }
)

// 不在 /tools 时，展开/收起工具子项会推动下方「去水印 / 每日大赛」的位置，逐帧跟随；
// 在 /tools 时展开/收起本身就在「工具父项(一级) ↔ 子项(二级)」之间切选中目标，交给上面的 key watcher 做变形滑动
watch(toolsExpanded, () => {
  if (currentToolCategory.value) return
  followSelectionIndicator(340)
})
// 侧栏 176↔64 折叠、窗口缩放会改变滑块宽度（及可能的位置），同样逐帧贴住
watch(railCollapsed, () => followSelectionIndicator(260))
watch(
  () => toolAccessState.loaded,
  async () => {
    await nextTick()
    syncSelectionIndicator()
  }
)

function onSelectionIndicatorResize() {
  if (activeSelection.value.key) followSelectionIndicator(180)
}

onMounted(async () => {
  await nextTick()
  // 首次落位不要从 (0,0) 飞过来：先关掉位移过渡，直接放到目标处，再恢复后续切换的过渡
  if (!selectionFirstPlacementDone) {
    selectionIndicatorFollowing.value = true
    syncSelectionIndicator()
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        selectionFirstPlacementDone = true
        selectionIndicatorFollowing.value = false
      })
    })
  } else {
    syncSelectionIndicator()
  }
  window.addEventListener('resize', onSelectionIndicatorResize)
})

/**
 * 在线服务入口是否禁用（P5.77）：只有 offline 才禁用。
 * degraded（仅失败 1 次）仍然放行 —— 网络抖一下就锁死入口很烦人，连续 2 次失败才算真挂。
 */
function isNavLocked(item) {
  return Boolean(item && item.online) && backendOffline.value
}

// 底部个人入口：已登录是「个人中心」按钮（m05094 起打开居中弹窗，不再跳 /me 整页）；
// 未登录不是按钮，而是一个「打开登录悬浮窗」的按钮
// online: true —— 个人中心的数据（收藏 / 身份）来自后端，后端不可用时同样禁用
const accountItem = computed(() =>
  state.user ? { label: '个人中心', icon: User, online: true } : null
)
// 弹窗打开时侧栏入口保持高亮（关闭即熄灭）；底层的首页/工具等导航项不受影响

// 已登录时侧栏在「个人中心」右侧补一个用户名（取昵称优先），登录成功后原地就能看到是谁
const accountName = computed(() => {
  const user = state.user || {}
  return String(user.nickname || user.username || '')
})

/* ================================================================ 管理后台入口（P5.89，仅站长） */
/**
 * 管理端地址：优先构建变量 VITE_APP_ADMIN_SITE_URL，缺省同源 /admin-ui/
 *
 * 为什么默认是 /admin-ui/：管理端 SPA 的 vite base 就是 /admin-ui/（见 QTools-M/vite.config.js
 * 与 docker/nginx/conf.d/qtools.conf 的 location 段），同源部署下这条路径一定可用；
 * 独立域名 / 端口部署时用 VITE_APP_ADMIN_SITE_URL 覆盖即可（末尾补斜杠，避免 /admin-ui 少一次 302）。
 */
const ADMIN_SITE_URL = (() => {
  const raw = (import.meta.env && import.meta.env.VITE_APP_ADMIN_SITE_URL) || ''
  const url = String(raw).trim()
  if (!url) return '/admin-ui/'
  return url.endsWith('/') ? url : url + '/'
})()

/** 当前账号是不是站长（role 由 GET /api/app/me 下发；缓存里没有就当普通用户） */
const isOwner = computed(() => String((state.user && state.user.role) || '').toLowerCase() === 'owner')

/**
 * 侧栏底部的「管理后台」入口：**只有登录且 role=owner 才存在**（普通用户 / 未登录整项不渲染，
 * 不是隐藏）。online: true —— 管理端本身要后端在线，后端 offline 时按既有规则禁用。
 */
const adminItem = computed(() =>
  isOwner.value ? { href: ADMIN_SITE_URL, label: '管理后台', icon: Setting, online: true } : null
)

/* ================================================================ 账号入口（P5.70：一律开弹窗，不跳页） */
/**
 * 打开全局登录悬浮窗：URL 不变、当前页面与滚动位置都不动。
 * 移动端抽屉是覆盖式全高、z-index 也低于弹窗，但仍先收起它：
 * 弹窗关掉后用户看到的是原页面，而不是一个还开着的抽屉。
 * 已在 /login 页点它也一样——弹窗就在这一页上打开，不会把自己再路由一次。
 */
function openLogin() {
  if (drawerOpen.value) closeDrawer()
  openAuthDialog()
}

/**
 * 打开个人中心弹窗（m05094）：只改当前路径的 ?account=profile，不跳页、不动滚动位置。
 * 移动端同样先收起抽屉，避免弹窗关闭后还留着一个开着的抽屉。
 */
function openAccount() {
  if (drawerOpen.value) closeDrawer()
  openAccountDialog('profile')
}

// 已登录：没有头像 URL 时退化为昵称/用户名首字（大写），都没有则用「我」
const avatarText = computed(() => {
  const user = state.user || {}
  const name = user.nickname || user.username || ''
  return name ? String(name).charAt(0).toUpperCase() : '我'
})

// 移动端紧凑条中间的当前页标题：取最深匹配路由的 meta.title
const pageTitle = computed(() => route.meta.title || APP_INFO.name)
// 首页的 meta.title 恰好等于站点名，直接渲染会让顶栏出现「xx xx」重复，故与站点名相同时不显示
const showPageTitle = computed(() => Boolean(pageTitle.value) && pageTitle.value !== APP_INFO.name)

/* ================================================================ 内容区 */
// 贴边全宽：由路由 meta.bleed 取消内容区左右留白
const isBleed = computed(() => Boolean(route.meta && route.meta.bleed))

// 当前路由是否需要后端在线（router meta.online：个人中心 / 登录 / 注册 / 每日大赛）
const routeNeedsBackend = computed(() => Boolean(route.meta && route.meta.online))
// offline 且当前就在在线页 → 用占位页替代页面内容（不白屏、不刷一屏接口报错）
const showOfflinePage = computed(() => routeNeedsBackend.value && backendOffline.value)

// 占位页的「回到首页」：首页与全部工具页都是离线可用的
function goHome() {
  router.push('/')
}

/* ================================================================ #tools 锚点滚动 */
// 路由 scrollBehavior 只回顶部；首页工具索引要等接口数据渲染完成后才能定位，
// 因此先滚一次，再补一次延迟滚动兜底（元素尚未渲染时第一次会落空）。
let hashTimer = null

function scrollToHash() {
  const target = typeof document !== 'undefined' ? document.getElementById('tools') : null
  if (target && typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

watch(
  () => route.hash,
  async (hash) => {
    if (hashTimer) {
      clearTimeout(hashTimer)
      hashTimer = null
    }
    if (hash !== '#tools') return
    await nextTick()
    hashTimer = setTimeout(() => {
      scrollToHash()
      hashTimer = null
    }, 0)
  },
  { immediate: true }
)

/* ================================================================ 卸载清理 */
onBeforeUnmount(() => {
  if (rafId !== null) cancelAnimationFrame(rafId)
  if (hashTimer) clearTimeout(hashTimer)
  stopSelectionFollow()
  window.removeEventListener('resize', onSelectionIndicatorResize)
  window.removeEventListener('keydown', onKeydown)
  unlockBodyScroll()
})
</script>

<template>
  <!-- is-collapsed：桌面折叠态；is-drawer-open：移动端抽屉展开态；is-bleed-page：贴边页（热区退回栏内）。
       三者都只影响样式 -->
  <div
    class="qt-shell"
    :class="{ 'is-collapsed': railCollapsed, 'is-drawer-open': drawerOpen, 'is-bleed-page': isBleed }"
    :data-backend-status="backendStatus"
  >
    <!-- 移动端紧凑条（桌面 display: none）：☰ + 站点名 + 当前页标题 + 登录/我的 -->
    <header class="qt-topbar">
      <button
        class="qt-topbar__icon"
        type="button"
        aria-label="打开导航"
        aria-controls="qt-rail-nav"
        :aria-expanded="drawerOpen"
        @click="openDrawer"
      >
        <el-icon :size="18"><Menu /></el-icon>
      </button>
      <!-- P5.33：顶栏品牌位与播放页 / 左栏共用同一枚 Lucide rabbit 图标（内联，跟随 --qt-primary） -->
      <span class="qt-topbar__brand">
        <BrandMark class="qt-topbar__mark" :size="18" />
        <span class="qt-topbar__brand-text">{{ APP_INFO.name }}</span>
      </span>
      <span v-if="showPageTitle" class="qt-topbar__title">{{ pageTitle }}</span>
      <!-- 右侧只放账号入口：移动端不放主题切换（主题跟随系统） -->
      <button
        v-if="state.user"
        type="button"
        class="qt-topbar__account"
        aria-label="个人中心"
        data-testid="topbar-account"
        @click="openAccount"
      >
        <span class="qt-topbar__avatar" aria-hidden="true">{{ avatarText }}</span>
        <span>我的</span>
      </button>
      <button
        v-else
        class="qt-topbar__login"
        type="button"
        data-testid="topbar-login"
        @click="openLogin"
      >
        登录
      </button>
    </header>

    <!-- 移动端遮罩：点击关闭抽屉 -->
    <div v-if="drawerOpen" class="qt-scrim" @click="closeDrawer" />

    <!-- 左侧导航栏（桌面固定；移动端为覆盖式抽屉） -->
    <aside ref="railRef" class="qt-rail">
      <!-- Logo：P5.33 起首字徽标换成 Lucide rabbit 图标（收起态只留图标，图标本身就是完整标识） -->
      <RouterLink class="qt-rail__logo" to="/" title="返回首页">
        <span class="qt-rail__logo-mark"><BrandMark :size="20" :stroke-width="2" /></span>
        <span class="qt-rail__logo-text">{{ APP_INFO.name }}</span>
      </RouterLink>

      <nav id="qt-rail-nav" ref="navRef" class="qt-rail__nav" aria-label="主导航">
        <div v-for="group in navGroups" :key="group.title" class="qt-rail__group">
          <template v-for="item in group.items" :key="item.to">
            <!-- 2027-01-01：「工具」无箭头；点击直接进入「全部」工具分类（已在全部页时点击切换展开/收起）；子项 = 全部 + 有可见工具的分类 -->
            <div v-if="item.expandable === 'tool-categories'" class="qt-rail__branch">
              <button
                type="button"
                class="qt-rail__link qt-rail__link--button qt-rail__link--branch"
                :class="{ 'is-section-active': isActive(item), 'is-expanded': toolsExpanded }"
                :aria-expanded="toolsExpanded"
                aria-controls="qt-rail-tool-cats"
                :title="item.label"
                data-testid="rail-tools-toggle"
                @click="onToolsBranchClick"
              >
                <el-icon class="qt-rail__icon" :size="18"><component :is="item.icon" /></el-icon>
                <span class="qt-rail__label">{{ item.label }}</span>
              </button>
              <!-- 展开/收起用 grid-template-rows 0fr↔1fr 做高度动画；收起态 inert + aria-hidden，键盘和点击都进不去 -->
              <div
                class="qt-rail__subnav-wrap"
                :class="{ 'is-open': toolsExpanded }"
                :inert="!toolsExpanded"
              >
                <div
                  id="qt-rail-tool-cats"
                  class="qt-rail__subnav"
                  role="group"
                  aria-label="工具分类"
                  :aria-hidden="!toolsExpanded"
                >
                  <RouterLink
                    v-for="cat in toolCategoryItems"
                    :key="cat.key"
                    class="qt-rail__subitem"
                    :class="{ 'is-active': currentToolCategory === cat.key }"
                    :to="cat.to"
                    :title="cat.label"
                  >
                    {{ cat.label }}
                  </RouterLink>
                </div>
              </div>
            </div>
            <template v-else>
              <!-- 在线服务 + 后端 offline：渲染成真正的 <button disabled>（没有 href，键盘也进不去），
                   title 给出原因；图标与文字位置保持不变，解锁时不会跳动 -->
              <button
                v-if="isNavLocked(item)"
                type="button"
                class="qt-rail__link qt-rail__link--button is-disabled"
                :class="{ 'is-active': isActive(item) }"
                disabled
                aria-disabled="true"
                :title="LOCKED_HINT"
                :data-nav-locked="item.to"
              >
                <el-icon class="qt-rail__icon" :size="18"><component :is="item.icon" /></el-icon>
                <span class="qt-rail__label">{{ item.label }}</span>
              </button>
              <RouterLink
                v-else
                class="qt-rail__link"
                :class="{ 'is-active': isActive(item) }"
                :to="item.to"
                :title="item.label"
              >
                <el-icon class="qt-rail__icon" :size="18"><component :is="item.icon" /></el-icon>
                <span class="qt-rail__label">{{ item.label }}</span>
              </RouterLink>
            </template>
          </template>
        </div>

        <!-- 侧栏统一选中滑块（一级/二级共用一层）：位置/尺寸由 JS 驱动，见脚本 selectionIndicatorStyle -->
        <span
          class="qt-rail__nav-indicator"
          :class="{
            'is-following': selectionIndicatorFollowing,
            'is-secondary': selectionIndicatorSecondary
          }"
          :style="selectionIndicatorStyle"
          aria-hidden="true"
        />
      </nav>

      <!-- 底部固定区：主题切换 + 开源仓库 + 个人中心 / 登录 -->
      <div class="qt-rail__footer">
        <button
          class="qt-rail__link qt-rail__link--button qt-rail__theme"
          type="button"
          :title="isDark ? '切换到浅色模式' : '切换到暗色模式'"
          @click="toggleTheme"
        >
          <el-icon class="qt-rail__icon" :size="18">
            <component :is="isDark ? Moon : Sunny" />
          </el-icon>
          <span class="qt-rail__label">{{ isDark ? '暗色模式' : '浅色模式' }}</span>
        </button>

        <!-- 开源仓库：地址取自 APP_INFO.github，留空则不渲染；新标签打开 -->
        <a
          v-if="APP_INFO.github"
          class="qt-rail__link"
          :href="APP_INFO.github"
          target="_blank"
          rel="noopener noreferrer"
          title="在 GitHub 上查看源码"
        >
          <span class="qt-rail__icon qt-rail__icon--svg" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor">
              <path
                d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
              />
            </svg>
          </span>
          <span class="qt-rail__label">GitHub</span>
        </a>

        <!-- 已登录：个人中心；未登录：打开登录悬浮窗（按钮而非链接，URL 不变） -->
        <!-- 已登录但后端不可用：个人中心同样是在线服务，降级成禁用按钮 -->
        <button
          v-if="accountItem && isNavLocked(accountItem)"
          class="qt-rail__link qt-rail__link--button is-disabled"
          type="button"
          disabled
          aria-disabled="true"
          :title="LOCKED_HINT"
          data-nav-locked="account"
        >
          <el-icon class="qt-rail__icon" :size="18"><User /></el-icon>
          <span class="qt-rail__label">{{ accountItem.label }}</span>
          <span v-if="accountName" class="qt-rail__label qt-rail__user" :title="accountName">
            {{ accountName }}
          </span>
        </button>
        <button
          v-else-if="accountItem"
          type="button"
          class="qt-rail__link qt-rail__link--button"
          :class="{ 'is-active': accountDialogOpen }"
          :title="accountItem.label"
          data-testid="rail-account"
          @click="openAccount"
        >
          <el-icon class="qt-rail__icon" :size="18"><component :is="accountItem.icon" /></el-icon>
          <span class="qt-rail__label">{{ accountItem.label }}</span>
          <!-- 用户名：收起态由 .qt-rail__label 的规则一并隐藏，不单独再写一套 -->
          <span v-if="accountName" class="qt-rail__label qt-rail__user" :title="accountName">
            {{ accountName }}
          </span>
        </button>
        <!-- 未登录：登录要打后端接口（POST /api/appAuth/...），后端不可用时同样禁用 -->
        <button
          v-else-if="!backendOffline"
          class="qt-rail__link qt-rail__link--button"
          type="button"
          title="登录"
          data-testid="rail-login"
          @click="openLogin"
        >
          <el-icon class="qt-rail__icon" :size="18"><User /></el-icon>
          <span class="qt-rail__label">登录</span>
        </button>
        <button
          v-else
          class="qt-rail__link qt-rail__link--button is-disabled"
          type="button"
          disabled
          aria-disabled="true"
          :title="LOCKED_HINT"
          data-nav-locked="/login"
        >
          <el-icon class="qt-rail__icon" :size="18"><User /></el-icon>
          <span class="qt-rail__label">登录</span>
        </button>

        <!--
          P5.89：管理后台入口 —— **只有登录且 role=owner 才渲染**（v-if 在 adminItem 上：
          普通用户 / 未登录时这个节点在 DOM 里根本不存在，不是用 CSS 藏起来）。
          新标签打开，rel 固定 noopener noreferrer（管理端是另一套身份体系，不能拿到本页的 window.opener）。
          后端 offline 时与其它在线入口一致：降级成 disabled 按钮（没有 href，键盘也进不去）。
        -->
        <button
          v-if="adminItem && isNavLocked(adminItem)"
          class="qt-rail__link qt-rail__link--button is-disabled"
          type="button"
          disabled
          aria-disabled="true"
          :title="LOCKED_HINT"
          data-nav-locked="admin"
          data-testid="rail-admin-locked"
        >
          <el-icon class="qt-rail__icon" :size="18"><Setting /></el-icon>
          <span class="qt-rail__label">管理后台</span>
        </button>
        <a
          v-else-if="adminItem"
          class="qt-rail__link"
          :href="adminItem.href"
          target="_blank"
          rel="noopener noreferrer"
          title="打开管理后台（新窗口）"
          data-testid="rail-admin"
        >
          <el-icon class="qt-rail__icon" :size="18"><Setting /></el-icon>
          <span class="qt-rail__label">管理后台</span>
        </a>
      </div>

      <!-- 折叠手柄热区：跨在分割线上的 22px 竖直窄条（栏内 12 + 栏外 10），指针进入这里手柄才出现 -->
      <div
        class="qt-rail__hotzone"
        @mouseenter="onHotzoneEnter"
        @mousemove="onHotzoneMove"
        @mouseleave="onHotzoneLeave"
      >
        <!-- 手柄是热区的子元素：圆心骑在分割线上，移向手柄不会触发热区 mouseleave -->
        <button
          class="qt-rail__handle"
          :class="{ 'is-visible': handleVisible }"
          type="button"
          :style="handleStyle"
          :aria-expanded="!railCollapsed"
          :aria-label="railCollapsed ? '展开导航' : '收起导航'"
          aria-controls="qt-rail-nav"
          @click="toggleRail"
        >
          <!-- 用内联 SVG 折线代替 ‹ / › 字符：那两个是引号类字形，左右边距与基线都不对称，
               flex 居中后视觉上仍会偏；SVG 包围盒以 16×16 视窗中心对称，天然居中。 -->
          <svg
            class="qt-rail__handle-icon"
            viewBox="0 0 16 16"
            width="14"
            height="14"
            aria-hidden="true"
            focusable="false"
          >
            <path
              :d="railCollapsed ? 'M6 4 L10 8 L6 12' : 'M10 4 L6 8 L10 12'"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>
    </aside>

    <!-- 内容区：全站唯一的 <router-view /> -->
    <main class="qt-shell__main" :class="{ 'is-bleed': isBleed }">
      <!-- P5.77：后端不可用提示条（可关闭；恢复后随状态自动消失，重新掉线会再出现） -->
      <BackendBanner
        v-if="backendBannerVisible"
        class="qt-shell__banner"
        :probing="backendProbing"
        @retry="retryNow"
        @close="dismissBanner"
      />
      <!-- 当前就在在线服务页且后端 offline：占位页替代页面本身（说明 + 重试 + 回首页） -->
      <BackendOfflinePage
        v-if="showOfflinePage"
        :title="pageTitle"
        :probing="backendProbing"
        @retry="retryNow"
        @home="goHome"
      />
      <router-view v-else />
    </main>

    <!-- 全局登录悬浮窗：整站只挂这一次（内部 Teleport 到 <body>），任何页面都能唤起（z-index 300） -->
    <AuthLoginDialog />
    <!-- 个人中心居中弹窗（m05094）：整站只挂这一次，由 ?account=<tab> 驱动（z-index 290，登录弹窗在其上） -->
    <AccountDialog />
  </div>
</template>

<style scoped lang="scss">
/* ---------------------------------------------------------------- 外壳 */
.qt-shell {
  position: relative;
  min-height: 100vh;
  background-color: var(--qt-bg-page);
  color: var(--qt-text-primary);
  transition: background-color 0.2s, color 0.2s;
}

/* 移动端紧凑条桌面隐藏 */
.qt-topbar {
  display: none;
}

/* 遮罩（仅移动端抽屉打开时渲染） */
.qt-scrim {
  position: fixed;
  inset: 0;
  z-index: 70;
  background-color: rgba(0, 0, 0, 0.45);
}

/* ---------------------------------------------------------------- 左栏 */
.qt-rail {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: var(--qt-rail-w);
  height: 100vh;
  padding: 14px 12px 12px;
  border-right: 1px solid var(--qt-border);
  background-color: var(--qt-bg-page);
  transition: width 0.18s ease, transform 0.18s ease, background-color 0.2s, border-color 0.2s;
}

/* Logo / 站点名 */
.qt-rail__logo {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  height: auto;
  padding: 4px 8px 18px;
  color: var(--qt-text-primary);
  /* P5.42：站点名统一用品牌展示字体（得意黑子集，与首页 hero 标题同一款）。
     之前这里继承 body 的 MiSans，于是「左栏 logo」和「首页大标题」两处同一个站名是两种字——
     用户一眼就看出不是同一款。子集外的字仍逐个回退 --qt-font-sans。 */
  font-family: var(--qt-font-display, "SmileySans", sans-serif);
  font-synthesis: none;
  font-size: 20px;
  font-weight: 600;
  letter-spacing: 0.5px;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
  overflow: hidden;
}

/* 品牌贴片：32px 圆角方底 + 主色兔子图标 */
.qt-rail__logo-mark {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background-color: var(--qt-primary-soft);
  color: var(--qt-primary);
}
.qt-rail__logo-mark :deep(svg) {
  display: block;
  width: 20px;
  height: 20px;
}

/* 导航区：独立滚动，底部区因此始终可见 */
.qt-rail__nav {
  position: relative;
  isolation: isolate;
  flex: 1 1 auto;
  min-height: 0;
  padding: 0;
  overflow-x: hidden;
  overflow-y: auto;
}

.qt-rail__group {
  position: relative;
  z-index: 1;
  padding: 0;
}

/* 2027-01-01 侧栏统一选中滑块（一级/二级共用一层）：
   一级 = 浮层白底 + 1px 内描边 + 圆角 10 + 高 38（与旧 .qt-rail__link.is-active 同款）；
   二级 = .is-secondary：主色浅底小胶囊 + 圆角 7 + 高 30 + 左缩进 26（等效旧子项选中底）。
   切路由 / 切分类 / 一级↔二级 / /tools 内展开收起时，同一元素位移 + 宽高 + 底色/圆角/描边一起过渡 */
.qt-rail__nav-indicator {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 0;
  border-radius: 10px;
  background-color: var(--qt-bg-elevated);
  box-shadow: inset 0 0 0 1px var(--qt-border);
  pointer-events: none;
  opacity: 0;
  transition: transform 0.26s cubic-bezier(0.22, 0.61, 0.36, 1),
    width 0.26s cubic-bezier(0.22, 0.61, 0.36, 1),
    height 0.26s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.16s ease,
    background-color 0.22s ease, border-radius 0.22s ease, box-shadow 0.22s ease;
  will-change: transform;
}
.qt-rail__nav-indicator.is-secondary {
  border-radius: 7px;
  background-color: var(--qt-primary-soft);
  box-shadow: none;
}
/* 目标位置因展开/收起子项、折叠侧栏、缩放而连续变化时：关掉位移/尺寸过渡，逐帧贴住目标 */
.qt-rail__nav-indicator.is-following {
  transition: opacity 0.16s ease, background-color 0.22s ease, border-radius 0.22s ease,
    box-shadow 0.22s ease;
}
/* 一级导航的选中底改由滑块承载，链接自身透明（页脚 .qt-rail__link.is-active 不在此范围，保持原样） */
.qt-rail__nav .qt-rail__link.is-active,
.qt-rail__nav .qt-rail__link.is-active:hover {
  background-color: transparent;
  box-shadow: none;
}

/* 2027-01-01 工具 · 分类子项：「工具」无箭头，点击进入「全部」；子项缩进（文字与父项标题左对齐：12+18+10=40px） */
/* 2027-01-01 加层级与动画：父项 14px/600 常驻主文本色（展开或所在分区时图标主色），子项 12.5px/400 次要色，
   左侧加一条竖向引导线（对齐父项图标中心 21px）；展开/收起用 grid-template-rows 0fr↔1fr 过渡 */
.qt-rail__link.qt-rail__link--branch {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.1px;
  color: var(--qt-text-primary);
}
.qt-rail__link--branch .qt-rail__icon {
  color: var(--qt-text-secondary);
  transition: color 0.16s;
}
.qt-rail__link--branch.is-expanded .qt-rail__icon,
.qt-rail__link--branch.is-section-active .qt-rail__icon {
  color: var(--qt-primary);
}
/* 当前在工具页（含分类子页）时：「工具」父项不做整块高亮，只保留「所在分区」的主色图标 + 加粗，选中感交给子项 */
.qt-rail__link.is-section-active {
  color: var(--qt-text-primary);
  font-weight: 600;

  .qt-rail__icon {
    color: var(--qt-primary);
  }
}
.qt-rail__subnav-wrap {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  pointer-events: none;
  transition: grid-template-rows 0.24s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.18s ease;
}
.qt-rail__subnav-wrap.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
  pointer-events: auto;
}
.qt-rail__subnav {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 0;
  padding: 0;
  overflow: hidden;

  /* 竖向引导线：从父项图标下方延伸，标出「这些是工具的子项」 */
  &::before {
    content: '';
    position: absolute;
    left: 20px;
    top: 7px;
    bottom: 11px;
    width: 1px;
    border-radius: 1px;
    background-color: var(--qt-border);
  }
}
/* 选中底滑块在 .qt-rail__nav-indicator.is-secondary（位置由 JS 按公式 79 + idx*32 / 左 26 / nav 宽-26 / 高 30 计算），
   它和一级/二级共用同一层，不再有独立的子项滑块元素 */
.qt-rail__subitem {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  height: 30px;
  /* 26 + 14 = 40px，文字仍与父项标题左对齐；左侧 20px 留给引导线，选中底不盖线 */
  margin-left: 26px;
  padding: 0 10px 0 14px;
  border-radius: 7px;
  color: var(--qt-text-secondary);
  font-size: 12.5px;
  font-weight: 400;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background-color 0.16s, color 0.16s;

  /* 上下留白放在子项 margin 上：subnav 自身 padding 为 0，收起 0fr 时高度才能严格为 0 */
  &:first-of-type {
    margin-top: 3px;
  }

  &:last-of-type {
    margin-bottom: 6px;
  }

  &:hover {
    background-color: var(--qt-bg-subtle);
    color: var(--qt-text-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--qt-primary);
    outline-offset: -2px;
  }

  /* 选中底由统一滑块 .qt-rail__nav-indicator.is-secondary 承担，子项自身不再画底色，只变文字颜色/字重 */
  &.is-active,
  &.is-active:hover {
    background-color: transparent;
    color: var(--qt-primary);
    font-weight: 600;
  }
}

/* 导航项：图标 + 文字；选中态 = 浮层底 + 1px 内描边 + 主色图标 */
.qt-rail__link {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 38px;
  padding: 0 12px;
  border: none;
  border-radius: 10px;
  background-color: transparent;
  color: var(--qt-text-secondary);
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 500;
  text-align: left;
  text-decoration: none;
  white-space: nowrap;
  overflow: hidden;
  cursor: pointer;
  transition: background-color 0.16s, color 0.16s;

  &:hover {
    background-color: var(--qt-bg-subtle);
    color: var(--qt-text-primary);
  }

  &.is-active {
    background-color: var(--qt-bg-elevated);
    color: var(--qt-text-primary);
    font-weight: 600;
    box-shadow: inset 0 0 0 1px var(--qt-border);

    .qt-rail__icon {
      color: var(--qt-primary);
    }
  }
}

/* 主题切换用的是 <button>，需要抹掉浏览器默认差异 */
.qt-rail__link--button {
  appearance: none;
}

/* 在线服务入口的禁用态（P5.77）：灰、不可点，但位置 / 图标 / 选中竖条都保留，
   解锁时只是颜色回正，布局不跳动。禁用由真正的 disabled 属性保证，这里只负责观感。 */
.qt-rail__link.is-disabled {
  color: var(--qt-text-tertiary);
  cursor: not-allowed;

  &:hover {
    background-color: transparent;
    color: var(--qt-text-tertiary);
  }

  &.is-active {
    color: var(--qt-text-tertiary);
  }
}

/* 已登录时「个人中心」右侧的用户名：靠右、次要色、超长省略（收起态由 .qt-rail__label 隐藏）。
   主标签不许被挤掉（flex 0 0 auto），空间不够时先压缩用户名——次要信息让位给入口名。 */
.qt-rail__link > .qt-rail__label:not(.qt-rail__user) {
  flex: 0 0 auto;
}

.qt-rail__user {
  flex: 0 1 auto;
  min-width: 0;
  margin-left: auto;
  max-width: 64px;
  overflow: hidden;
  color: var(--qt-text-tertiary);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 内联 SVG 图标（Element Plus 没有 GitHub 图标）：与 el-icon 同尺寸、同基线 */
.qt-rail__icon--svg {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.qt-rail__icon {
  flex: 0 0 auto;
}

.qt-rail__label {
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 底部固定区 */
.qt-rail__footer {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 0 0;
  border-top: 1px solid var(--qt-border);
}

/* ---------------------------------------------------------------- 折叠手柄热区 */
/* 热区与手柄同宽（28px）且同心：以分割线为中心，栏内 14px + 栏外 14px
   （right: -14px + width: 28px）。指针落在这条 28px 带内即可唤出手柄，不必精确压线。
   z-index 3 只是「左栏内最高」——左栏自身 z-index 60 才是形成层叠上下文的那个，
   热区永远不会盖过内容区里的浮层（抽屉 200+）。
   栏外那 14px 会覆盖内容区最左 14px：非 bleed 页那里是 .qt-shell__main 的 28px 左右留白，
   bleed 页那里是页面自己的留白——两者都是纯空白，碰不到任何可点元素，
   所以所有页面统一使用同一条跨线热区，不做例外。 */
.qt-rail__hotzone {
  position: absolute;
  top: 0;
  right: -14px;
  z-index: 3;
  width: 28px;
  height: 100%;
  background-color: transparent;
  pointer-events: auto;
}

.qt-rail__handle {
  position: absolute;
  top: 0;
  /* 手柄是热区的子元素：热区右缘 = 栏边 +14px，手柄 right:0 后右缘同为 +14px，
     28px 圆正好左右各出 14px —— 圆心落在分割线上，与热区完全同心同宽。 */
  right: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--qt-border-strong);
  border-radius: 50%;
  background-color: var(--qt-bg-elevated);
  color: var(--qt-text-secondary);
  font-family: inherit;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  box-shadow: var(--qt-shadow-card);
  opacity: 0;
  pointer-events: none;
  /* 状态是同步切换的，这里只做 100ms 视觉淡入淡出 */
  transition: opacity 0.1s ease, color 0.16s, border-color 0.16s, background-color 0.16s;

  &.is-visible {
    opacity: 1;
    pointer-events: auto;
  }

  /* 键盘聚焦时同样露出，避免只能用鼠标折叠 */
  &:focus-visible {
    opacity: 1;
    pointer-events: auto;
  }

  &:hover {
    border-color: var(--qt-primary);
    color: var(--qt-primary);
  }
}

/* 折线图标：display:block 去掉行内元素的基线留白，配合按钮的 flex 居中保证正中心 */
.qt-rail__handle-icon {
  display: block;
  width: 14px;
  height: 14px;
  pointer-events: none;
}

/* ---------------------------------------------------------------- 内容区 */
.qt-shell__main {
  margin-left: var(--qt-rail-w);
  /* 上 16px（原 28px 太浪费首屏）、左右各 28px 视觉留白、下 16px（末行下不顶大片空白） */
  padding: 16px var(--qt-shell-pad) var(--qt-space-4, 16px);
  transition: margin-left 0.18s ease;
}

/* 全宽页（meta.bleed）：四边归零、完全贴边，内部间距由页面自己管 */
.qt-shell__main.is-bleed {
  padding: 0;
}

/* 后端提示条与离线占位页：常规页靠内容区自身留白，贴边页（bleed）要自己补左右留白，
   否则会顶到视口边缘（这两个元素是子组件的根节点，用 :deep 才能命中） */
.qt-shell__banner {
  margin-bottom: 12px;
}

.qt-shell__main.is-bleed > :deep(.qt-shell__banner),
.qt-shell__main.is-bleed > :deep(.qt-offline-page) {
  margin: 12px var(--qt-shell-pad, 16px) 0;
}

/* ---------------------------------------------------------------- 桌面（≥1024px）：折叠态 */
@media (min-width: 1024px) {
  /* 折叠：栏宽收到 64px，内容区随之左移 */
  .qt-shell.is-collapsed {
    --qt-rail-w: 64px;
  }

  /* 收起态隐藏文字，只留居中的图标 */
  .qt-shell.is-collapsed .qt-rail__label,
  .qt-shell.is-collapsed .qt-rail__logo-text {
    display: none;
  }

  .qt-shell.is-collapsed .qt-rail__link {
    justify-content: center;
    gap: 0;
    padding: 0;
  }

  .qt-shell.is-collapsed .qt-rail__logo {
    justify-content: center;
    padding: 4px 0 18px;
  }

  /* 收起态只留一级图标：分类子项藏掉（展开侧栏后状态照旧保留） */
  .qt-shell.is-collapsed .qt-rail__subnav-wrap {
    display: none;
  }

  .qt-shell.is-collapsed .qt-rail {
    padding-left: 8px;
    padding-right: 8px;
  }
}

/* ---------------------------------------------------------------- 移动端（<1024px） */
@media (max-width: 1023.98px) {
  .qt-shell {
    /* 内容区留白收紧 */
    --qt-shell-pad: 16px;
    /* 移动端顶栏高度 */
    --qt-topbar-h: 48px;
  }

  /* 顶栏：粘附在视口顶部，背景不透明以盖住内容 */
  .qt-topbar {
    position: sticky;
    top: 0;
    z-index: 50;
    display: flex;
    align-items: center;
    gap: 8px;
    height: var(--qt-topbar-h);
    padding: 0 6px;
    border-bottom: 1px solid var(--qt-border);
    background-color: var(--qt-bg-card);
    transition: background-color 0.2s, border-color 0.2s;
  }

  .qt-topbar__icon {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: none;
    border-radius: var(--qt-radius-sm);
    background-color: transparent;
    color: var(--qt-text-primary);
    cursor: pointer;

    &:hover {
      background-color: var(--qt-bg-hover);
    }
  }

  .qt-topbar__brand {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 40%;
    min-width: 0;
    overflow: hidden;
    color: var(--qt-text-primary);
    /* P5.42：与左栏 Logo / 首页 hero 标题同款（品牌展示字体）；合成粗体一律关闭 */
    font-family: var(--qt-font-display, "SmileySans", sans-serif);
    font-synthesis: none;
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .qt-topbar__mark {
    flex: 0 0 auto;
    display: block;
    color: var(--qt-primary);
  }

  .qt-topbar__brand-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .qt-topbar__title {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    color: var(--qt-text-secondary);
    font-size: 13px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* 未登录：顶栏右侧「登录」按钮 */
  .qt-topbar__login {
    flex: 0 0 auto;
    /* 靠右：页标题可能因去重而不渲染（首页标题 === 站点名），此时没有 flex 富余元素占位，
       所以账号区自己吃下左侧空白，保证右侧始终贴边 */
    margin-left: auto;
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--qt-primary);
    border-radius: var(--qt-radius-sm);
    background-color: transparent;
    color: var(--qt-primary);
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    line-height: 1;
    cursor: pointer;
    transition: border-color 0.16s, color 0.16s;

    &:hover {
      border-color: var(--qt-primary-hover);
      color: var(--qt-primary-hover);
    }
  }

  /* 已登录：头像 + 「我的」 */
  .qt-topbar__account {
    flex: 0 0 auto;
    /* 同 __login：靠右贴边，不依赖页标题占位 */
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 6px;
    border: 0;
    border-radius: var(--qt-radius-sm);
    background-color: transparent;
    color: var(--qt-text-primary);
    font-family: inherit;
    font-size: 13px;
    text-decoration: none;
    cursor: pointer;
    transition: background-color 0.16s;

    &:hover {
      background-color: var(--qt-bg-hover);
    }
  }

  .qt-topbar__avatar {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background-color: var(--qt-primary);
    color: var(--qt-on-primary);
    font-size: 13px;
    font-weight: 600;
    line-height: 1;
  }

  /* 抽屉：同一套导航结构，从左侧滑入（宽度仍由 --qt-rail-w = 176px 决定，390px 窄屏下占比更轻） */
  .qt-rail {
    z-index: 80;
    /* 动态视口高度：手机地址栏收起/展开时抽屉始终等于可视高度，底部操作区不会被顶出屏幕 */
    height: 100vh;
    height: 100dvh;
    transform: translateX(-100%);
  }

  .qt-shell.is-drawer-open .qt-rail {
    transform: translateX(0);
    box-shadow: var(--qt-shadow-pop);
  }

  /* 手柄与热区只在桌面可用（移动端折叠无意义，抽屉靠 ☰ 开关） */
  .qt-rail__hotzone,
  .qt-rail__handle {
    display: none;
  }

  /* 抽屉底部保留主题切换：手机端默认跟随系统，但允许手动覆盖（便于对比与调试） */
  .qt-rail__theme {
    display: flex;
  }

  /* 抽屉内容区独立滚动，底部再留一档空间，最后一项不会被裁切 */
  .qt-rail__nav {
    padding-bottom: var(--qt-space-4, 16px);
    overflow-y: auto;
  }

  /* 底部操作区让开手机浏览器工具栏 + 安全区，保证「登录」完整可见可点 */
  .qt-rail__footer {
    padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  }

  /* 移动端内容区不吃左侧偏移 */
  .qt-shell__main {
    margin-left: 0;
    /* 上留白再收一档（左右仍走 --qt-shell-pad = 16px） */
    padding-top: 12px;
    /* sticky 工具条让开顶部紧凑条 */
    --media-sticky-top: var(--qt-topbar-h);
  }
}

/* 系统开启「减少动态效果」时不做展开/收起过渡 */
@media (prefers-reduced-motion: reduce) {
  .qt-rail__subnav-wrap,
  .qt-rail__nav-indicator {
    transition: none;
  }
}
</style>
