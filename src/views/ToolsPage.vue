<!--
  ToolsPage.vue —— 「全部工具」独立页面（/tools）
  结构对齐首页 v3.1：标题（随当前分类变化）+ 计数 / 排序 + 搜索 → 单一工具网格（在线排前，不再分在线/离线区）→ 空态
  分类切换来源：侧栏「工具」子项（URL ?category=<key>；2027-01-01 起页内分类 chips 已去掉）
  卡片：ToolCard.vue（与首页同一套 v3 卡片）；描述短文案与首页共用 @/utils/toolCopy
  外壳：全站导航与内容区留白由 AppShell 承载；本页内容宽封顶 1400px 居中（与首页一致）。
  数据：onMounted 调用 @/api/tool.js 的 getToolList()（GET /toolInfo/list）；失败时提示并回退 FALLBACK_TOOLS。
  主题：颜色一律取自全局 CSS 变量（--qt-*），暗色模式由 html.dark 覆盖变量自动生效。
-->
<script setup>
// ========== 依赖引入 ==========
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Search } from '@element-plus/icons-vue' // QTools-C 未装自动导入，图标显式引入
import { getToolList } from '@/api/tool.js' // GET /toolInfo/list，返回工具数组
import ToolCard from '@/components/ToolCard.vue'
import { isOfflineTool } from '@/utils/serviceCatalog'
import { useBackendHealth } from '@/composables/useBackendHealth'
import { useToolFavorites } from '@/composables/useToolFavorites'
import { shortToolDesc } from '@/utils/toolCopy' // 首页 / 全部工具页共用的短描述
// 2027-01-01 侧栏「工具」分类子项：分类 key / 文案 / 归一规则与侧栏共用一份
import { categoryLabel, isKnownCategory, resolveToolCategory } from '@/utils/toolCategories'

// ========== 常量 ==========
// 排序选项：默认与首页一致（在线工具排前），另可按最近添加 / 名称
const SORT_OPTIONS = [
  { key: 'default', label: '默认排序' },
  { key: 'recent', label: '最近添加' },
  { key: 'name', label: '名称' }
]

// 内置兜底数据：接口不可用时使用，id 与后端 tool_info 对齐以便沿用 id → 分类映射
// 2027-01-01 工具可见权限：只保留 7 个离线工具（纯浏览器运算）。在线工具（去水印 9 / 每日大赛 10）从兜底里拿掉——
// 它们后端挂了本来也用不了，而且可能在后台被设成「指定用户」，静态兜底不能绕过可见性把入口放出来。
const FALLBACK_TOOLS = [
  { id: 1, toolName: 'JSON格式化工具', toolDesc: 'JSON格式化、压缩、语法校验', toolRoute: '/tool/json', icon: 'Document', category: 'text', sort: 1 },
  { id: 2, toolName: '文本字数统计', toolDesc: '统计汉字、字符、行数，可清除空格', toolRoute: '/tool/text-count', icon: 'EditPen', category: 'text', sort: 2 },
  { id: 3, toolName: '随机密码生成', toolDesc: '自定义长度，支持大小写数字符号', toolRoute: '/tool/pwd-gen', icon: 'Key', category: 'security', sort: 3 },
  { id: 5, toolName: '时间戳转换', toolDesc: 'Unix 时间戳与日期双向转换', toolRoute: '/tool/timestamp', icon: 'Clock', category: 'encode', sort: 5 },
  { id: 6, toolName: 'Base64 / URL 编解码', toolDesc: 'Base64、URL、HTML 实体互转', toolRoute: '/tool/codec', icon: 'Switch', category: 'encode', sort: 6 },
  { id: 7, toolName: '正则测试', toolDesc: '实时匹配高亮、捕获组与替换预览', toolRoute: '/tool/regex', icon: 'Search', category: 'dev', sort: 7 },
  { id: 8, toolName: 'Cron 表达式解析', toolDesc: '看懂 5 字段 cron 与执行时间', toolRoute: '/tool/cron', icon: 'Timer', category: 'dev', sort: 8 }
]

