<script setup>
/**
 * 媒体库管理（v2 管理端第 4 页）
 *
 * 数据契约见 doc/媒体库v2-合同.md §4。范围（刻意控制的第一版）：
 *  - 视频：服务端分页列表（关键词 / 分级 / 无标签筛选）、行内改分级、移入回收站、批量改分级、批量软删
 *  - 回收站：按类型 / 关键词分页、恢复
 * 暂未接：改封面、改标签/人物/工作室、批量 meta、审核状态、扫描与产物（仍在旧后台），
 *        这些在合同 §4.4 记成待办，避免 Java 侧再长业务。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  adminErrorStatus,
  adminErrorText,
  batchRating,
  getVideoMeta,
  getVideoPersons,
  getVideoStudios,
  listAdminPersons,
  listAdminTags,
  listAdminVideos,
  listStudios,
  listTrash,
  normalizePage,
  replaceVideoPersons,
  replaceVideoStudios,
  restoreTrash,
  saveVideoTags,
  trashItem,
  trashStats,
  updateVideoRating
} from '../../../../composables/useMediaAdminApi'
import { thumbUrlFromRel } from '../../../../composables/useMediaApi'

const RATINGS = [
  { value: 'general', label: '大众级' },
  { value: 'guidance', label: '家长指导级' },
  { value: 'restricted', label: '限制级' }
]
const RATING_LABEL = Object.fromEntries(RATINGS.map((r) => [r.value, r.label]))
const KIND_LABEL = { video: '视频', album: '相册', photo: '图片' }

const activeTab = ref('video')
const videosDirty = ref(false)

/* ---------------- 视频 ---------------- */
const filters = reactive({ keyword: '', rating: '', noTag: false })
const page = ref(1)
const size = ref(24)
const total = ref(0)
const loading = ref(false)
const rows = ref([])
const error = ref('')
const selected = ref([])
const batchRatingValue = ref('')
const batchBusy = ref(false)
const inlineBusy = ref('')

/* ---------------- 编辑弹层（标签 / 人物 / 工作室） ---------------- */
const editor = reactive({
  open: false,
  row: null,
  saving: false,
  error: '',
  loading: false
})
const tagOptions = ref([])
const personOptions = ref([])
const studioOptions = ref([])
const optionsLoaded = ref(false)
const picked = reactive({ tags: [], persons: [], studios: [] })
const pickFilter = reactive({ tags: '', persons: '', studios: '' })

const filteredTags = computed(() => filterOptions(tagOptions.value, pickFilter.tags))
const filteredPersons = computed(() => filterOptions(personOptions.value, pickFilter.persons))
const filteredStudios = computed(() => filterOptions(studioOptions.value, pickFilter.studios))

function filterOptions(list, keyword) {
  const q = String(keyword || '').trim().toLowerCase()
  if (!q) return list
  return list.filter((o) => String(o.name || '').toLowerCase().includes(q))
}

function optionName(list, id) {
  const hit = list.find((o) => Number(o.id) === Number(id))
  return hit ? hit.name : '#' + id
}

const hasFilter = computed(() => !!(filters.keyword || filters.rating || filters.noTag))
const allChecked = computed(() => rows.value.length > 0 && selected.value.length === rows.value.length)
const someChecked = computed(() => selected.value.length > 0 && !allChecked.value)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / size.value)))

function fail(e, fallback) {
  error.value = adminErrorText(e, fallback)
  if (adminErrorStatus(e) === 401) error.value = '站长登录已失效，请重新登录后再打开管理后台。'
}

async function loadVideos() {
  loading.value = true
  error.value = ''
  try {
    const params = { pageNum: page.value, pageSize: size.value }
    if (filters.keyword) params.keyword = filters.keyword
    if (filters.rating) params.rating = filters.rating
    if (filters.noTag) params.noTag = true
    const data = normalizePage(await listAdminVideos(params))
    rows.value = data.rows
    total.value = data.total
    const ids = new Set(data.rows.map((r) => r.id))
    selected.value = selected.value.filter((id) => ids.has(id))
  } catch (e) {
    rows.value = []
    total.value = 0
    fail(e, '媒体库列表加载失败')
  } finally {
    loading.value = false
  }
}

function search() {
  page.value = 1
  loadVideos()
}

