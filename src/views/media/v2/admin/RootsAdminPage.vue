<!--
  RootsAdminPage.vue —— v2 管理后台 · 库根管理

  契约（沿用旧管理端；见 QTools-M/src/views/media/root/index.vue 顶部注释）：
    GET    /api/media/admin/roots        → [{ id,name,path,kind,guestVisible,note,exists,readable,
                                              videoCount,albumCount,photoCount,isDefault }]
    POST   /api/media/admin/roots        { name, path, kind, guestVisible, note }
    PUT    /api/media/admin/roots/{id}   局部更新（本页用于编辑与切「未登录可见」）
    DELETE /api/media/admin/roots/{id}   仍有引用时 400，错误体带引用数
    GET    /api/media/admin/rating-policy → { general, guidance, restricted, items:[{value,label,guestVisible}] }
    PUT    /api/media/admin/rating-policy 只传要改的档位（true = 未登录可见）

  暂未接：库根扫描抽屉、产物目录清单、新增时预演——按钮保留并跳旧后台，等这页稳定后再搬。
-->
<template>
  <div class="roots-page">
    <section class="adm-card">
      <div class="adm-head">
        <h2 class="adm-title">库根管理</h2>
        <span class="adm-sub">共 {{ filtered.length }} 个{{ q ? '（已过滤）' : '' }}</span>
        <div class="adm-actions">
          <input
            v-model="q"
            class="adm-input adm-input--search"
            type="search"
            placeholder="名称 / 路径"
          />
          <button class="adm-btn" type="button" :disabled="loading" @click="load">
            {{ loading ? '加载中…' : '刷新' }}
          </button>
          <button class="adm-btn adm-btn--primary" type="button" @click="openCreate">新增库根</button>
        </div>
      </div>

      <p v-if="pageError" class="adm-error">{{ pageError }}</p>

      <div class="adm-table roots-table">
        <div class="adm-row adm-row--head roots-row">
          <span class="adm-cell">名称</span>
          <span class="adm-cell">路径</span>
          <span class="adm-cell">类型</span>
          <span class="adm-cell">游客可见</span>
          <span class="adm-cell adm-cell--num">视频 · 相册 · 照片</span>
          <span class="adm-cell adm-cell--ops">操作</span>
        </div>

        <div v-for="row in filtered" :key="row.id" class="adm-row roots-row">
          <span class="adm-cell adm-cell--name" :title="row.name">
            {{ row.name || '—' }}
            <em v-if="row.isDefault" class="adm-tag">默认</em>
          </span>
          <span class="adm-cell adm-muted" :title="row.path">{{ row.path }}</span>
          <span class="adm-cell">
            <em class="adm-tag" :class="{ 'adm-tag--on': row.kind === 'root' }">{{ kindText(row.kind) }}</em>
            <em v-if="row.exists === false" class="adm-tag adm-tag--warn" title="目录不存在">缺失</em>
          </span>
          <span class="adm-cell">
            <button
              class="adm-switch"
              :class="{ 'is-on': row.guestVisible }"
              type="button"
              role="switch"
              :aria-checked="row.guestVisible ? 'true' : 'false'"
              :aria-label="'未登录可见：' + (row.guestVisible ? '开' : '关')"
              :disabled="toggleBusy === row.id"
              @click="toggleGuest(row)"
            ></button>
          </span>
          <span class="adm-cell adm-cell--num">
            {{ toNum(row.videoCount) }} · {{ toNum(row.albumCount) }} · {{ toNum(row.photoCount) }}
          </span>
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

        <div v-if="!loading && !filtered.length" class="adm-empty">
          {{ q ? '没有匹配的库根' : '还没有库根，先点右上角「新增库根」' }}
        </div>
      </div>

      <p class="roots-tip">
        扫描入库、产物目录、新增预演仍在旧后台：
        <a href="/admin-ui/media-roots" target="_blank" rel="noopener">打开旧版库根页</a>
      </p>
    </section>

    <section class="adm-card">
      <div class="adm-card-head">
        <span class="adm-card-title">分级可见性（未登录用户）</span>
        <span class="adm-card-sub">逐档保存，失败保持原值</span>
      </div>
      <p v-if="ratingError" class="adm-error">{{ ratingError }}</p>
      <div v-if="ratingItems.length" class="rating-grid">
        <label v-for="it in ratingItems" :key="it.value" class="rating-item">
          <span class="rating-name">{{ it.label || it.value }}</span>
          <button
            class="adm-switch"
            :class="{ 'is-on': !!it.guestVisible }"
            type="button"
            role="switch"
            :aria-checked="it.guestVisible ? 'true' : 'false'"
            :disabled="!!ratingBusy[it.value]"
            @click="toggleRating(it)"
          ></button>
        </label>
      </div>
      <p v-else-if="!ratingError" class="adm-muted roots-tip">分级策略暂不可用（后端未就绪或没有权限）。</p>
    </section>

    <el-dialog
      v-model="formVisible"
      :title="form.id ? '编辑库根' : '新增库根'"
      width="min(520px, 94vw)"
      @closed="formError = ''"
    >
      <div class="root-form">
        <label class="root-field">
          <span class="root-label">名称 *</span>
          <input v-model="form.name" class="adm-input" maxlength="120" placeholder="例如：写真 / 视频" />
        </label>
        <label class="root-field">
          <span class="root-label">路径 *</span>
          <input v-model="form.path" class="adm-input" placeholder="绝对路径或相对库根的路径" />
        </label>
        <label class="root-field">
          <span class="root-label">类型</span>
          <select v-model="form.kind" class="adm-input">
            <option value="root">内容库根（root）</option>
            <option value="thumbs">产物根（thumbs）</option>
          </select>
        </label>
        <label class="root-field root-field--row">
          <span class="root-label">未登录可见</span>
          <button
            class="adm-switch"
            :class="{ 'is-on': form.guestVisible }"
            type="button"
            role="switch"
            :aria-checked="form.guestVisible ? 'true' : 'false'"
            @click="form.guestVisible = !form.guestVisible"
          ></button>
        </label>
        <label class="root-field">
          <span class="root-label">备注</span>
          <textarea v-model="form.note" class="adm-input root-textarea" maxlength="1000" placeholder="选填" />
        </label>
        <p v-if="formError" class="adm-error">{{ formError }}</p>
      </div>
      <template #footer>
        <button class="adm-btn" type="button" @click="formVisible = false">取消</button>
        <button class="adm-btn adm-btn--primary" type="button" :disabled="saving" @click="submit">
          {{ saving ? '保存中…' : '保存' }}
        </button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  adminErrorStatus,
  adminErrorText,
  createRoot,
  deleteRoot,
  getRatingPolicy,
  listRoots,
  setRatingPolicy,
  updateRoot
} from '@/composables/useMediaAdminApi'