// ========== 响应式状态 ==========
const toolList = ref([]) // 归一化后的列表：{ id, name, desc, route, icon, sort, external, category, offline }
const loading = ref(true) // 加载中：渲染骨架占位
const loadError = ref(false) // 加载失败：渲染提示条
// 后端可用性单例：offline 时在线服务卡片由 ToolCard 禁用（界面不再显示离线/在线标注）
const { isOffline: backendOffline } = useBackendHealth()
const { loadToolFavorites } = useToolFavorites()
const route = useRoute()
const router = useRouter()
const keyword = ref('') // 搜索关键词
// 当前分类：从 URL ?category=<key> 初始化，侧栏分类子项 / 刷新 / 分享都走同一份 query
const categoryFromQuery = () => {
  const raw = Array.isArray(route.query.category) ? route.query.category[0] : route.query.category
  return typeof raw === 'string' && isKnownCategory(raw) ? raw : 'all'
}
const category = ref(categoryFromQuery()) // 当前分类
// 侧栏点分类子项只改 query（同路径），这里跟着同步
watch(
  () => route.query.category,
  () => {
    category.value = categoryFromQuery()
  }
)
// 页面标题随分类变化：全部 →「全部工具」，其余 →「文本工具 / 编码工具 / 安全工具 / 开发工具 / 媒体工具 …」
const pageTitle = computed(() => (category.value === 'all' ? '全部工具' : `${categoryLabel(category.value)}工具`))
// 浏览器标签标题同步（路由 afterEach 只会设 meta.title='全部工具'，这里按当前分类纠正）
watch(
  pageTitle,
  (title) => {
    if (typeof document !== 'undefined') document.title = title
  },
  { immediate: true }
)
const selectCategory = (key) => {
  category.value = key
  const query = { ...route.query }
  if (key === 'all') delete query.category
  else query.category = key
  router.replace({ path: '/tools', query })
}
const sortBy = ref('default') // 当前排序
const searchInput = ref(null) // 搜索输入框（/ 聚焦、Esc 清空）

// ========== 字段映射 ==========
// 非 Vue Router 管理的地址（外站 URL 或 *.html 静态页）需要整页跳转
const isStaticRoute = (route) => !!route && (/^https?:\/\//i.test(route) || /\.html?(?:$|[?#])/i.test(route))

// 分类来源：优先用后端字段（video 归到 media）；否则按 id 映射（统一规则见 utils/toolCategories.js）
const resolveCategory = (item) => resolveToolCategory(item)

// 把后台字段映射成视图字段，模板里不再直接依赖接口字段名
const normalizeTool = (item) => ({
  id: item.id,
  name: item.toolName,
  // 展示用短描述（与首页同一份映射）；未收录的路由回落后端 toolDesc
  desc: shortToolDesc(item.toolRoute, item.toolDesc),
  route: item.toolRoute,
  icon: item.icon,
  sort: item.sort,
  external: !!item.external || isStaticRoute(item.toolRoute),
  category: resolveCategory(item),
  // 离线可用 = 路由命中前端白名单（纯浏览器运算）；只用于排序与锁定判断，不在界面展示
  offline: isOfflineTool({ route: item.toolRoute })
})

const normalizeList = (list) =>
  list
    .map(normalizeTool)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))

// ========== 数据加载 ==========
const fetchTools = async () => {
  loading.value = true
  loadError.value = false
  try {
    const raw = await getToolList()
    // 兼容若依 AjaxResult 包装体（{ code, msg, data: [...] }）与后端直接返回裸数组两种形态
    const data = Array.isArray(raw) ? raw : raw && Array.isArray(raw.data) ? raw.data : null
    if (!data) throw new Error('接口返回格式不是数组')
    toolList.value = normalizeList(data)
  } catch (err) {
    // 失败路径：记录错误 → 展示提示条 → 回退内置兜底数据，页面保持可用
    console.error('[ToolsPage] 工具列表加载失败：', err)
    loadError.value = true
    toolList.value = normalizeList(FALLBACK_TOOLS)
  } finally {
    loading.value = false
  }
}

// ========== 过滤与排序 ==========
const isFiltering = computed(() => category.value !== 'all' || keyword.value.trim() !== '')