function resetFilters() {
  filters.keyword = ''
  filters.rating = ''
  filters.noTag = false
  search()
}

function goPage(p) {
  if (p < 1 || p > pageCount.value || p === page.value) return
  page.value = p
  selected.value = []
  loadVideos()
}

function changeSize() {
  page.value = 1
  selected.value = []
  loadVideos()
}

function toggleAll() {
  selected.value = allChecked.value ? [] : rows.value.map((r) => r.id)
}

function toggleOne(id) {
  selected.value = selected.value.includes(id)
    ? selected.value.filter((x) => x !== id)
    : selected.value.concat(id)
}

async function changeRating(row, value) {
  if (!value || value === row.contentRating) return
  const prev = row.contentRating
  row.contentRating = value
  inlineBusy.value = row.id
  error.value = ''
  try {
    await updateVideoRating(row.id, value)
    ElMessage.success('已改为「' + (RATING_LABEL[value] || value) + '」')
  } catch (e) {
    row.contentRating = prev
    fail(e, '改分级失败')
  } finally {
    inlineBusy.value = ''
  }
}

async function removeOne(row) {
  try {
    await ElMessageBox.confirm(
      '把「' + row.title + '」移入回收站？之后可以在「回收站」里恢复。',
      '移入回收站',
      { type: 'warning', confirmButtonText: '移入回收站', cancelButtonText: '取消' }
    )
  } catch (e) {
    return
  }
  try {
    await trashItem('video', row.id)
    ElMessage.success('已移入回收站')
    if (rows.value.length === 1 && page.value > 1) page.value -= 1
    loadVideos()
    refreshTrashStats()
  } catch (e) {
    fail(e, '移入回收站失败')
  }
}

async function applyBatchRating() {
  if (!selected.value.length || !batchRatingValue.value) return
  batchBusy.value = true
  error.value = ''
  try {
    const data = await batchRating('video', selected.value.slice(), batchRatingValue.value)
    ElMessage.success(
      '已改 ' + (data.updated != null ? data.updated : selected.value.length) + ' 条' +
        (data.requested != null && data.matched != null && data.requested !== data.matched
          ? '（' + (data.requested - data.matched) + ' 条不存在）'
          : '')
    )
    selected.value = []
    batchRatingValue.value = ''
    loadVideos()
  } catch (e) {
    fail(e, '批量改分级失败')
  } finally {
    batchBusy.value = false
  }
}

async function batchTrash() {
  if (!selected.value.length) return
  try {
    await ElMessageBox.confirm(
      '把选中的 ' + selected.value.length + ' 条视频移入回收站？之后可以在「回收站」里恢复。',
      '批量移入回收站',
      { type: 'warning', confirmButtonText: '移入回收站', cancelButtonText: '取消' }
    )
  } catch (e) {
    return
  }
  batchBusy.value = true
  error.value = ''
  let ok = 0
  const failIds = []
  for (const id of selected.value) {
    try {
      await trashItem('video', id)
      ok += 1
    } catch (e) {
      failIds.push(id)
    }
  }
  batchBusy.value = false
  if (ok) ElMessage.success('已移入回收站 ' + ok + ' 条')
  if (failIds.length) error.value = '有 ' + failIds.length + ' 条没能移入回收站，可重试或刷新后再看。'
  selected.value = []
  loadVideos()
  refreshTrashStats()
}

/* ---------------- 回收站 ---------------- */
const trash = reactive({ kind: '', keyword: '' })
const trashPage = ref(1)
const trashSize = ref(20)
const trashTotal = ref(0)
const trashRows = ref([])
const trashLoading = ref(false)
const trashError = ref('')
const stats = ref(null)
const restoring = ref('')

const trashPageCount = computed(() => Math.max(1, Math.ceil(trashTotal.value / trashSize.value)))

async function loadTrash() {
  trashLoading.value = true
  trashError.value = ''
  try {
    const params = { pageNum: trashPage.value, pageSize: trashSize.value }
    if (trash.kind) params.kind = trash.kind
    if (trash.keyword) params.keyword = trash.keyword
    const data = normalizePage(await listTrash(params))
    trashRows.value = data.rows
    trashTotal.value = data.total
  } catch (e) {
    trashRows.value = []
    trashTotal.value = 0
    trashError.value = adminErrorText(e, '回收站加载失败')
  } finally {
    trashLoading.value = false
  }
}

