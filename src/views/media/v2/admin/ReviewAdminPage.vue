<script setup>
/**
 * 内容审核（v2 管理端第 5 页）
 *
 * 合同见 doc/媒体库v2-合同.md §5。范围：
 *  - 相册 / 视频两个队列：按状态（待审/通过/驳回/全部）+ 关键词 + 分页
 *  - 批量通过 / 驳回 / 重置待审；相册另有「通过并采纳」（review_state=approved + confirmed=1）
 * 暂未接：照片级审核（/review/photos）、评分审核（/review/rating/*）、入站 suggest 口径切换。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  adminErrorStatus,
  adminErrorText,
  normalizePage,
  reviewInboundApprove,
  reviewList,
  reviewSetState,
  reviewSummary
} from '../../../../composables/useMediaAdminApi'
import { thumbUrlFromRel } from '../../../../composables/useMediaApi'

const STATES = [
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已驳回' },
  { value: 'all', label: '全部状态' }
]
const STATE_LABEL = { pending: '待审核', approved: '已通过', rejected: '已驳回' }
const RATING_LABEL = { general: '大众级', guidance: '家长指导级', restricted: '限制级' }

const activeTab = ref('album')
const state = ref('pending')
const keyword = ref('')
const page = ref(1)
const size = ref(20)
const total = ref(0)
const rows = ref([])
const loading = ref(false)
const error = ref('')
const selected = ref([])
const busy = ref(false)
const summary = ref(null)

const allChecked = computed(() => rows.value.length > 0 && selected.value.length === rows.value.length)
const someChecked = computed(() => selected.value.length > 0 && !allChecked.value)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / size.value)))
const pendingCount = computed(() => {
  const s = summary.value
  if (!s) return 0
  return (s.album && s.album.pending) || 0
})
const videoPending = computed(() => {
  const s = summary.value
  if (!s) return 0
  return (s.video && s.video.pending) || 0
})

function errText(e, fallback) {
  if (adminErrorStatus(e) === 401) return '站长登录已失效，请重新登录后再打开管理后台。'
  return adminErrorText(e, fallback)
}

async function loadSummary() {
  try {
    summary.value = await reviewSummary()
  } catch (e) {
    summary.value = null
  }
}

async function loadRows() {
  loading.value = true
  error.value = ''
  try {
    const params = { type: activeTab.value, state: state.value, page: page.value, size: size.value }
    if (keyword.value) params.keyword = keyword.value
    const data = normalizePage(await reviewList(params))
    rows.value = data.rows
    total.value = data.total
    const ids = new Set(data.rows.map((r) => r.id))
    selected.value = selected.value.filter((id) => ids.has(id))
  } catch (e) {
    rows.value = []
    total.value = 0
    error.value = errText(e, '审核队列加载失败')
  } finally {
    loading.value = false
  }
}

function switchTab(name) {
  if (activeTab.value === name) return
  activeTab.value = name
  page.value = 1
  selected.value = []
  loadRows()
}

function search() {
  page.value = 1
  loadRows()
}

function goPage(p) {
  if (p < 1 || p > pageCount.value || p === page.value) return
  page.value = p
  selected.value = []
  loadRows()
}

function toggleAll() {
  selected.value = allChecked.value ? [] : rows.value.map((r) => r.id)
}

function toggleOne(id) {
  selected.value = selected.value.includes(id)
    ? selected.value.filter((x) => x !== id)
    : selected.value.concat(id)
}

async function setState(target) {
  if (!selected.value.length) return
  busy.value = true
  error.value = ''
  try {
    const data = await reviewSetState(activeTab.value, selected.value.slice(), target)
    ElMessage.success('已标记为「' + (STATE_LABEL[target] || target) + '」' + (data.updated != null ? ' ' + data.updated + ' 条' : ''))
    selected.value = []
    loadRows()
    loadSummary()
  } catch (e) {
    error.value = errText(e, '改审核状态失败')
  } finally {
    busy.value = false
  }
}

async function inboundApprove() {
  if (!selected.value.length) return
  busy.value = true
  error.value = ''
  try {
    const data = await reviewInboundApprove(selected.value.slice())
    ElMessage.success('已通过并采纳 ' + (data.approved != null ? data.approved : selected.value.length) + ' 本')
    selected.value = []
    loadRows()
    loadSummary()
  } catch (e) {
    error.value = errText(e, '通过并采纳失败')
  } finally {
    busy.value = false
  }
}

function coverUrl(row) {
  const rel = activeTab.value === 'album' ? row.cover : row.poster
  return rel ? thumbUrlFromRel(rel) : ''
}

function stateClass(v) {
  if (v === 'approved') return 'is-ok'
  if (v === 'rejected') return 'is-bad'
  return 'is-wait'
}

function fmtSize(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(2) + ' GB'
  if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(1) + ' MB'
  if (n >= 1024) return Math.round(n / 1024) + ' KB'
  return n + ' B'
}

function fmtDur(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return m + ':' + String(r).padStart(2, '0')
}

onMounted(() => {
  loadRows()
  loadSummary()
})
</script>

<template>
  <section class="adm-page">
    <header class="adm-head">
      <div>
        <h1 class="adm-title">内容审核</h1>
        <p class="adm-sub">
          当前队列 {{ total }} 条 · 待审：相册 {{ pendingCount }} / 视频 {{ videoPending }}
        </p>
      </div>
      <div class="adm-head-actions">
        <button class="adm-btn" :disabled="loading" @click="loadRows(); loadSummary()">刷新</button>
      </div>
    </header>

    <div class="adm-tabs" role="tablist">
      <button
        class="adm-tab"
        role="tab"
        :class="{ 'is-on': activeTab === 'album' }"
        :aria-selected="activeTab === 'album'"
        @click="switchTab('album')"
      >
        相册 <span v-if="pendingCount" class="adm-tab-num">{{ pendingCount }}</span>
      </button>
      <button
        class="adm-tab"
        role="tab"
        :class="{ 'is-on': activeTab === 'video' }"
        :aria-selected="activeTab === 'video'"
        @click="switchTab('video')"
      >
        视频 <span v-if="videoPending" class="adm-tab-num">{{ videoPending }}</span>
      </button>
    </div>

    <section class="adm-card">
      <div class="adm-toolbar">
        <select v-model="state" class="adm-select" @change="search">
          <option v-for="s in STATES" :key="s.value" :value="s.value">{{ s.label }}</option>
        </select>
        <input
          v-model.trim="keyword"
          class="adm-input adm-input--grow"
          type="search"
          placeholder="标题 / 目录"
          @keyup.enter="search"
        />
        <button class="adm-btn" @click="search">搜索</button>
      </div>

      <div v-if="selected.length" class="adm-batch">
        <span class="adm-batch-num">已选 {{ selected.length }} 条</span>
        <button class="adm-btn" :disabled="busy" @click="setState('approved')">通过</button>
        <button class="adm-btn adm-btn--danger" :disabled="busy" @click="setState('rejected')">驳回</button>
        <button class="adm-btn" :disabled="busy" @click="setState('pending')">重置待审</button>
        <button
          v-if="activeTab === 'album'"
          class="adm-btn adm-btn--primary"
          :disabled="busy"
          @click="inboundApprove"
        >
          通过并采纳
        </button>
        <button class="adm-btn" :disabled="busy" @click="selected = []">取消选择</button>
      </div>

      <p v-if="error" class="adm-error">{{ error }}</p>

      <div class="adm-table" :class="activeTab === 'album' ? 'adm-table--album' : 'adm-table--video'">
        <div class="adm-thead">
          <div class="adm-check-cell">
            <input
              type="checkbox"
              :checked="allChecked"
              :indeterminate.prop="someChecked"
              aria-label="全选"
              @change="toggleAll"
            />
          </div>
          <div>{{ activeTab === 'album' ? '相册' : '视频' }}</div>
          <div v-if="activeTab === 'album'">张数 / 大小</div>
          <div v-else>时长 / 大小</div>
          <div>分级</div>
          <div>状态</div>
          <div class="adm-right">操作</div>
        </div>

        <div v-if="loading" class="adm-placeholder">加载中…</div>
        <div v-else-if="!rows.length" class="adm-placeholder">这个队列是空的</div>
        <div v-for="row in rows" v-else :key="row.id" class="adm-row" :class="{ 'is-picked': selected.includes(row.id) }">
          <div class="adm-check-cell">
            <input
              type="checkbox"
              :checked="selected.includes(row.id)"
              :aria-label="'选择 ' + row.title"
              @change="toggleOne(row.id)"
            />
          </div>
          <div class="adm-td-main">
            <img v-if="coverUrl(row)" class="adm-thumb" :src="coverUrl(row)" :alt="row.title" loading="lazy" />
            <span v-else class="adm-thumb adm-thumb--empty">—</span>
            <div class="adm-td-text">
              <span class="adm-name" :title="row.title">{{ row.title }}</span>
              <span class="adm-dim" :title="row.dir || row.relPath">{{ row.dir || row.relPath }}</span>
              <span v-if="activeTab === 'album' && row.confirmed === 0" class="adm-tag">入站建议</span>
            </div>
          </div>
          <div class="adm-td-stack">
            <template v-if="activeTab === 'album'">
              <span>{{ row.count }} 张 · {{ fmtSize(row.bytes) }}</span>
              <span class="adm-dim">{{ row.persons || '未标人物' }}</span>
            </template>
            <template v-else>
              <span>{{ fmtDur(row.dur) }} · {{ fmtSize(row.bytes) }}</span>
              <span class="adm-dim">{{ row.w }}×{{ row.h }}</span>
            </template>
          </div>
          <div>
            <span class="adm-badge">{{ RATING_LABEL[row.contentRating] || '大众级' }}</span>
          </div>
          <div>
            <span class="adm-state" :class="stateClass(row.reviewState)">
              {{ STATE_LABEL[row.reviewState] || '待审核' }}
            </span>
          </div>
          <div class="adm-td-actions">
            <button
              class="adm-btn adm-btn--sm"
              :disabled="busy || row.reviewState === 'approved'"
              @click="selected = [row.id]; setState('approved')"
            >
              通过
            </button>
            <button
              class="adm-btn adm-btn--danger adm-btn--sm"
              :disabled="busy || row.reviewState === 'rejected'"
              @click="selected = [row.id]; setState('rejected')"
            >
              驳回
            </button>
          </div>
        </div>
      </div>

      <div v-if="pageCount > 1" class="adm-pager">
        <button class="adm-page-btn" :disabled="page <= 1" @click="goPage(page - 1)">‹</button>
        <span class="adm-page-info">{{ page }} / {{ pageCount }}</span>
        <button class="adm-page-btn" :disabled="page >= pageCount" @click="goPage(page + 1)">›</button>
      </div>
    </section>
  </section>
</template>

<style scoped lang="scss">
.adm-thead {
  display: grid;
  align-items: center;
  gap: 10px;
  padding: 2px 6px 6px;
  border-bottom: 1px solid var(--line);
  color: var(--fg-dim);
  font-size: 11.5px;
  letter-spacing: 0.02em;
}

.adm-table--album .adm-thead,
.adm-table--album .adm-row {
  grid-template-columns: 32px minmax(240px, 2.2fr) minmax(130px, 1fr) 110px 90px 150px;
}

.adm-table--video .adm-thead,
.adm-table--video .adm-row {
  grid-template-columns: 32px minmax(240px, 2.2fr) minmax(130px, 1fr) 110px 90px 150px;
}

.adm-table--album .adm-thead,
.adm-table--album .adm-row,
.adm-table--video .adm-thead,
.adm-table--video .adm-row {
  min-width: 820px;
}

.adm-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--m-space-2);
  padding: 0 0 var(--m-space-3);
}

.adm-select {
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-3);
  color: var(--fg);
  font-size: 12.5px;
  cursor: pointer;
}

.adm-placeholder {
  padding: 32px 6px;
  color: var(--fg-dim);
  font-size: 13px;
  text-align: center;
}

.adm-batch {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--m-space-2);
  margin-bottom: var(--m-space-3);
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-3);
}

.adm-batch-num {
  color: var(--fg);
  font-size: 12.5px;
  font-weight: 600;
}

.adm-page-btn {
  width: 28px;
  height: 28px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-3);
  color: var(--fg);
  cursor: pointer;
}

.adm-page-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.adm-page-info {
  color: var(--fg-dim);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.adm-tabs {
  display: flex;
  gap: var(--m-space-1);
  padding: 0 0 var(--m-space-3);
}

.adm-tab {
  height: 34px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: var(--m-radius-sm);
  background: none;
  color: var(--fg-dim);
  font-size: 13.5px;
  cursor: pointer;
}

.adm-tab:hover {
  background: var(--bg-3);
  color: var(--fg);
}

.adm-tab.is-on {
  background: var(--bg-3);
  border-color: var(--line);
  color: var(--fg);
  font-weight: 600;
}

.adm-tab-num {
  margin-left: 4px;
  color: var(--fg-dim);
  font-size: 12px;
  font-weight: 500;
}

.adm-check-cell {
  display: flex;
  align-items: center;
  justify-content: center;
}

.adm-thumb {
  width: 56px;
  height: 32px;
  border-radius: var(--m-radius-xs);
  object-fit: cover;
  background: var(--bg-3);
  flex: 0 0 auto;
}

.adm-thumb--empty {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--fg-dim);
  font-size: 11px;
}

.adm-td-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.adm-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--fg);
}

.adm-td-stack {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.adm-td-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--m-space-2);
}

.adm-dim {
  color: var(--fg-dim);
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.adm-btn--sm {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

.adm-btn--primary {
  border-color: var(--accent);
  color: var(--accent);
}

.adm-badge {
  display: inline-block;
  padding: 1px 8px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-pill);
  color: var(--fg-dim);
  font-size: 11px;
  white-space: nowrap;
}

.adm-tag {
  align-self: flex-start;
  margin-top: 2px;
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-pill);
  color: var(--fg-dim);
  font-size: 10.5px;
}

.adm-state {
  font-size: 12px;
  white-space: nowrap;
}

.adm-state.is-ok {
  color: var(--success, #2f9e69);
}

.adm-state.is-bad {
  color: var(--danger, #e5484d);
}

.adm-state.is-wait {
  color: var(--warning, #d97706);
}

@media (max-width: 900px) {
  .adm-page :deep(.adm-card) {
    overflow-x: auto;
  }
}
</style>
