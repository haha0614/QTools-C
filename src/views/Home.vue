<!--
  Home.vue —— 首页（工具索引）
  结构：Hero（左标题 + 右搜索）→ 工具索引（标题 + 计数、分类 chips、单一卡片网格）→ 页内页脚
  设计：QTools-C/DESIGN.md v2（纯中性 × 黑白；首页不再展示离线/在线分组、徽标、三步指引与特性胶囊）。
  数据：onMounted 调 @/api/toolInfo/list（getToolList）；失败时提示并回退 FALLBACK_TOOLS。
  排序：在线工具（offline:false）排前，离线工具随后；offline 字段只留在数据层。
  主题：颜色一律取自全局 CSS 变量（--qt-*），暗色模式由 html.dark 覆盖变量自动生效。
-->
<script setup>
// ========== 依赖引入 ==========
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { getToolList } from '@/api/tool.js' // GET /toolInfo/list，返回工具数组
import { APP_INFO } from '@/utils/constants' // 站点信息常量（名称、版权等）
import * as ElementPlusIcons from '@element-plus/icons-vue' // 按名字动态取图标组件
import { Star, StarFilled } from '@element-plus/icons-vue'
import BrandMark from '@/components/BrandMark.vue' // 品牌图形（与左栏 / 顶栏同源），hero 标题前那一枚
import { isOfflineTool } from '@/utils/serviceCatalog'
import { useBackendHealth } from '@/composables/useBackendHealth'
import { useToolFavorites } from '@/composables/useToolFavorites'
import { shortToolDesc } from '@/utils/toolCopy' // 首页与全部工具页共用的短描述

// ========== 常量 ==========
// 分类 chips：key 与 normalizeTool 计算出的 category 对应
const CATEGORIES = [
  { key: 'all', label: '全部' },
  { key: 'text', label: '文本' },
  { key: 'encode', label: '编码' },
  { key: 'generate', label: '生成' },
  { key: 'security', label: '安全' },
  { key: 'dev', label: '开发' },
  { key: 'media', label: '媒体' }
]

// 搜索面板的快捷试搜
const QUICK_SEARCHES = [
  { label: 'JSON 格式化', q: 'JSON' },
  { label: '时间戳', q: '时间戳' },
  { label: '正则', q: '正则' },
  { label: '密码', q: '密码' }
]

// 展示用的短描述见 @/utils/toolCopy（首页 / 全部工具页共用一份）。
// 后端分类别名 → 首页 chips 的 key（每日大赛后端给的是 video，首页归到 媒体）
const CATEGORY_ALIAS = { video: 'media' }

// 后端旧数据没有分类字段时按工具 id 兜底映射
const CATEGORY_BY_ID = { 1: 'text', 2: 'text', 3: 'security', 5: 'encode', 6: 'encode', 7: 'dev', 8: 'dev', 9: 'media', 10: 'media' }

// 内置兜底数据：接口不可用时使用，id 与后端 tool_info 对齐以便沿用 id → 分类映射
const FALLBACK_TOOLS = [
  { id: 1, toolName: 'JSON格式化工具', toolDesc: 'JSON格式化、压缩、语法校验', toolRoute: '/tool/json', icon: 'Document', category: 'text', sort: 1 },
  { id: 2, toolName: '文本字数统计', toolDesc: '统计汉字、字符、行数，可清除空格', toolRoute: '/tool/text-count', icon: 'EditPen', category: 'text', sort: 2 },
  { id: 3, toolName: '随机密码生成', toolDesc: '自定义长度，支持大小写数字符号', toolRoute: '/tool/pwd-gen', icon: 'Key', category: 'security', sort: 3 },
  { id: 5, toolName: '时间戳转换', toolDesc: 'Unix 时间戳与日期双向转换', toolRoute: '/tool/timestamp', icon: 'Clock', category: 'encode', sort: 5 },
  { id: 6, toolName: 'Base64 / URL 编解码', toolDesc: 'Base64、URL、HTML 实体互转', toolRoute: '/tool/codec', icon: 'Switch', category: 'encode', sort: 6 },
  { id: 7, toolName: '正则测试', toolDesc: '实时匹配高亮、捕获组与替换预览', toolRoute: '/tool/regex', icon: 'Search', category: 'dev', sort: 7 },
  { id: 8, toolName: 'Cron 表达式解析', toolDesc: '看懂 5 字段 cron 与执行时间', toolRoute: '/tool/cron', icon: 'Timer', category: 'dev', sort: 8 },
  { id: 9, toolName: '抖音去水印', toolDesc: '粘贴抖音链接，取回无水印原片', toolRoute: '/tool/watermark', icon: 'Download', category: 'media', sort: 9 },
  { id: 10, toolName: '每日大赛', toolDesc: '去广告，按分类与标签浏览内容', toolRoute: '/tool/mrds', icon: 'VideoPlay', category: 'media', sort: 10 }
]