async function refreshTrashStats() {
  try {
    stats.value = await trashStats()
  } catch (e) {
    stats.value = null
  }
}

function searchTrash() {
  trashPage.value = 1
  loadTrash()
}

function goTrashPage(p) {
  if (p < 1 || p > trashPageCount.value || p === trashPage.value) return
  trashPage.value = p
  loadTrash()
}

async function restore(row) {
  restoring.value = row.kind + ':' + row.id + ':' + (row.trashRel || '')
  trashError.value = ''
  try {
    await restoreTrash({ kind: row.kind, id: row.id, trashRel: row.trashRel })
    videosDirty.value = true
    ElMessage.success('已恢复' + (row.orphan ? '（原记录已不在，按条目原路径恢复）' : ''))
    loadTrash()
    refreshTrashStats()
  } catch (e) {
    trashError.value = adminErrorText(e, '恢复失败')
  } finally {
    restoring.value = ''
  }
}

function switchTab(name) {
  if (activeTab.value === name) return
  activeTab.value = name
  if (name === 'trash') {
    loadTrash()
    refreshTrashStats()
  } else if (videosDirty.value) {
    videosDirty.value = false
    loadVideos()
  }
}

/* ---------------- 编辑弹层 ---------------- */
async function ensureOptions() {
  if (optionsLoaded.value) return
  optionsLoaded.value = true
  try {
    const [tags, people, studios] = await Promise.all([
      listAdminTags(),
      listAdminPersons({ page: 1, size: 200 }),
      listStudios()
    ])
    tagOptions.value = (Array.isArray(tags) ? tags : []).map((t) => ({ id: t.id, name: t.name }))
    personOptions.value = normalizePage(people).rows.map((p) => ({ id: p.id, name: p.name }))
    studioOptions.value = (Array.isArray(studios) ? studios : []).map((s) => ({ id: s.id, name: s.name }))
  } catch (e) {
    optionsLoaded.value = false
    editor.error = adminErrorText(e, '标签/人物/工作室清单加载失败')
  }
}

async function openEditor(row) {
  editor.open = true
  editor.row = row
  editor.error = ''
  editor.loading = true
  picked.tags = []
  picked.persons = []
  picked.studios = []
  pickFilter.tags = ''
  pickFilter.persons = ''
  pickFilter.studios = ''
  ensureOptions()
  try {
    const [tags, persons, studios] = await Promise.all([
      mediaOrganizeTags(row.id),
      getVideoPersons(row.id),
      getVideoStudios(row.id)
    ])
    picked.tags = (Array.isArray(tags) ? tags : []).map((t) => Number(t.id))
    picked.persons = (Array.isArray(persons) ? persons : []).map((p) => Number(p.id))
    picked.studios = (Array.isArray(studios) ? studios : []).map((s) => Number(s.id))
  } catch (e) {
    editor.error = adminErrorText(e, '当前绑定读取失败')
  } finally {
    editor.loading = false
  }
}

async function mediaOrganizeTags(id) {
  const meta = await getVideoMeta(id)
  return meta && Array.isArray(meta.tags) ? meta.tags : []
}

function togglePick(kind, id) {
  const list = picked[kind]
  const idx = list.indexOf(id)
  if (idx >= 0) list.splice(idx, 1)
  else list.push(id)
}

async function saveEditor() {
  if (!editor.row) return
  editor.saving = true
  editor.error = ''
  const id = editor.row.id
  try {
    await saveVideoTags(id, picked.tags)
    await replaceVideoPersons(id, picked.persons)
    await replaceVideoStudios(id, picked.studios)
    ElMessage.success('已保存标签 / 人物 / 工作室')
    editor.open = false
    loadVideos()
  } catch (e) {
    editor.error = adminErrorText(e, '保存失败（可能只有部分写入，刷新后核对）')
  } finally {
    editor.saving = false
  }
}

/* ---------------- 展示工具 ---------------- */
function posterUrl(row) {
  return row.poster ? thumbUrlFromRel(row.poster) : ''
}


