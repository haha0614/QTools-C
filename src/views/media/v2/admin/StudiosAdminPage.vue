<!--
  StudiosAdminPage.vue —— v2 管理后台 · 工作室管理

  契约（后端实际实现，qtools-media MediaAdminController）：
    GET    /api/media/admin/studios              → List [{id,name,alias,note,useCount,videoCount,sort,hidden}]
                                                   （**不是** TableDataInfo，也没有 q/page/size，前端本地过滤+分页）
    POST   /api/media/admin/studios              { name, note? }（重名 409）
    PUT    /api/media/admin/studios/{id}         { name?, note? }
    DELETE /api/media/admin/studios/{id}         仍有引用时后端 4xx（原样展示错误）

  行为：搜索/分页都在前端（清单很小）；删除需确认；错误就地显示，成功才弹 toast。
  鉴权：v2 管理端用用户端站长 token，由后端 MediaAdminOwnerInterceptor 桥进 @PreAuthorize。
-->
<template>
  <section class="adm-card">
    <div class="adm-head">
      <h2 class="adm-title">工作室管理</h2>
      <span class="adm-sub">共 {{ total }} 个{{ q ? '（已按「' + q + '」过滤）' : '' }}</span>
      <div class="adm-actions">
        <input
          v-model="qInput"
          class="adm-input adm-input--search"
          type="search"
          placeholder="名称 / 备注"
          @keydown.enter.prevent="applySearch"
          @search="applySearch"
        />
        <button class="adm-btn" type="button" @click="applySearch">搜索</button>
        <button class="adm-btn" type="button" :disabled="loading" @click="load">
          {{ loading ? '加载中…' : '刷新' }}
        </button>
        <button class="adm-btn adm-btn--primary" type="button" @click="openCreate">新建工作室</button>
      </div>
    </div>

    <p v-if="pageError" class="adm-error">{{ pageError }}</p>

    <div class="adm-table studios-table">
      <div class="adm-row adm-row--head studios-row">
        <span class="adm-cell">名称</span>
        <span class="adm-cell">备注</span>
        <span class="adm-cell adm-cell--num">视频数</span>
        <span class="adm-cell adm-cell--ops">操作</span>
      </div>

      <div v-for="row in rows" :key="row.id" class="adm-row studios-row">
        <span class="adm-cell adm-cell--name" :title="row.name">{{ row.name || '—' }}</span>
        <span class="adm-cell adm-muted" :title="row.note || ''">{{ row.note || '—' }}</span>
        <span class="adm-cell adm-cell--num">{{ toNum(row.videoCount) }}</span>
        <span class="adm-cell adm-cell--ops">
          <button class="adm-btn" type="button" @click="openEdit(row)">编辑</button>
          <button
            class="adm-btn adm-btn--danger"
            type="button"
            :disabled="deletingId === row.id"
            @click="handleDelete(row)"
          >
            {{ deletingId === row.id ? '删除中' : '删除' }}
          </button>
        </span>
      </div>

      <div v-if="!loading && !rows.length" class="adm-empty">
        {{ q ? '没有匹配的工作室，换个关键词试试' : '还没有工作室，先点右上角「新建工作室」' }}
      </div>
    </div>

    <div v-if="total > pageSize" class="adm-pager">
      <span>第 {{ page }} / {{ maxPage }} 页</span>
      <button class="adm-btn" type="button" :disabled="page <= 1 || loading" @click="goto(page - 1)">上一页</button>
      <button class="adm-btn" type="button" :disabled="page >= maxPage || loading" @click="goto(page + 1)">下一页</button>
    </div>

    <!-- 新建 / 编辑：共用一套字段；保存成功后就地刷新列表 -->
    <el-dialog
      v-model="formVisible"
      :title="form.id ? '编辑工作室' : '新建工作室'"
      width="min(480px, 94vw)"
      @closed="formError = ''"
    >
      <div class="studio-form">
        <label class="studio-field">
          <span class="studio-label">名称 *</span>
          <input v-model="form.name" class="adm-input" maxlength="120" placeholder="工作室名（与站端显示一致）" />
        </label>
        <label class="studio-field">
          <span class="studio-label">备注</span>
          <textarea v-model="form.note" class="adm-input studio-textarea" maxlength="500" placeholder="选填" />
        </label>
        <p class="studio-tip">名称需唯一；视频与工作室的归属在「媒体库」的视频编辑里维护。</p>
        <p v-if="formError" class="adm-error">{{ formError }}</p>
      </div>
      <template #footer>
        <button class="adm-btn" type="button" @click="formVisible = false">取消</button>
        <button class="adm-btn adm-btn--primary" type="button" :disabled="saving" @click="submit">
          {{ saving ? '保存中…' : '保存' }}
        </button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  adminErrorStatus,
  adminErrorText,
  createStudio,
  deleteStudio,
  listStudios,
  normalizePage,
  updateStudio
} from '@/composables/useMediaAdminApi'