// ========== 响应式状态 ==========
const router = useRouter()
// 后端可用性单例：offline 时在线服务的卡片要点不动，离线工具的卡片照常能进
const { isOffline: backendOffline } = useBackendHealth()
const { isFavorite, toggleFavorite, pendingId, loadToolFavorites } = useToolFavorites()
const toolList = ref([]) // 归一化后的卡片列表：{ id, name, desc, route, icon, sort, external, category, offline }
const loading = ref(true) // 加载中：渲染骨架占位
const loadError = ref(false) // 加载失败：渲染提示条
const keyword = ref('') // 搜索关键词
const category = ref('all') // 当前分类
const searchInput = ref(null) // 搜索输入框（/ 聚焦、Esc 清空、快捷词聚焦用）

// ========== 字段映射 ==========
// 非 Vue Router 管理的地址（外站 URL 或 *.html 静态页）需要整页跳转
const isStaticRoute = (route) => !!route && (/^https?:\/\//i.test(route) || /\.html?(?:$|[?#])/i.test(route))

// 分类来源：优先用后端字段（video 归到 media）；否则按 id 映射
const resolveCategory = (item) => {
  if (item.category) return CATEGORY_ALIAS[item.category] || item.category
  const byId = CATEGORY_BY_ID[item.id]
  if (byId) return byId
  return 'other'
}

// 把后台字段映射成视图字段，模板里不再直接依赖接口字段名
const normalizeTool = (item) => ({
  id: item.id,
  name: item.toolName,
  desc: shortToolDesc(item.toolRoute, item.toolDesc),
  route: item.toolRoute,
  icon: item.icon,
  sort: item.sort,
  // 后台显式标了 external，或 route 本身就是静态页 / 外站地址
  external: !!item.external || isStaticRoute(item.toolRoute),
  category: resolveCategory(item),
  // 离线可用 = 路由命中前端白名单（纯浏览器运算，后端挂掉也能用）；仅用于排序与锁定判断，不在界面展示
  offline: isOfflineTool({ route: item.toolRoute })
})

// 接口数据即完整列表（按 sort 升序）
const normalizeList = (list) =>
  list
    .map(normalizeTool)
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))

// ========== 图标解析 ==========
// 同名图标组件存在时才返回组件对象，否则返回 null（模板中配合 v-if，避免渲染空白占位）
const iconComp = (name) => (name && ElementPlusIcons[name]) || null

// 后端也可能下发一段内联 SVG：仅接受以 <svg 开头的字符串，其余一律走文字兜底
const isSvgIcon = (icon) => typeof icon === 'string' && /^\s*<svg[\s>]/i.test(icon)

// 文字兜底：取工具名首字
const initialOf = (name) => (typeof name === 'string' && name.trim() ? name.trim().slice(0, 1) : '•')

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
    // 失败路径：记录错误 → 展示提示条 → 回退内置兜底数据，首页保持可用
    console.error('[Home] 工具列表加载失败：', err)
    loadError.value = true
    toolList.value = normalizeList(FALLBACK_TOOLS)
  } finally {
    loading.value = false
  }
}

// ========== 过滤与排序 ==========
// 本地过滤：分类 + 关键词（匹配名称 / 描述 / 路由）
const filteredTools = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return toolList.value.filter((tool) => {
    if (category.value !== 'all' && tool.category !== category.value) return false
    if (!kw) return true
    return [tool.name, tool.desc, tool.route].some(
      (field) => typeof field === 'string' && field.toLowerCase().includes(kw)
    )
  })
})

// 在线工具（offline:false）排前，离线工具随后；组内保持原顺序（Array.sort 稳定）
const sortedTools = computed(() =>
  [...filteredTools.value].sort((a, b) => Number(a.offline) - Number(b.offline))
)

// 搜索面板右上角：全部工具数（不随过滤变化）
const totalCountText = computed(() => toolList.value.length + ' 个工具')