function fmtDur(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  if (m >= 60) return Math.floor(m / 60) + ':' + pad2(m % 60) + ':' + pad2(r)
  return m + ':' + pad2(r)
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function fmtSize(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(2) + ' GB'
  if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(1) + ' MB'
  if (n >= 1024) return Math.round(n / 1024) + ' KB'
  return n + ' B'
}

function resText(row) {
  if (!row.w || !row.h) return '—'
  return row.w + '×' + row.h
}

onMounted(() => {
  loadVideos()
  refreshTrashStats()
})
</script>

<template>
  <section class="adm-page">
    <header class="adm-head">
      <div>
        <h1 class="adm-title">媒体库</h1>
        <p class="adm-sub">
          <template v-if="activeTab === 'video'">
            共 {{ total }} 条<template v-if="hasFilter">（已筛选）</template>
          </template>
          <template v-else>
            当前筛选共 {{ trashTotal }} 条<template v-if="stats"> · 回收站总计 {{ stats.count }} 条</template>
          </template>
        </p>
      </div>
      <div class="adm-head-actions">
        <button v-if="activeTab === 'video'" class="adm-btn" :disabled="loading" @click="loadVideos">刷新</button>
        <button v-else class="adm-btn" :disabled="trashLoading" @click="loadTrash(); refreshTrashStats()">
          刷新
        </button>
      </div>
    </header>

    <div class="adm-tabs" role="tablist">
      <button
        class="adm-tab"
        role="tab"
        :class="{ 'is-on': activeTab === 'video' }"
        :aria-selected="activeTab === 'video'"
        @click="switchTab('video')"
      >
        视频 <span v-if="total" class="adm-tab-num">{{ total }}</span>
      </button>
      <button
        class="adm-tab"
        role="tab"
        :class="{ 'is-on': activeTab === 'trash' }"
        :aria-selected="activeTab === 'trash'"
        @click="switchTab('trash')"
      >
        回收站 <span v-if="stats && stats.count" class="adm-tab-num">{{ stats.count }}</span>
      </button>
    </div>

    <!-- 视频 -->
    <section v-if="activeTab === 'video'" class="adm-card">
      <div class="adm-toolbar">
        <input
          v-model.trim="filters.keyword"
          class="adm-input adm-input--grow"
          type="search"
          placeholder="标题 / 相对路径"
          @keyup.enter="search"
        />
        <select v-model="filters.rating" class="adm-select" @change="search">
          <option value="">全部分级</option>
          <option v-for="r in RATINGS" :key="r.value" :value="r.value">{{ r.label }}</option>
        </select>
        <label class="adm-check">
          <input v-model="filters.noTag" type="checkbox" @change="search" />
          只看无标签
        </label>
        <button class="adm-btn" @click="search">搜索</button>
        <button v-if="hasFilter" class="adm-btn" @click="resetFilters">清除</button>
      </div>

      <div v-if="selected.length" class="adm-batch">
        <span class="adm-batch-num">已选 {{ selected.length }} 条</span>
        <select v-model="batchRatingValue" class="adm-select">
          <option value="">改分级为…</option>
          <option v-for="r in RATINGS" :key="r.value" :value="r.value">{{ r.label }}</option>
        </select>
        <button class="adm-btn" :disabled="!batchRatingValue || batchBusy" @click="applyBatchRating">应用</button>
        <button class="adm-btn adm-btn--danger" :disabled="batchBusy" @click="batchTrash">移入回收站</button>
        <button class="adm-btn" :disabled="batchBusy" @click="selected = []">取消选择</button>
      </div>

      <p v-if="error" class="adm-error">{{ error }}</p>

      <div class="adm-table adm-table--video" :class="{ 'is-loading': loading }">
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
          <div>视频</div>
          <div>人物 / 工作室</div>
          <div>时长 / 大小</div>
          <div>分级</div>
          <div>状态</div>
          <div class="adm-right">操作</div>
        </div>
        <div v-if="loading" class="adm-placeholder">加载中…</div>
        <div v-else-if="!rows.length" class="adm-placeholder">没有符合条件的视频</div>
        <div
          v-for="row in rows"
          v-else
          :key="row.id"
          class="adm-row"
          :class="{ 'is-picked': selected.includes(row.id) }"
        >
          <div class="adm-check-cell">
            <input
              type="checkbox"
              :checked="selected.includes(row.id)"
              :aria-label="'选择 ' + row.title"
              @change="toggleOne(row.id)"
            />
          </div>
          <div class="adm-td-main">
            <img v-if="posterUrl(row)" class="adm-thumb" :src="posterUrl(row)" :alt="row.title" loading="lazy" />
            <span v-else class="adm-thumb adm-thumb--empty">—</span>
            <div class="adm-td-text">
              <span class="adm-name" :title="row.title">{{ row.title }}</span>
              <span class="adm-dim" :title="row.relPath">{{ row.relPath }}</span>
            </div>
          </div>
          <div class="adm-td-stack">
            <span>{{ row.personText || '素人' }}</span>
            <span class="adm-dim">{{ row.studioText || '—' }}</span>
          </div>
          <div class="adm-td-stack">
            <span>{{ fmtDur(row.dur) }} · {{ fmtSize(row.size) }}</span>
            <span class="adm-dim">{{ resText(row) }} · {{ row.vcodec || '—' }}</span>
          </div>
          <div>
            <select
              class="adm-select adm-select--sm"
              :value="row.contentRating"
              :disabled="inlineBusy === row.id"
              @change="changeRating(row, $event.target.value)"
            >
              <option v-for="r in RATINGS" :key="r.value" :value="r.value">{{ r.label }}</option>
            </select>
          </div>
          <div class="adm-td-stack">
            <span v-if="row.missing" class="adm-flag adm-flag--bad">文件缺失</span>
            <span v-if="row.hidden" class="adm-flag">已隐藏</span>
            <span v-if="!row.missing && !row.hidden" class="adm-dim">正常</span>
          </div>
          <div class="adm-td-actions">
            <button class="adm-btn adm-btn--sm" @click="openEditor(row)">编辑</button>
            <button class="adm-btn adm-btn--danger adm-btn--sm" @click="removeOne(row)">移入回收站</button>
          </div>
        </div>
      </div>

      <div v-if="pageCount > 1" class="adm-pager">
        <button class="adm-page-btn" :disabled="page <= 1" @click="goPage(page - 1)">‹</button>
        <span class="adm-page-info">{{ page }} / {{ pageCount }}</span>
        <button class="adm-page-btn" :disabled="page >= pageCount" @click="goPage(page + 1)">›</button>
        <select class="adm-select adm-select--sm" :value="size" @change="size = Number($event.target.value); changeSize()">
          <option :value="12">12 / 页</option>
          <option :value="24">24 / 页</option>
          <option :value="48">48 / 页</option>
        </select>
      </div>
    </section>

    <!-- 回收站 -->
    <section v-else class="adm-card">
      <div class="adm-toolbar">
        <select v-model="trash.kind" class="adm-select" @change="searchTrash">
          <option value="">全部类型</option>
          <option value="video">视频</option>
          <option value="album">相册</option>
          <option value="photo">图片</option>
        </select>
        <input
          v-model.trim="trash.keyword"
          class="adm-input adm-input--grow"
          type="search"
          placeholder="名称 / 原路径 / id"
          @keyup.enter="searchTrash"
        />
        <button class="adm-btn" @click="searchTrash">搜索</button>
      </div>

      <p v-if="trashError" class="adm-error">{{ trashError }}</p>

      <div class="adm-table adm-table--trash" :class="{ 'is-loading': trashLoading }">
        <div class="adm-thead">
          <div>对象</div>
          <div>类型</div>
          <div>大小</div>
          <div>删除时间</div>
          <div class="adm-right">操作</div>
        </div>
        <div v-if="trashLoading" class="adm-placeholder">加载中…</div>
        <div v-else-if="!trashRows.length" class="adm-placeholder">回收站是空的</div>
        <div v-for="row in trashRows" v-else :key="row.kind + ':' + row.id + ':' + row.trashRel" class="adm-row">
          <div class="adm-td-main">
            <img v-if="row.thumbUrl" class="adm-thumb" :src="row.thumbUrl" :alt="row.name" loading="lazy" />
            <span v-else class="adm-thumb adm-thumb--empty">—</span>
            <div class="adm-td-text">
              <span class="adm-name" :title="row.name">{{ row.name }}</span>
              <span class="adm-dim" :title="row.originalRel">{{ row.originalRel || '原路径未知（记录已删除）' }}</span>
            </div>
          </div>
          <div>
            <span class="adm-flag">{{ KIND_LABEL[row.kind] || row.kind }}</span>
            <span v-if="row.orphan" class="adm-flag adm-flag--warn">孤立</span>
          </div>
          <div class="adm-dim">{{ fmtSize(row.bytes) }}</div>
          <div class="adm-dim">{{ row.deletedAt || '—' }}</div>
          <div class="adm-td-actions">
            <button class="adm-btn adm-btn--sm" :disabled="restoring === row.kind + ':' + row.id + ':' + (row.trashRel || '')" @click="restore(row)">
              恢复
            </button>
          </div>
        </div>
      </div>

      <div v-if="trashPageCount > 1" class="adm-pager">
        <button class="adm-page-btn" :disabled="trashPage <= 1" @click="goTrashPage(trashPage - 1)">‹</button>
        <span class="adm-page-info">{{ trashPage }} / {{ trashPageCount }}</span>
        <button class="adm-page-btn" :disabled="trashPage >= trashPageCount" @click="goTrashPage(trashPage + 1)">›</button>
      </div>
    </section>

    <el-dialog
      v-model="editor.open"
      :title="editor.row ? '编辑：' + editor.row.title : '编辑'"
      width="760px"
      class="adm-dialog"
      :close-on-click-modal="!editor.saving"
    >
      <div v-if="editor.row" class="adm-edit">
        <div class="adm-edit-cover">
          <img v-if="posterUrl(editor.row)" class="adm-edit-poster" :src="posterUrl(editor.row)" :alt="editor.row.title" />
          <span v-else class="adm-edit-poster adm-thumb--empty">—</span>
          <p class="adm-dim">
            封面由扫描生成（poster 路径）。手动替换需要后端 cover_pinned 支持，合同 §4.4 记成待办；暂时只能在旧版重扫后更新。
          </p>
        </div>

        <div v-if="editor.error" class="adm-error">{{ editor.error }}</div>

        <div class="adm-picks">
          <div class="adm-pick">
            <div class="adm-pick-head"><span>标签</span><em>{{ picked.tags.length }} 个</em></div>
            <div v-if="picked.tags.length" class="adm-pick-chips">
              <button
                v-for="id in picked.tags"
                :key="'tag' + id"
                type="button"
                class="adm-chip adm-chip--on"
                @click="togglePick('tags', id)"
              >
                {{ optionName(tagOptions, id) }} ×
              </button>
            </div>
            <input v-model.trim="pickFilter.tags" class="adm-input" placeholder="搜索标签…" />
            <div class="adm-pick-list">
              <label v-for="o in filteredTags" :key="'to' + o.id" class="adm-pick-item">
                <input type="checkbox" :checked="picked.tags.includes(o.id)" @change="togglePick('tags', o.id)" />
                <span>{{ o.name }}</span>
              </label>
              <span v-if="!filteredTags.length" class="adm-dim">没有匹配项</span>
            </div>
          </div>

          <div class="adm-pick">
            <div class="adm-pick-head"><span>人物</span><em>{{ picked.persons.length }} 个</em></div>
            <div v-if="picked.persons.length" class="adm-pick-chips">
              <button
                v-for="id in picked.persons"
                :key="'p' + id"
                type="button"
                class="adm-chip adm-chip--on"
                @click="togglePick('persons', id)"
              >
                {{ optionName(personOptions, id) }} ×
              </button>
            </div>
            <input v-model.trim="pickFilter.persons" class="adm-input" placeholder="搜索人物…" />
            <div class="adm-pick-list">
              <label v-for="o in filteredPersons" :key="'po' + o.id" class="adm-pick-item">
                <input type="checkbox" :checked="picked.persons.includes(o.id)" @change="togglePick('persons', o.id)" />
                <span>{{ o.name }}</span>
              </label>
              <span v-if="!filteredPersons.length" class="adm-dim">没有匹配项</span>
            </div>
          </div>

          <div class="adm-pick">
            <div class="adm-pick-head"><span>工作室</span><em>{{ picked.studios.length }} 个</em></div>
            <div v-if="picked.studios.length" class="adm-pick-chips">
              <button
                v-for="id in picked.studios"
                :key="'s' + id"
                type="button"
                class="adm-chip adm-chip--on"
                @click="togglePick('studios', id)"
              >
                {{ optionName(studioOptions, id) }} ×
              </button>
            </div>
            <input v-model.trim="pickFilter.studios" class="adm-input" placeholder="搜索工作室…" />
            <div class="adm-pick-list">
              <label v-for="o in filteredStudios" :key="'so' + o.id" class="adm-pick-item">
                <input type="checkbox" :checked="picked.studios.includes(o.id)" @change="togglePick('studios', o.id)" />
                <span>{{ o.name }}</span>
              </label>
              <span v-if="!filteredStudios.length" class="adm-dim">没有匹配项</span>
            </div>
          </div>
        </div>

        <p class="adm-dim">人物清空 = 解除全部绑定（后端落「素人」占位）；工作室清空 = 解除全部绑定。</p>
      </div>

      <template #footer>
        <div class="adm-dialog-foot">
          <button class="adm-btn" :disabled="editor.saving" @click="editor.open = false">取消</button>
          <button class="adm-btn adm-btn--primary" :disabled="editor.saving || editor.loading" @click="saveEditor">
            {{ editor.saving ? '保存中…' : '保存' }}
          </button>
        </div>
      </template>
    </el-dialog>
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

.adm-flag {
  display: inline-block;
  margin-right: 4px;
  padding: 1px 6px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-pill);
  color: var(--fg-dim);
  font-size: 11px;
  white-space: nowrap;
}

