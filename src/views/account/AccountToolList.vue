<!--
  AccountToolList.vue —— 个人中心工具列表
  用途：收藏 → 收藏的工具（mode=fav，GET /api/tool/web/tool-favorites）；
        历史 → 工具使用记录（mode=history，GET /api/tool/web/tool-history，按工具去重并显示使用次数）。
  布局：与视频列表同风格的单列卡片；左图标、中间名称/描述/元信息、右侧取消收藏星标（仅收藏模式）或箭头。
-->
<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import * as ElementPlusIcons from '@element-plus/icons-vue'
import { Clock, Right, Star, StarFilled } from '@element-plus/icons-vue'
import { getToolFavorites, getToolHistory } from '@/api/tool'
import { useToolFavorites } from '@/composables/useToolFavorites'
import AccountEmpty from './AccountEmpty.vue'

const props = defineProps({
  mode: { type: String, default: 'fav' }, // fav | history
  testId: { type: String, default: 'tool-list' },
  intro: { type: String, default: '' },
  badge: { type: String, default: '' },
  emptyTitle: { type: String, default: '暂无内容' },
  emptyDesc: { type: String, default: '' },
  linkTo: { type: String, default: '' },
  linkText: { type: String, default: '' }
})

const CATEGORY_TEXT = { text: '文本', encode: '编码', generate: '生成', security: '安全', dev: '开发', media: '媒体', video: '视频' }
const PAGE_SIZE = 24
const rows = ref([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')
let seq = 0

const { unfavorite, pendingId } = useToolFavorites()
const hasMore = computed(() => rows.value.length < total.value)
const stateIcon = computed(() => (props.mode === 'history' ? Clock : Star))

function iconComp(name) {
  return (name && ElementPlusIcons[name]) || null
}
function initialOf(name) {
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 1) : '•'
}
function isExternalRoute(route) {
  return !!route && (/^https?:\/\//i.test(route) || /\.html?(?:$|[?#])/i.test(route))
}
function categoryLabel(value) {
  return CATEGORY_TEXT[value] || value || ''
}
function formatMarked(value) {
  const text = String(value || '').replace('T', ' ').trim()
  return text ? text.slice(0, 16) : ''
}
function fetchPage(target, size) {
  return props.mode === 'history' ? getToolHistory(target, size, true) : getToolFavorites(target, size, true)
}

async function load(reset) {
  if (loading.value || loadingMore.value) return
  const target = reset ? 1 : page.value + 1
  const my = ++seq
  error.value = ''
  if (reset) loading.value = true
  else loadingMore.value = true
  try {
    const data = (await fetchPage(target, PAGE_SIZE)) || {}
    if (my !== seq) return
    const list = Array.isArray(data.rows) ? data.rows : []
    total.value = typeof data.total === 'number' ? data.total : list.length
    if (reset) {
      rows.value = list
      page.value = 1
    } else if (list.length === 0) {
      total.value = rows.value.length
    } else {
      const seen = new Set(rows.value.map((item) => Number(item.toolId)))
      rows.value = rows.value.concat(list.filter((item) => !seen.has(Number(item.toolId))))
      page.value = target
    }
  } catch (err) {
    if (my !== seq) return
    error.value = friendlyError(err)
  } finally {
    if (my === seq) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

function retry() {
  load(rows.value.length === 0)
}

// 静默请求失败时 request.js 不会统一改写文案：axios 的 Network Error / timeout 直接显示
// 对用户没有意义，这里统一成中文；其余业务错误（如 登录已过期，请重新登录）原样保留。
function friendlyError(err) {
  const msg = err && err.message ? String(err.message) : ''
  if (!msg || /network error/i.test(msg) || /timeout/i.test(msg)) return '加载失败，请稍后重试'
  return msg
}

async function removeFavorite(row) {
  const next = await unfavorite(row.toolId)
  if (next === false) {
    rows.value = rows.value.filter((item) => Number(item.toolId) !== Number(row.toolId))
    total.value = Math.max(0, total.value - 1)
  }
}

onMounted(() => load(true))
</script>

<template>
  <div class="tool-list-wrap" role="tabpanel" :data-testid="testId + '-panel'">
    <div v-if="intro || badge" class="acct-intro-row">
      <p class="acct-intro">{{ intro }}</p>
      <span v-if="badge" class="acct-soon">{{ badge }}</span>
    </div>

    <p v-if="loading" class="list-state" :data-testid="testId + '-loading'">正在加载…</p>

    <template v-else-if="rows.length">
      <ul class="tool-list" :data-testid="testId + '-list'">
        <li v-for="row in rows" :key="row.toolId" class="tool-item" :data-testid="testId + '-item'">
          <component
            :is="isExternalRoute(row.toolRoute) ? 'a' : RouterLink"
            class="tool-link"
            :href="isExternalRoute(row.toolRoute) ? row.toolRoute : undefined"
            :to="isExternalRoute(row.toolRoute) ? undefined : row.toolRoute"
            :data-testid="testId + '-link-' + row.toolId"
          >
            <span class="tool-icon" aria-hidden="true">
              <component :is="iconComp(row.icon)" v-if="iconComp(row.icon)" />
              <span v-else>{{ initialOf(row.toolName) }}</span>
            </span>
            <span class="tool-main">
              <span class="tool-name">{{ row.toolName || '未命名工具' }}</span>
              <span v-if="row.toolDesc" class="tool-desc">{{ row.toolDesc }}</span>
              <span class="tool-meta">
                <span v-if="row.category" class="acct-chip">{{ categoryLabel(row.category) }}</span>
                <template v-if="mode === 'history'">
                  <span v-if="row.usedAt">最近使用 {{ formatMarked(row.usedAt) }}</span>
                  <span>使用 {{ row.useCount || 1 }} 次</span>
                </template>
                <span v-else-if="row.markedAt">收藏于 {{ formatMarked(row.markedAt) }}</span>
              </span>
            </span>
          </component>
          <button
            v-if="mode === 'fav'"
            type="button"
            class="tool-star"
            :disabled="pendingId === Number(row.toolId)"
            :aria-label="'取消收藏 ' + (row.toolName || '')"
            title="取消收藏"
            :data-testid="testId + '-unfav-' + row.toolId"
            @click="removeFavorite(row)"
          >
            <el-icon :size="16"><StarFilled /></el-icon>
          </button>
          <el-icon v-else class="tool-arrow" :size="16"><Right /></el-icon>
        </li>
      </ul>
      <p v-if="error" class="acct-alert list-error" role="alert">
        {{ error }}
        <button type="button" class="acct-linkbtn" :data-testid="testId + '-retry'" @click="retry">重试</button>
      </p>
      <div v-if="hasMore" class="list-more">
        <el-button
          :loading="loadingMore"
          :disabled="loadingMore"
          :data-testid="testId + '-load-more'"
          @mousedown.prevent
          @click="load(false)"
        >
          加载更多（已加载 {{ rows.length }} / 共 {{ total }} 条）
        </el-button>
      </div>
    </template>

    <template v-else>
      <p v-if="error" class="acct-alert list-error" role="alert">
        {{ error }}
        <button type="button" class="acct-linkbtn" :data-testid="testId + '-retry'" @click="retry">重试</button>
      </p>
      <AccountEmpty
        v-else
        :icon="stateIcon"
        :title="emptyTitle"
        :desc="emptyDesc"
        :data-testid="testId + '-empty'"
      >
        <RouterLink v-if="linkTo" class="acct-empty__link" :to="linkTo">{{ linkText }}</RouterLink>
      </AccountEmpty>
    </template>
  </div>
</template>

<style scoped lang="scss">
@use '../account.scss';

.list-state {
  margin: 26px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--qt-text-secondary);
}
.tool-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}
.tool-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 14px 14px 16px;
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-md);
  background: var(--qt-bg-card);
  box-shadow: var(--qt-shadow-card);
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.tool-item:hover {
  border-color: var(--qt-border-strong);
  background: var(--qt-bg-hover);
}
.tool-link {
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  gap: 14px;
  min-width: 0;
  color: inherit;
  text-decoration: none;
  outline: none;
}
.tool-link:focus-visible {
  outline: 2px solid var(--qt-primary);
  outline-offset: 4px;
  border-radius: var(--qt-radius-sm);
}
.tool-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: var(--qt-bg-hover);
  color: var(--qt-primary);
  font-size: 18px;
  line-height: 1;
  font-weight: 600;
}
.tool-icon :deep(svg) {
  width: 20px;
  height: 20px;
}
.tool-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.tool-name {
  color: var(--qt-text-primary);
  font-size: 15px;
  line-height: 1.5;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.tool-link:hover .tool-name {
  color: var(--qt-primary);
}
.tool-desc {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  overflow: hidden;
  color: var(--qt-text-secondary);
  font-size: 13px;
  line-height: 1.5;
}
.tool-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
  color: var(--qt-text-secondary);
  font-size: 12px;
  line-height: 1.5;
}
.tool-star {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--qt-warning);
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.tool-star:hover:not(:disabled) {
  background: var(--qt-bg-card);
}
.tool-star:focus-visible {
  outline: 2px solid var(--qt-primary);
  outline-offset: 2px;
}
.tool-star:disabled {
  opacity: 0.5;
  cursor: default;
}
.tool-arrow {
  flex: 0 0 auto;
  margin-right: 2px;
  color: var(--qt-text-tertiary);
}
.list-error {
  margin-top: 16px;
}
.list-more {
  display: flex;
  justify-content: center;
  margin-top: 16px;
}
@media (max-width: 640px) {
  .tool-item {
    padding: 12px;
  }
  .tool-link {
    gap: 10px;
  }
  .tool-icon {
    flex-basis: 40px;
    width: 40px;
    height: 40px;
  }
  .tool-name {
    font-size: 14px;
  }
}
</style>