const rows = ref([])
const allRows = ref([])
const total = ref(0)
const loading = ref(false)
const pageError = ref('')

const qInput = ref('')
const q = ref('')
const page = ref(1)
const pageSize = 10

const formVisible = ref(false)
const saving = ref(false)
const formError = ref('')
const form = reactive({ id: null, name: '', note: '' })
const deletingId = ref(null)

const maxPage = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
function toNum(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function errorText(err) {
  if (adminErrorStatus(err) === 403) return '没有管理权限（需要站长账号）'
  return adminErrorText(err) || '请求失败，请确认后端已启动'
}

async function load() {
  loading.value = true
  pageError.value = ''
  try {
    const res = await listStudios()
    allRows.value = normalizePage(res).rows
    total.value = allRows.value.length
    paginate()
  } catch (err) {
    allRows.value = []
    rows.value = []
    total.value = 0
    pageError.value = '工作室列表加载失败：' + errorText(err)
  } finally {
    loading.value = false
  }
}

/** 关键词本地过滤（名称 / 备注），再按当前页切片 —— 后端只给全量清单，没有 q/page 参数 */
function paginate() {
  const kw = q.value.trim().toLowerCase()
  const filtered = kw
    ? allRows.value.filter((row) =>
        `${row.name || ''} ${row.note || ''}`.toLowerCase().includes(kw)
      )
    : allRows.value
  total.value = filtered.length
  const maxP = Math.max(1, Math.ceil(filtered.length / pageSize))
  if (page.value > maxP) page.value = maxP
  const start = (page.value - 1) * pageSize
  rows.value = filtered.slice(start, start + pageSize)
}

function applySearch() {
  q.value = qInput.value
  page.value = 1
  paginate()
}

function goto(p) {
  const next = Math.min(Math.max(1, Number(p) || 1), maxPage.value)
  if (next === page.value) return
  page.value = next
  paginate()
}

function openCreate() {
  form.id = null
  form.name = ''
  form.note = ''
  formError.value = ''
  formVisible.value = true
}

function openEdit(row) {
  form.id = row.id
  form.name = row.name || ''
  form.note = row.note || ''
  formError.value = ''
  formVisible.value = true
}

async function submit() {
  const name = String(form.name || '').trim()
  if (!name) {
    formError.value = '名称不能为空'
    return
  }
  saving.value = true
  formError.value = ''
  try {
    if (form.id != null) await updateStudio(form.id, { name, note: form.note || '' })
    else await createStudio({ name, note: form.note || '' })
    ElMessage.success(form.id != null ? '已保存' : '已新建')
    formVisible.value = false
    await load()
  } catch (err) {
    formError.value = '保存失败：' + errorText(err)
  } finally {
    saving.value = false
  }
}

async function handleDelete(row) {
  const refs = toNum(row.videoCount) + toNum(row.albumCount)
  const tip = refs > 0
    ? `「${row.name}」还有 ${refs} 个引用，后端会拒绝删除；确认继续？`
    : `确认删除工作室「${row.name}」？删除后不可恢复。`
  try {
    await ElMessageBox.confirm(tip, '删除工作室', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch (e) {
    return
  }
  deletingId.value = row.id
  try {
    await deleteStudio(row.id)
    ElMessage.success('已删除')
    await load()
  } catch (err) {
    ElMessage.error('删除失败：' + (adminErrorText(err) || '仍有引用或后端拒绝'))
  } finally {
    deletingId.value = null
  }
}

onMounted(load)
</script>

<style scoped lang="scss">
.studios-row {
  grid-template-columns: minmax(140px, 1.2fr) minmax(180px, 1.6fr) 84px 140px;
}

.studio-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.studio-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.studio-label {
  font-size: 12px;
  color: var(--fg-dim);
}

.studio-form .adm-input {
  width: 100%;
  box-sizing: border-box;
}

.studio-textarea {
  height: 76px;
  padding: 8px 10px;
  resize: vertical;
  font-family: inherit;
}

.studio-tip {
  margin: 0;
  color: var(--fg-dim);
  font-size: 11.5px;
  line-height: 1.5;
}

@media (max-width: 720px) {
  .studios-row {
    grid-template-columns: minmax(110px, 1.2fr) minmax(120px, 1fr) 56px 110px;
    font-size: 12px;
  }
}
</style>