const rows = ref([])
const loading = ref(false)
const pageError = ref('')
const q = ref('')

const toggleBusy = ref(null)
const deletingId = ref(null)

const ratingItems = ref([])
const ratingError = ref('')
const ratingBusy = ref({})

const formVisible = ref(false)
const saving = ref(false)
const formError = ref('')
const form = reactive({ id: null, name: '', path: '', kind: 'root', guestVisible: true, note: '' })

const filtered = computed(() => {
  const kw = q.value.trim().toLowerCase()
  if (!kw) return rows.value
  return rows.value.filter(
    (r) => String(r.name || '').toLowerCase().includes(kw) || String(r.path || '').toLowerCase().includes(kw)
  )
})

function toNum(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function kindText(kind) {
  if (kind === 'thumbs') return '产物'
  if (kind === 'root') return '内容'
  return kind || '—'
}

function errorText(err) {
  if (adminErrorStatus(err) === 403) return '没有管理权限（需要站长账号）'
  return adminErrorText(err) || '请求失败，请确认后端已启动'
}

function normalizeRoot(row) {
  return {
    id: row && row.id,
    name: row && row.name,
    path: row && row.path,
    kind: (row && row.kind) || 'root',
    guestVisible: row && row.guestVisible !== false,
    note: (row && row.note) || '',
    exists: !row || row.exists !== false,
    videoCount: row && row.videoCount,
    albumCount: row && row.albumCount,
    photoCount: row && row.photoCount,
    isDefault: !!(row && row.isDefault)
  }
}

async function load() {
  loading.value = true
  pageError.value = ''
  try {
    const res = await listRoots()
    const list = Array.isArray(res) ? res : (res && (res.data || res.list || res.roots)) || []
    rows.value = (Array.isArray(list) ? list : []).filter((r) => r && typeof r === 'object').map(normalizeRoot)
  } catch (err) {
    rows.value = []
    pageError.value = '库根列表加载失败：' + errorText(err)
  } finally {
    loading.value = false
  }
}

async function loadRating() {
  ratingError.value = ''
  try {
    const res = await getRatingPolicy()
    const body = res && res.data && !res.general ? res.data : res
    ratingItems.value = body && Array.isArray(body.items) ? body.items : []
  } catch (err) {
    ratingItems.value = []
    if (adminErrorStatus(err) !== 404 && adminErrorStatus(err) !== 403) {
      ratingError.value = '分级策略读取失败：' + errorText(err)
    }
  }
}

async function toggleGuest(row) {
  if (toggleBusy.value != null) return
  toggleBusy.value = row.id
  const next = !row.guestVisible
  try {
    await updateRoot(row.id, { guestVisible: next })
    row.guestVisible = next
    ElMessage.success(next ? '已设为未登录可见' : '已设为仅登录可见')
  } catch (err) {
    ElMessage.error('保存失败：' + errorText(err))
  } finally {
    toggleBusy.value = null
  }
}

async function toggleRating(item) {
  if (ratingBusy.value[item.value]) return
  const next = !item.guestVisible
  ratingBusy.value = { ...ratingBusy.value, [item.value]: true }
  try {
    const res = await setRatingPolicy({ [item.value]: next })
    const body = res && res.data && !res.data.general ? res.data : res
    if (body && Array.isArray(body.items)) ratingItems.value = body.items
    else await loadRating()
    ElMessage.success((next ? '已设为未登录可见：' : '已设为仅登录可见：') + (item.label || item.value))
  } catch (err) {
    ElMessage.error('保存失败：' + errorText(err))
  } finally {
    ratingBusy.value = { ...ratingBusy.value, [item.value]: false }
  }
}

function openCreate() {
  form.id = null
  form.name = ''
  form.path = ''
  form.kind = 'root'
  form.guestVisible = true
  form.note = ''
  formError.value = ''
  formVisible.value = true
}

function openEdit(row) {
  form.id = row.id
  form.name = row.name || ''
  form.path = row.path || ''
  form.kind = row.kind || 'root'
  form.guestVisible = row.guestVisible !== false
  form.note = row.note || ''
  formError.value = ''
  formVisible.value = true
}

async function submit() {
  const name = String(form.name || '').trim()
  const path = String(form.path || '').trim()
  if (!name) {
    formError.value = '名称不能为空'
    return
  }
  if (!path) {
    formError.value = '路径不能为空'
    return
  }
  saving.value = true
  formError.value = ''
  try {
    const payload = {
      name,
      path,
      kind: form.kind || 'root',
      guestVisible: !!form.guestVisible,
      note: form.note || ''
    }
    if (form.id != null) await updateRoot(form.id, payload)
    else await createRoot(payload)
    ElMessage.success(form.id != null ? '已保存' : '已新增')
    formVisible.value = false
    await load()
  } catch (err) {
    formError.value = '保存失败：' + errorText(err)
  } finally {
    saving.value = false
  }
}

async function handleDelete(row) {
  try {
    await ElMessageBox.confirm(
      `确认删除库根「${row.name}」？仍有 ${toNum(row.videoCount)} 视频 / ${toNum(row.albumCount)} 相册 / ${toNum(row.photoCount)} 照片引用时后端会拒绝。`,
      '删除库根',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
  } catch (e) {
    return
  }
  deletingId.value = row.id
  try {
    await deleteRoot(row.id)
    ElMessage.success('已删除')
    await load()
  } catch (err) {
    ElMessage.error('删除失败：' + (adminErrorText(err) || '仍有引用或后端拒绝'))
  } finally {
    deletingId.value = null
  }
}

onMounted(() => {
  load()
  loadRating()
})
</script>

<style scoped lang="scss">
.roots-page {
  display: flex;
  flex-direction: column;
  gap: var(--m-space-3);
}

.roots-row {
  grid-template-columns: minmax(120px, 1fr) minmax(180px, 1.8fr) 92px 78px 118px 150px;
}

.roots-row .adm-tag + .adm-tag {
  margin-left: 4px;
}

.roots-tip {
  margin: 10px 2px 0;
  color: var(--fg-dim);
  font-size: 11.5px;
}
.roots-tip a {
  color: var(--accent);
}

.rating-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 22px;
  padding: 4px 2px;
}

.rating-item {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
}

.rating-name {
  color: var(--fg);
}

.root-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.root-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.root-field--row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.root-label {
  font-size: 12px;
  color: var(--fg-dim);
}

.root-form .adm-input {
  width: 100%;
  box-sizing: border-box;
}

select.adm-input {
  height: 30px;
}

.root-textarea {
  height: 76px;
  padding: 8px 10px;
  resize: vertical;
  font-family: inherit;
}

@media (max-width: 820px) {
  .roots-row {
    grid-template-columns: minmax(90px, 1fr) minmax(120px, 1.2fr) 64px 56px 90px 120px;
    font-size: 11.5px;
  }
}
</style>