// ========== 交互 ==========
// 在线服务 + 后端 offline：卡片禁用（离线工具永远不锁）
const isToolLocked = (tool) => Boolean(tool) && !tool.offline && backendOffline.value
// 禁用态的统一提示（与侧栏、占位页同一句话）
const LOCKED_HINT = '后端服务暂不可用'

// 点击卡片：external 或静态页整页跳转，其余走 vue-router
const goTool = (tool) => {
  if (!tool || !tool.route) return
  // 锁住的在线服务：点了也不动，说明由 title 给出
  if (isToolLocked(tool)) return
  if (tool.external || isStaticRoute(tool.route)) window.location.href = tool.route
  else router.push(tool.route)
}

// 快捷试搜：写入关键词并聚焦输入框
const applyQuick = (q) => {
  keyword.value = q
  if (searchInput.value) searchInput.value.focus()
}

// 全局快捷键：/ 聚焦搜索，Esc 清空并失焦
const onGlobalKeydown = (e) => {
  const tag = (document.activeElement && document.activeElement.tagName) || ''
  if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
    e.preventDefault()
    if (searchInput.value) searchInput.value.focus()
    return
  }
  if (e.key === 'Escape' && document.activeElement === searchInput.value) {
    keyword.value = ''
    if (searchInput.value) searchInput.value.blur()
  }
}

// 首次挂载：拉工具列表 + 收藏态；绑定快捷键；卸载时解绑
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
  <div class="home-page">
    <!-- ===== 1. Hero：左标题 + 右搜索（产品优先） ===== -->
    <section class="hero" aria-labelledby="heroTitle">
      <div class="hero-copy">
        <h1 id="heroTitle" class="display">
          <BrandMark class="display-mark" :size="40" :stroke-width="2" />
          <span>{{ APP_INFO.name }}</span>
        </h1>
      </div>

      <div class="hero-search" role="search">
        <div class="search-label">
          <span>想做什么？</span>
          <span class="search-meta">{{ totalCountText }}</span>
        </div>
        <label class="search-box">
          <el-icon :size="18"><Search /></el-icon>
          <input
            ref="searchInput"
            v-model="keyword"
            type="text"
            placeholder="搜索工具名称或用途…"
            autocomplete="off"
            aria-label="搜索工具名称或用途"
          />
          <kbd>/</kbd>
        </label>
        <div class="quick">
          <button v-for="q in QUICK_SEARCHES" :key="q.q" type="button" @click="applyQuick(q.q)">
            {{ q.label }}
          </button>
        </div>
      </div>
    </section>

    <!-- ===== 2. 工具索引 ===== -->
    <section id="tools" class="tools" aria-labelledby="toolsTitle">
      <div class="section-head">
        <div class="section-title">
          <h2 id="toolsTitle">工具索引</h2>
          <span class="count">{{ sortedTools.length }} 个工具</span>
        </div>
        <div class="chips" role="tablist" aria-label="工具分类">
          <button
            v-for="item in CATEGORIES"
            :key="item.key"
            type="button"
            class="chip"
            :class="{ 'is-active': category === item.key }"
            role="tab"
            :aria-selected="category === item.key ? 'true' : 'false'"
            @click="category = item.key"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <!-- 接口失败提示：下方仍渲染兜底数据；后端整体 offline 时不重复刷这条（顶部提示条已说明） -->
      <el-alert
        v-if="loadError && !backendOffline"
        class="tools__alert"
        type="warning"
        title="工具加载失败，已展示默认入口"
        :closable="false"
        show-icon
      />

      <!-- 加载中：骨架占位 -->
      <div v-if="loading" class="grid">
        <el-skeleton v-for="n in 4" :key="n" class="tool-skeleton" :rows="2" animated />
      </div>

      <!-- 单一网格：在线工具排前；不再区分离线 / 在线分组 -->
      <div v-else-if="sortedTools.length" class="grid">
        <div v-for="tool in sortedTools" :key="tool.id" class="tool-card-wrap">
          <a
            class="tool-card"
            :class="{ 'is-locked': isToolLocked(tool) }"
            :href="isToolLocked(tool) ? undefined : tool.route || '#'"
            :aria-disabled="isToolLocked(tool) ? 'true' : undefined"
            :title="isToolLocked(tool) ? LOCKED_HINT : undefined"
            :data-offline="tool.offline ? '1' : '0'"
            @click.prevent="goTool(tool)"
          >
            <div class="card-head">
              <span class="icon-tile">
                <el-icon v-if="iconComp(tool.icon)" :size="20"><component :is="iconComp(tool.icon)" /></el-icon>
                <span v-else-if="isSvgIcon(tool.icon)" class="tool-card__svg" v-html="tool.icon"></span>
                <span v-else class="tool-card__initial">{{ initialOf(tool.name) }}</span>
              </span>
              <h4>{{ tool.name }}</h4>
            </div>
            <p class="desc">{{ tool.desc || '暂无描述' }}</p>
          </a>
          <button
            type="button"
            class="star"
            :class="{ 'is-fav': isFavorite(tool.id) }"
            :aria-pressed="isFavorite(tool.id)"
            :aria-label="(isFavorite(tool.id) ? '取消收藏 ' : '收藏 ') + tool.name"
            :title="isFavorite(tool.id) ? '取消收藏' : '收藏'"
            :disabled="pendingId === Number(tool.id)"
            :data-testid="'tool-fav-' + tool.id"
            @click.stop="toggleFavorite(tool)"
          >
            <el-icon :size="17"><StarFilled v-if="isFavorite(tool.id)" /><Star v-else /></el-icon>
          </button>
        </div>
      </div>

      <!-- 无匹配：空态 -->
      <div v-else class="empty">没有找到匹配的工具，换个关键词，或切回「全部」分类。</div>
    </section>

    <!-- ===== 3. 页内页脚 ===== -->
    <footer class="page-foot">
      <span>{{ APP_INFO.copyright }}</span>
      <a
        v-if="APP_INFO.github"
        class="page-foot__link"
        :href="APP_INFO.github"
        target="_blank"
        rel="noopener noreferrer"
      >GitHub ↗</a>
    </footer>
  </div>
