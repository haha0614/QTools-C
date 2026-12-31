<!--
  ToolCard.vue —— 工具卡片（/tools 全部工具页的网格单元）
  样式与 Home.vue 的 v3 工具卡同一套（两行结构：图标 + 标题 / 单行描述，星标绝对定位右上）。
  刻意不 import Home，避免与首页耦合；两处若再改卡片请同步。
  点击：external 或静态页 / 外站地址整页跳转，其余走 vue-router；
        卡片本身是 <a :href> + @click.prevent，保留键盘可达与中键新标签打开。
  图标：Element Plus 图标组件 → 内联 <svg> → 名称首字，三级降级。
  主题：颜色一律取 --qt-* 变量，禁止硬编码颜色。
-->
<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import * as ElementPlusIcons from '@element-plus/icons-vue'
import { Star, StarFilled } from '@element-plus/icons-vue'
// 后端可用性：offline 时在线服务卡片禁用，离线工具卡片照常可点
import { useBackendHealth } from '@/composables/useBackendHealth'
import { useToolFavorites } from '@/composables/useToolFavorites'

// tool: { id, name, desc, route, icon, category, external, offline }
const props = defineProps({
  tool: {
    type: Object,
    required: true
  }
})

const router = useRouter()
const { isOffline: backendOffline } = useBackendHealth()
const { isFavorite, toggleFavorite, pendingId } = useToolFavorites()
const locked = computed(() => !props.tool.offline && backendOffline.value)
const LOCKED_HINT = '后端服务暂不可用'

// 非 Vue Router 管理的地址（外站 URL 或 *.html 静态页，如 public/curation）需要整页跳转
const isStaticRoute = (route) => !!route && (/^https?:\/\//i.test(route) || /\.html?(?:$|[?#])/i.test(route))

// 同名图标组件存在时才返回组件对象，否则返回 null（模板中配合 v-if，避免渲染空白占位）
const iconComp = (name) => (name && ElementPlusIcons[name]) || null

// 后端也可能下发一段内联 SVG：仅接受以 <svg 开头的字符串，其余一律走文字兜底
const isSvgIcon = (icon) => typeof icon === 'string' && /^\s*<svg[\s>]/i.test(icon)

// 文字兜底：取工具名首字
const initialOf = (name) => (typeof name === 'string' && name.trim() ? name.trim().slice(0, 1) : '•')

// 最近使用：与首页共用同一个 localStorage 键与数据结构（首页已不展示最近使用，保留写入供后续恢复）
const RECENT_KEY = 'qtools:recent-tools'
const RECENT_MAX = 6

const rememberTool = () => {
  const { id, name, route } = props.tool
  if (!route) return
  try {
    const prev = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    const list = Array.isArray(prev) ? prev : []
    // 按路由去重、最新在前、最多 6 条
    const next = [{ id, toolName: name, toolRoute: route }]
      .concat(list.filter((item) => item && item.toolRoute !== route))
      .slice(0, RECENT_MAX)
    localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch (err) {
    // 隐私模式或存储被禁：静默失败，不影响跳转
  }
}

// 整卡点击：静态页 / 外站整页跳转，其余交给 vue-router；锁住的在线服务点了不动
const go = () => {
  if (locked.value) return
  const { route, external } = props.tool
  if (!route) return
  rememberTool()
  if (external || isStaticRoute(route)) window.location.href = route
  else router.push(route)
}
</script>

<template>
  <div class="tool-card-wrap">
    <a
      class="tool-card"
      :class="{ 'is-locked': locked }"
      :href="locked ? undefined : tool.route || '#'"
      :aria-disabled="locked ? 'true' : undefined"
      :title="locked ? LOCKED_HINT : undefined"
      :data-offline="tool.offline ? '1' : '0'"
      @click.prevent="go"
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
</template>

<style scoped lang="scss">
/* 工具卡 v3（与 Home.vue 同一套）：紧凑两行——上行 图标 + 标题（星标绝对定位右上），下行整行描述；描述单行省略 */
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
</style>
