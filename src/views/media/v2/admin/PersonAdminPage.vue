<!--
  PersonAdminPage.vue —— v2 管理后台 · 人物管理

  契约（后端 qtools-media MediaAdminController#persons，与旧管理端同源）：
    GET    /api/media/admin/persons?q=&page=&size=  → { rows:[personNode], total, page, size }
             personNode 含 id/name/alias/note/avatarUrl/avatarKind/avatarRef/gender/birthday/
             useCount/videoCount/albumCount/photoCount/isPlaceholder
    POST   /api/media/admin/persons    { name, alias?, note?, gender?, birthday? }（重名 409）
    PUT    /api/media/admin/persons/{id}  字段出现即覆盖，显式 null = 清空
    DELETE /api/media/admin/persons/{id}  仍被引用 → 400，msg 带 videoCount / albumCount

  刻意不做：换头像（人物详情页已有 PersonAvatarDialog）、默认封面四视图（poster/hero/masonry/compact）。
  这两块都要预览交互，留到合同 §3 TODO，先把列表/资料/删除跑通。
-->
<template>
  <section class="adm-card">
    <div class="adm-head">
      <h2 class="adm-title">人物管理</h2>
      <span class="adm-sub">共 {{ total }} 位{{ q ? '（已按「' + q + '」过滤）' : '' }}</span>
      <div class="adm-actions">
        <input
          v-model="qInput"
          class="adm-input adm-input--search"
          type="search"
          placeholder="名称 / 别名"
          @keydown.enter.prevent="applySearch"
          @search="applySearch"
        />
        <button class="adm-btn" type="button" @click="applySearch">搜索</button>
        <button class="adm-btn" type="button" :disabled="loading" @click="load">
          {{ loading ? '加载中…' : '刷新' }}
        </button>
        <button class="adm-btn adm-btn--primary" type="button" @click="openCreate">新建人物</button>
      </div>
    </div>

    <p v-if="pageError" class="adm-error">{{ pageError }}</p>

    <div class="adm-table persons-table">
      <div class="adm-row adm-row--head persons-row">
        <span class="adm-cell">人物</span>
        <span class="adm-cell adm-cell--num">视频</span>
        <span class="adm-cell adm-cell--num">相册</span>
        <span class="adm-cell adm-cell--num">照片</span>
        <span class="adm-cell">资料</span>
        <span class="adm-cell adm-cell--ops">操作</span>
      </div>

      <div v-for="row in rows" :key="row.id" class="adm-row persons-row">
        <span class="adm-cell person-cell">
          <span class="person-ava" :class="{ 'person-ava--empty': !row.avatarUrl }">
            <img v-if="row.avatarUrl" :src="row.avatarUrl" :alt="row.name" loading="lazy" />
            <span v-else>{{ initialOf(row) }}</span>
          </span>
          <span class="person-meta">
            <span class="person-name" :title="row.name">
              {{ row.name || '—' }}
              <em v-if="row.alias" class="person-alias">（{{ row.alias }}）</em>
            </span>
            <span class="person-id">#{{ row.id }}<template v-if="row.isPlaceholder"> · 容器</template></span>
          </span>
        </span>
        <span class="adm-cell adm-cell--num">{{ toNum(row.videoCount) }}</span>
        <span class="adm-cell adm-cell--num">{{ toNum(row.albumCount) }}</span>
        <span class="adm-cell adm-cell--num">{{ toNum(row.photoCount) }}</span>
        <span class="adm-cell adm-muted" :title="profileText(row)">{{ profileText(row) }}</span>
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
        {{ q ? '没有匹配的人物，换个关键词试试' : '还没有人物' }}
      </div>
    </div>

    <div v-if="total > pageSize" class="adm-pager">
      <span>第 {{ page }} / {{ maxPage }} 页</span>
      <button class="adm-btn" type="button" :disabled="page <= 1 || loading" @click="goto(page - 1)">上一页</button>
      <button class="adm-btn" type="button" :disabled="page >= maxPage || loading" @click="goto(page + 1)">下一页</button>
    </div>

    <el-dialog
      v-model="formVisible"
      :title="form.id ? '编辑人物' : '新建人物'"
      width="min(520px, 94vw)"
      @closed="formError = ''"
    >
      <div class="person-form">
        <label class="person-field">
          <span class="person-label">名称 *</span>
          <input v-model="form.name" class="adm-input" maxlength="64" placeholder="人物名（站端显示，唯一）" />
        </label>
        <div class="person-grid">
          <label class="person-field">
            <span class="person-label">别名</span>
            <input v-model="form.alias" class="adm-input" maxlength="64" placeholder="选填" />
          </label>
          <label class="person-field">
            <span class="person-label">性别</span>
            <select v-model="form.gender" class="adm-input">
              <option value="">未设置</option>
              <option value="女">女</option>
              <option value="男">男</option>
            </select>
          </label>
        </div>
        <label class="person-field">
          <span class="person-label">生日</span>
          <input v-model="form.birthday" class="adm-input" type="date" />
        </label>
        <label class="person-field">
          <span class="person-label">备注</span>
          <textarea v-model="form.note" class="adm-input person-textarea" maxlength="1000" placeholder="选填；站端人物页显示" />
        </label>
        <p class="person-tip">名称唯一；删除前需先解绑视频/相册归属（后端不会级联删除）。</p>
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
  createPerson,
  deletePerson,
  listPersons,
  normalizePage,
  updatePerson
} from '@/composables/useMediaAdminApi'