const filteredTools = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  // filter 已返回新数组，排序可原地进行
  const list = toolList.value.filter((tool) => {
    if (category.value !== 'all' && tool.category !== category.value) return false
    if (!kw) return true
    return [tool.name, tool.desc, tool.route].some(
      (field) => typeof field === 'string' && field.toLowerCase().includes(kw)
    )
  })

  if (sortBy.value === 'name') {
    return list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN'))
  }
  if (sortBy.value === 'recent') {
    return list.sort((a, b) => (b.id || 0) - (a.id || 0))
  }
  // 默认排序与首页一致：在线工具排前，同组内按 sort 升序
  return list.sort(
    (a, b) =>
      Number(a.offline) - Number(b.offline) ||
      (a.sort || 0) - (b.sort || 0) ||
      (a.id || 0) - (b.id || 0)
  )
})

// 有筛选时显示「命中数 / 总数」，否则只显示总数
const countText = computed(() =>
  isFiltering.value
    ? `${filteredTools.value.length} / ${toolList.value.length} 个工具`
    : `${toolList.value.length} 个工具`
)

const resetFilters = () => {
  keyword.value = ''
  selectCategory('all')
}

// 与首页一致的键盘快捷：/ 聚焦搜索，Esc 清空并失焦
const onGlobalKeydown = (e) => {
  const el = e.target
  const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
  if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault()
    if (searchInput.value) searchInput.value.focus()
    return
  }
  if (e.key === 'Escape' && document.activeElement === searchInput.value) {
    keyword.value = ''
    if (searchInput.value) searchInput.value.blur()
  }
}

onMounted(() => {
  fetchTools()
  loadToolFavorites()
  document.addEventListener('keydown', onGlobalKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onGlobalKeydown)
})
</script>

<template>
  <div class="tools-page">
    <!-- ===== 1. 标题行 + 排序 / 搜索 ===== -->
    <div class="section-head">
      <div class="section-title">
        <!-- 2027-01-01：切分类时标题做轻微的上浮淡入（key 变化触发 CSS 动画，不阻塞路由切换） -->
        <h1 :key="pageTitle" class="section-title__text">{{ pageTitle }}</h1>
        <span class="count">{{ countText }}</span>
      </div>
      <div class="controls">
        <label class="sort">
          <select v-model="sortBy" class="sort__select" aria-label="排序方式">
            <option v-for="item in SORT_OPTIONS" :key="item.key" :value="item.key">{{ item.label }}</option>
          </select>
        </label>
        <label class="search-box">
          <el-icon :size="15"><Search /></el-icon>
          <input
            ref="searchInput"
            v-model="keyword"
            type="search"
            placeholder="搜索工具名称或用途…"
            aria-label="搜索工具名称或用途"
            autocomplete="off"
          />
        </label>
      </div>
    </div>

    <!-- 接口失败提示：下方仍渲染兜底；后端整体 offline 时不重复刷这条（顶部提示条已说明） -->
    <el-alert
      v-if="loadError && !backendOffline"
      class="tools-page__alert"
      type="warning"
      title="工具加载失败，已展示默认入口"
      :closable="false"
      show-icon
    />

    <!-- ===== 3. 加载骨架 ===== -->
    <div v-if="loading" class="grid">
      <el-skeleton v-for="n in 4" :key="n" class="tool-skeleton" :rows="2" animated />
    </div>

    <!-- ===== 4. 单一网格：在线工具排前，不再分在线 / 离线区 ===== -->
    <!-- 2027-01-01：按 category 做 key，点侧栏分类子项切换时整组重挂载并播放淡入上浮 + 逐卡错峰动画 -->
    <div v-else-if="filteredTools.length" :key="`grid-${category}`" class="grid grid--switch">
      <ToolCard
        v-for="(tool, idx) in filteredTools"
        :key="tool.id"
        :tool="tool"
        :style="{ '--switch-i': Math.min(idx, 4) }"
      />
    </div>

    <!-- ===== 5. 空态 ===== -->
    <div v-else :key="`empty-${category}`" class="empty empty--switch">
      <p class="empty__text">没有找到匹配的工具，换个关键词，或切回「全部」分类。</p>
      <button type="button" class="empty__btn" @click="resetFilters">清除筛选</button>
    </div>
  </div>
</template>

<style scoped lang="scss">
/* 页面容器：与首页一致——宽屏封顶 1400px 居中；左右留白由 AppShell 的 --qt-shell-pad 提供 */
.tools-page {
  width: 100%;
  max-width: 1400px;
  margin: 0 auto;
  padding-top: 8px;
  padding-bottom: 36px;
  color: var(--qt-text-primary);
}