.adm-dim {
  color: var(--fg-dim);
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  font-weight: 500;
  font-size: 12px;
}

.adm-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--fg-dim);
  font-size: 12.5px;
  white-space: nowrap;
  cursor: pointer;
}

.adm-table--video .adm-thead,
.adm-table--video .adm-row {
  grid-template-columns: 32px minmax(220px, 2.2fr) minmax(110px, 1fr) 150px 116px 88px 172px;
}

.adm-table--trash .adm-thead,
.adm-table--trash .adm-row {
  grid-template-columns: minmax(240px, 2.2fr) 110px 90px 130px 100px;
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

.adm-table--video .adm-thead,
.adm-table--video .adm-row,
.adm-table--trash .adm-thead,
.adm-table--trash .adm-row {
  min-width: 860px;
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

.adm-select--sm {
  height: 28px;
  padding: 0 6px;
  font-size: 12px;
}

.adm-btn--sm {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

.adm-flag--bad {
  color: var(--danger, #e5484d);
}

.adm-flag--warn {
  color: var(--warning, #d97706);
}

.adm-checkbox-hidden {
  display: none;
}

@media (max-width: 900px) {
  .adm-page :deep(.adm-card) {
    overflow-x: auto;
  }
}

/* ---------------- 编辑弹层 ---------------- */
.adm-edit {
  display: flex;
  flex-direction: column;
  gap: var(--m-space-3);
}

.adm-edit-cover {
  display: flex;
  align-items: center;
  gap: var(--m-space-3);
}

.adm-edit-poster {
  width: 120px;
  height: 68px;
  flex: 0 0 auto;
  object-fit: cover;
  border-radius: var(--m-radius-xs);
  border: 1px solid var(--line);
  background: var(--bg-3);
}

.adm-edit-cover p {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
}

.adm-picks {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--m-space-3);
}

.adm-pick {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-3);
}

.adm-pick-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
}

.adm-pick-head em {
  font-style: normal;
  font-weight: 400;
  color: var(--fg-dim);
}

.adm-pick-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.adm-chip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 22px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-pill);
  background: transparent;
  color: var(--fg);
  font-size: 11.5px;
  cursor: pointer;
}

.adm-chip--on {
  border-color: rgba(64, 158, 255, 0.45);
  background: rgba(64, 158, 255, 0.12);
  color: var(--accent);
}

.adm-pick-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 168px;
  overflow: auto;
  padding-right: 2px;
}

.adm-pick-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 4px;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
}

.adm-pick-item:hover {
  background: rgba(255, 255, 255, 0.04);
}

.adm-dialog-foot {
  display: flex;
  justify-content: flex-end;
  gap: var(--m-space-2);
}

@media (max-width: 900px) {
  .adm-picks {
    grid-template-columns: 1fr;
  }
}
</style>
