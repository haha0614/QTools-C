<!--
  AccountVideoList.vue —— 个人中心视频列表（每日大赛内容）
  用途：收藏 → 收藏的视频（kind=fav）；历史 → 视频观看记录（kind=seen）。
  数据：GET /api/tool/web/user-items?source=mrds&kind=fav|seen&page=&size=24（登录 Bearer 或设备键，由请求封装带身份头）。
  布局：与参考站收藏列表一致——左封面、右标题、标签 + 时间；24 条一页，可「加载更多」。
-->
<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { Clock, Star } from '@element-plus/icons-vue'
import { fetchUserItems } from '@/utils/webUserItem'
import AccountEmpty from './AccountEmpty.vue'

const props = defineProps({
  kind: { type: String, default: 'fav' },
  testId: { type: String, default: 'video-list' },
  intro: { type: String, default: '' },
  badge: { type: String, default: '' },
  timeLabel: { type: String, default: '收藏于' },
  emptyTitle: { type: String, default: '暂无内容' },
  emptyDesc: { type: String, default: '' },
  linkTo: { type: String, default: '' },
  linkText: { type: String, default: '' }
})

const PAGE_SIZE = 24
const rows = ref([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')
let seq = 0

const hasMore = computed(() => rows.value.length < total.value)
const stateIcon = computed(() => (props.kind === 'seen' ? Clock : Star))

function formatMarked(value) {
  const text = String(value || '').replace('T', ' ').trim()
  return text ? text.slice(0, 16) : ''
}

async function load(reset) {
  if (loading.value || loadingMore.value) return
  const target = reset ? 1 : page.value + 1
  const my = ++seq
  error.value = ''
  if (reset) loading.value = true
  else loadingMore.value = true
  try {
    const data = (await fetchUserItems(props.kind, target, PAGE_SIZE, { source: 'mrds' })) || {}
    if (my !== seq) return
    const list = Array.isArray(data.rows) ? data.rows : []
    total.value = typeof data.total === 'number' ? data.total : list.length
    if (reset) {
      rows.value = list
      page.value = 1
    } else if (list.length === 0) {
      // 后端已无更多：以当前已加载条数为准，避免按钮停在「还有更多」
      total.value = rows.value.length
    } else {
      const seen = new Set(rows.value.map((item) => item.id))
      rows.value = rows.value.concat(list.filter((item) => !seen.has(item.id)))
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

onMounted(() => load(true))
</script>

<template>
  <div class="video-list-wrap" role="tabpanel" :data-testid="testId + '-panel'">
    <div v-if="intro || badge" class="acct-intro-row">
      <p class="acct-intro">{{ intro }}</p>
      <span v-if="badge" class="acct-soon">{{ badge }}</span>
    </div>

    <p v-if="loading" class="list-state" :data-testid="testId + '-loading'">正在加载…</p>

    <template v-else-if="rows.length">
      <ul class="video-list" :data-testid="testId + '-list'">
        <li v-for="row in rows" :key="row.id" class="video-item" :data-testid="testId + '-item'">
          <RouterLink class="video-cover" :to="'/tool/mrds/post/' + row.id" tabindex="-1" aria-hidden="true">
            <img v-if="row.cover" :src="row.cover" alt="" loading="lazy" @error="row.cover = ''" />
            <el-icon v-else :size="22"><Star /></el-icon>
          </RouterLink>
          <div class="video-main">
            <RouterLink class="video-title" :to="'/tool/mrds/post/' + row.id">{{ row.title || '未命名内容' }}</RouterLink>
            <div class="video-meta">
              <span v-if="row.category" class="acct-chip">{{ row.category }}</span>
              <span v-if="row.markedAt">{{ timeLabel }} {{ formatMarked(row.markedAt) }}</span>
            </div>
          </div>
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
.video-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
}
.video-item {
  display: flex;
  align-items: stretch;
  gap: 14px;
  padding: 12px;
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-md);
  background: var(--qt-bg-card);
  box-shadow: var(--qt-shadow-card);
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.video-item:hover {
  border-color: var(--qt-border-strong);
  background: var(--qt-bg-hover);
}
.video-cover {
  display: grid;
  place-items: center;
  flex: 0 0 132px;
  height: 88px;
  border-radius: var(--qt-radius-sm);
  overflow: hidden;
  background: var(--qt-bg-hover);
  color: var(--qt-text-tertiary);
  text-decoration: none;
}
.video-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.video-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
}
.video-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  color: var(--qt-text-primary);
  font-size: 15px;
  line-height: 1.5;
  font-weight: 500;
  text-decoration: none;
  overflow-wrap: anywhere;
}
.video-title:hover {
  color: var(--qt-primary);
}
.video-title:focus-visible {
  outline: 2px solid var(--qt-primary);
  outline-offset: 2px;
  border-radius: var(--qt-radius-xs);
}
.video-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: auto;
  padding-top: 8px;
  color: var(--qt-text-secondary);
  font-size: 12px;
  line-height: 1.5;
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
  .video-item {
    gap: 12px;
    padding: 10px;
  }
  .video-cover {
    flex-basis: 104px;
    height: 72px;
  }
  .video-title {
    font-size: 14px;
  }
}
</style>