/* ===== 1. 标题行 ===== */
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 16px;
}
.section-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.section-title h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.01em;
}
.section-title__text {
  animation: tools-title-in 0.22s cubic-bezier(0.22, 0.61, 0.36, 1) backwards;
}
.count {
  font-size: 12.5px;
  color: var(--qt-text-tertiary);
  font-variant-numeric: tabular-nums;
  transition: color 0.18s ease;
}
.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

/* 排序：与搜索框同一套边框 / 圆角 / 聚焦环 */
.sort {
  display: inline-flex;
  align-items: center;
  height: 36px;
  padding: 0 10px 0 12px;
  border: 1px solid var(--qt-border-strong);
  border-radius: var(--qt-radius-md);
  background: var(--qt-bg-card);
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
  cursor: pointer;
}
.sort:focus-within {
  border-color: var(--qt-primary);
  box-shadow: 0 0 0 3px var(--qt-focus);
}
.sort__select {
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--qt-text-primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

/* 搜索：对齐首页 .search-box（card 底 + border-strong + 聚焦主色环） */
.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 240px;
  height: 36px;
  padding: 0 12px 0 14px;
  background: var(--qt-bg-card);
  border: 1px solid var(--qt-border-strong);
  border-radius: var(--qt-radius-md);
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
  cursor: text;
}
.search-box:focus-within {
  border-color: var(--qt-primary);
  box-shadow: 0 0 0 3px var(--qt-focus);
}
.search-box :deep(.el-icon) {
  flex: none;
  color: var(--qt-text-tertiary);
}
.search-box input {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--qt-text-primary);
  font: inherit;
  font-size: 13px;
}
.search-box input::placeholder {
  color: var(--qt-text-tertiary);
}

/* 失败提示 */
.tools-page__alert {
  margin-top: 12px;
}

/* ===== 3/4. 卡片网格：与首页同款 auto-fill minmax(240px, 1fr) ===== */
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
  margin-top: 16px;
}
/* 2027-01-01 分类切换动画：卡片淡入 + 上浮 8px，按 --switch-i 错峰 24ms（前 5 张封顶 96ms） */
.grid--switch :deep(.tool-card-wrap) {
  animation: tools-card-in 0.24s cubic-bezier(0.22, 0.61, 0.36, 1) backwards;
  animation-delay: calc(var(--switch-i, 0) * 24ms);
}
.empty--switch {
  animation: tools-card-in 0.22s cubic-bezier(0.22, 0.61, 0.36, 1) backwards;
}
@keyframes tools-title-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@keyframes tools-card-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
.tool-skeleton {
  padding: 14px 16px;
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-lg);
  background: var(--qt-bg-card);
}

/* ===== 5. 空态（与首页同款虚线框，外加清除筛选） ===== */
.empty {
  margin-top: 16px;
  padding: 36px 20px;
  text-align: center;
  font-size: 13px;
  color: var(--qt-text-secondary);
  border: 1px dashed var(--qt-border-strong);
  border-radius: var(--qt-radius-lg);
}
.empty__text {
  margin: 0;
}
.empty__btn {
  margin-top: 12px;
  padding: 5px 14px;
  border: 1px solid var(--qt-border-strong);
  border-radius: var(--qt-radius-pill);
  background: var(--qt-bg-card);
  color: var(--qt-text-primary);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}
.empty__btn:hover {
  border-color: var(--qt-primary);
  background: var(--qt-bg-subtle);
}
.empty__btn:focus-visible {
  outline: 2px solid var(--qt-primary);
  outline-offset: 2px;
}

/* ===== 响应式 ===== */
@media (max-width: 720px) {
  .controls {
    width: 100%;
    margin-left: 0;
  }
  .search-box {
    flex: 1 1 180px;
    width: auto;
    min-width: 0;
  }
}

/* 系统开启「减少动态效果」时不做切换动画 */
@media (prefers-reduced-motion: reduce) {
  .section-title__text,
  .grid--switch :deep(.tool-card-wrap),
  .empty--switch {
    animation: none !important;
  }
}
</style>