</template>

<style scoped lang="scss">
/* 布局：AppShell 的 .qt-shell__main 已给左右留白（--qt-shell-pad）与上 16 下 16；
   这里补上 8 / 36 后，实际留白 = 上 24、下 52、左右 clamp(20px,2.2vw,40px)，与预览一致。
   宽屏封顶 1400px（1920 视口下内容宽 1400，居中）。 */
.home-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1400px;
  margin: 0 auto;
  padding-top: 8px;
  padding-bottom: 36px;
  color: var(--qt-text-primary);
}

/* ===== Hero ===== */
.hero {
  position: relative;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 440px);
  gap: 28px;
  align-items: center;
  padding: 26px 30px;
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-xl);
  background: radial-gradient(120% 170% at 0% 0%, var(--qt-primary-soft) 0%, transparent 54%),
    var(--qt-bg-card);
  box-shadow: var(--qt-shadow-card);
}
.display {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  font-family: var(--qt-font-display);
  font-size: 46px;
  font-weight: 400;
  line-height: 1.1;
  letter-spacing: 1px;
}
.display-mark {
  flex: none;
  width: 40px;
  height: 40px;
  color: var(--qt-primary);
}
.hero-search {
  padding: 15px 16px 13px;
  border-radius: var(--qt-radius-lg);
  background: var(--qt-bg-subtle);
  border: 1px solid var(--qt-border);
}
.search-label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--qt-text-secondary);
}
.search-meta {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--qt-text-tertiary);
  white-space: nowrap;
}
.search-box {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 46px;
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
  font-size: 14px;
}
.search-box input::placeholder {
  color: var(--qt-text-tertiary);
}
.search-box kbd {
  flex: none;
  font-family: var(--qt-font-sans);
  font-size: 11px;
  line-height: 1;
  color: var(--qt-text-tertiary);
  padding: 4px 7px;
  border: 1px solid var(--qt-border-strong);
  border-radius: 6px;
  background: var(--qt-bg-subtle);
}
.quick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  font-size: 12px;
  color: var(--qt-text-tertiary);
}
.quick button {
  padding: 3px 10px;
  border-radius: var(--qt-radius-pill);
  border: 1px solid var(--qt-border);
  background: transparent;
  color: var(--qt-text-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease, background-color 0.16s ease;
}
.quick button:hover {
  border-color: var(--qt-border-strong);
  color: var(--qt-text-primary);
  background: var(--qt-bg-card);
}

/* ===== 工具索引 ===== */
.tools {
  margin-top: 24px;
}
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
.section-title h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.01em;
}
.count {
  font-size: 12.5px;
  color: var(--qt-text-tertiary);
  font-variant-numeric: tabular-nums;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  height: 32px;
  padding: 0 14px;
  border-radius: var(--qt-radius-pill);
  background: var(--qt-bg-card);
  border: 1px solid var(--qt-border);
  color: var(--qt-text-secondary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}
.chip:hover {
  color: var(--qt-text-primary);
  border-color: var(--qt-border-strong);
}
.chip.is-active {
  background: var(--qt-text-primary);
  border-color: transparent;
  color: var(--qt-bg-page);
  font-weight: 600;
}

/* 工具卡 v3：紧凑两行——上行 图标 + 标题（星标绝对定位在右上），下行整行描述；描述强制单行省略 */
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
  margin-top: 16px;
}
.tools__alert {
  margin-top: 12px;
}
.tool-card-wrap {
  position: relative;
  display: flex;
  min-width: 0;
}
.tool-card {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: center;
  padding: 14px 16px;
  background: var(--qt-bg-card);
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-lg);
  color: inherit;
  text-decoration: none;
  cursor: pointer;
  transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1), border-color 0.18s ease,
    background-color 0.18s ease, box-shadow 0.18s ease;
}
.tool-card:hover {
  transform: translateY(-2px);
  border-color: var(--qt-border-strong);
  background: var(--qt-bg-card-hover);
  box-shadow: var(--qt-shadow-card-hover);
}
.tool-card:hover h4 {
  color: var(--qt-primary);
}
.tool-card.is-locked {
  cursor: not-allowed;
}
.tool-card.is-locked:hover {
  transform: none;
  border-color: var(--qt-border);
  background: var(--qt-bg-card);
  box-shadow: none;
}
.tool-card.is-locked .icon-tile {
  background: var(--qt-bg-subtle);
  color: var(--qt-text-tertiary);
}
.tool-card.is-locked h4,
.tool-card.is-locked .desc {
  color: var(--qt-text-tertiary);
}
.card-head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.icon-tile {
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 10px;
  display: grid;
  place-items: center;
  background: var(--qt-primary-soft);
  color: var(--qt-primary);
}
.icon-tile :deep(svg) {
  width: 20px;
  height: 20px;
}
.tool-card__svg {
  display: inline-flex;
}
.tool-card__initial {
  font-size: 14px;
  font-weight: 600;
  line-height: 1;
}
.tool-card h4 {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  /* 给右上角绝对定位的星标让位：星标占右侧 12 + 28px，卡片内边距 16px → 标题右侧让出 24px */
  padding-right: 24px;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
  overflow-wrap: anywhere;
  text-wrap: balance;
  transition: color 0.16s ease;
}
.tool-card .desc {
  margin: 8px 0 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--qt-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.star {
  position: absolute;
  top: 18px;
  right: 12px;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: var(--qt-radius-sm);
  background: transparent;
  color: var(--qt-text-tertiary);
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease;
}
.star :deep(svg) {
  width: 17px;
  height: 17px;
}
.star:hover {
  color: var(--qt-text-primary);
  background: var(--qt-bg-subtle);
}
.star.is-fav {
  color: var(--qt-star);
}
.star.is-fav :deep(svg) {
  fill: var(--qt-star);
  stroke: var(--qt-star);
}
.star:disabled {
  cursor: default;
  opacity: 0.6;
}
.tool-skeleton {
  padding: 14px 16px;
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-lg);
  background: var(--qt-bg-card);
}
.empty {
  margin-top: 16px;
  padding: 36px 20px;
  text-align: center;
  font-size: 13px;
  color: var(--qt-text-secondary);
  border: 1px dashed var(--qt-border-strong);
  border-radius: var(--qt-radius-lg);
}

/* ===== 页脚 ===== */
.page-foot {
  margin-top: 32px;
  padding-top: 18px;
  border-top: 1px solid var(--qt-border);
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  font-size: 12px;
  color: var(--qt-text-tertiary);
}
.page-foot__link {
  color: inherit;
  text-decoration: none;
}
.page-foot__link:hover {
  color: var(--qt-text-primary);
}

/* ===== 响应式 ===== */
@media (max-width: 1120px) {
  .hero {
    grid-template-columns: 1fr;
    gap: 20px;
    padding: 24px;
  }
}
@media (max-width: 720px) {
  .hero {
    padding: 20px 18px;
  }
  .display {
    font-size: 38px;
  }
}
</style>