const rows = ref([])
const total = ref(0)
const loading = ref(false)
const pageError = ref('')

const qInput = ref('')
const q = ref('')
const page = ref(1)
const pageSize = 20

const formVisible = ref(false)
const saving = ref(false)
const formError = ref('')
const form = reactive({ id: null, name: '', alias: '', gender: '', birthday: '', note: '' })
const deletingId = ref(null)

const maxPage = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))

function toNum(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function initialOf(row) {
  const s = String((row && row.name) || '').trim()
  return s ? s.slice(0, 1) : '?'
}

function profileText(row) {
  const parts = []
  if (row.gender) parts.push(row.gender)
  if (row.birthday) parts.push(row.birthday)
  return parts.length ? parts.join(' · ') : '—'
}

function errorText(err) {
  const status = adminErrorStatus(err)
  if (status === 403) return '没有管理权限（需要站长账号）'
  if (status === 409) return '人物名已存在，换一个'
  return adminErrorText(err) || '请求失败，请确认后端已启动'
}

async function load() {
  loading.value = true
  pageError.value = ''
  try {
    const res = await listPersons({ q: q.value, page: page.value, size: pageSize })
    const norm = normalizePage(res)
    rows.value = norm.rows
    total.value = norm.total
    const maxP = Math.max(1, Math.ceil(total.value / pageSize))
    if (page.value > maxP) {
      page.value = maxP
      return load()
    }
  } catch (err) {
    rows.value = []
    total.value = 0
    pageError.value = '人物列表加载失败：' + errorText(err)
  } finally {
    loading.value = false
  }
}

function applySearch() {
  q.value = qInput.value.trim()
  page.value = 1
  load()
}

function goto(p) {
  const next = Math.min(Math.max(1, Number(p) || 1), maxPage.value)
  if (next === page.value) return
  page.value = next
  load()
}

function openCreate() {
  form.id = null
  form.name = ''
  form.alias = ''
  form.gender = ''
  form.birthday = ''
  form.note = ''
  formError.value = ''
  formVisible.value = true
}

function openEdit(row) {
  form.id = row.id
  form.name = row.name || ''
  form.alias = row.alias || ''
  form.gender = row.gender || ''
  form.birthday = row.birthday || ''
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
  const payload = {
    name,
    alias: form.alias ? form.alias : null,
    gender: form.gender ? form.gender : null,
    birthday: form.birthday ? form.birthday : null,
    note: form.note ? form.note : null
  }
  saving.value = true
  formError.value = ''
  try {
    if (form.id != null) await updatePerson(form.id, payload)
    else await createPerson(payload)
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
    ? `「${row.name}」还有 ${toNum(row.videoCount)} 部视频 / ${toNum(row.albumCount)} 本相册引用，后端会拒绝删除；确认继续？`
    : `确认删除人物「${row.name}」？删除后不可恢复。`
  try {
    await ElMessageBox.confirm(tip, '删除人物', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch (e) {
    return
  }
  deletingId.value = row.id
  try {
    await deletePerson(row.id)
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
.persons-row {
  grid-template-columns: minmax(220px, 1.8fr) 64px 64px 70px minmax(120px, 1fr) 140px;
}

.person-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.person-ava {
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  border-radius: var(--m-radius-sm);
  overflow: hidden;
  background: var(--bg-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  color: var(--fg-dim);

  &.person-ava--empty {
    background: linear-gradient(135deg, #3a2b4a, #22303f);
    color: #fff;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.person-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.35;
}

.person-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--fg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.person-alias {
  font-style: normal;
  color: var(--fg-dim);
  font-size: 12px;
  font-weight: 400;
}

.person-id {
  font-size: 11px;
  color: var(--fg-dim);
}

.person-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.person-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.person-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.person-label {
  font-size: 12px;
  color: var(--fg-dim);
}

.person-form .adm-input {
  width: 100%;
  box-sizing: border-box;
}

.person-textarea {
  height: 84px;
  padding: 8px 10px;
  resize: vertical;
  font-family: inherit;
}

.person-tip {
  margin: 0;
  color: var(--fg-dim);
  font-size: 11.5px;
  line-height: 1.5;
}

@media (max-width: 720px) {
  .persons-row {
    grid-template-columns: minmax(150px, 1.6fr) 48px 48px 54px minmax(90px, 1fr) 110px;
    font-size: 12px;
  }

  .person-grid {
    grid-template-columns: 1fr;
  }
}
</style>
