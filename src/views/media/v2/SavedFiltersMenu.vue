<!--
  SavedFiltersMenu.vue —— 媒体库 v2 · 保存的筛选（工具栏书签按钮 + 弹层）
  对照旧站 video/SavedFilters.vue：同一套接口，但放在工具栏而不是筛选抽屉底部。
  契约：GET /api/media/filters → [{id,name,params}]；POST {name,params}（同名覆盖）；DELETE /filters/{id}。
  交互：点条目应用（emit apply），右侧 × 就地二次确认后 emit remove；底部「保存当前筛选」展开输入框，默认名由父级给。
  异常由父级 toast，本组件只负责展示 error（例如接口不可用）。
-->
<template>
  <div class="sfm" :class="{ 'is-open': open }">
    <button
      class="tb-btn"
      type="button"
      :class="{ 'is-active': open }"
      :title="items.length ? `保存的筛选（${items.length}）` : '保存的筛选'"
      aria-label="保存的筛选"
      @click="toggle"
    >
      <el-icon :size="16"><Collection /></el-icon>
      <span v-if="items.length" class="sfm-count">{{ items.length }}</span>
    </button>

    <div v-if="open" class="sfm-pop" role="dialog" aria-label="保存的筛选">
      <div class="sfm-head">
        <span class="sfm-title">保存的筛选</span>
        <button v-if="!formOpen" class="sfm-mini" type="button" @click="openForm">保存当前</button>
      </div>

      <p v-if="error" class="sfm-note sfm-note--warn">{{ error }}</p>

      <form v-if="formOpen" class="sfm-form" @submit.prevent="confirmSave">
        <input
          ref="nameEl"
          v-model="nameInput"
          class="sfm-input"
          type="text"
          maxlength="60"
          autocomplete="off"
          spellcheck="false"
          placeholder="筛选名称"
          @keydown.esc.stop.prevent="closeForm"
        />
        <button class="sfm-mini sfm-mini--primary" type="submit">保存</button>
        <button class="sfm-mini" type="button" @click="closeForm">取消</button>
      </form>

      <p v-if="loading && !items.length" class="sfm-note">正在读取…</p>
      <p v-else-if="!items.length" class="sfm-note">还没有保存的筛选。调好条件后点「保存当前」。</p>
      <ul v-else class="sfm-list">
        <li v-for="it in items" :key="it.id" class="sfm-item">
          <button class="sfm-apply" type="button" :title="'应用「' + it.name + '」'" @click="apply(it)">
            <span class="sfm-name">{{ it.name }}</span>
            <em v-if="condCount(it)">{{ condCount(it) }} 项</em>
          </button>
          <template v-if="pendingId === it.id">
            <button class="sfm-mini sfm-mini--danger" type="button" @click="confirmDelete(it)">删除</button>
            <button class="sfm-mini" type="button" @click="pendingId = ''">取消</button>
          </template>
          <button v-else class="sfm-del" type="button" :title="'删除 ' + it.name" @click="pendingId = it.id">×</button>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup>
import { nextTick, ref } from 'vue'
import { Collection } from '@element-plus/icons-vue'

const props = defineProps({
  items: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  suggestName: { type: String, default: '' }
})
const emit = defineEmits(['apply', 'save', 'remove'])

const open = ref(false)
const formOpen = ref(false)
const nameInput = ref('')
const nameEl = ref(null)
const pendingId = ref('')

function toggle() {
  open.value = !open.value
  if (!open.value) {
    formOpen.value = false
    pendingId.value = ''
  }
}

/** params 里的有效条件数（旧版字段也计入，便于辨认） */
function condCount(item) {
  const p = (item && item.params) || {}
  let n = 0
  if (p.q) n += 1
  for (const k of ['dirs', 'persons', 'studios', 'ratings', 'durs', 'ress', 'tags', 'cats', 'sizes']) {
    if (Array.isArray(p[k])) n += p[k].length
  }
  if (p.unsafe) n += 1
  const f = p.facets
  if (f && typeof f === 'object') for (const k of Object.keys(f)) if (Array.isArray(f[k])) n += f[k].length
  return n
}

function openForm() {
  pendingId.value = ''
  nameInput.value = props.suggestName || ''
  formOpen.value = true
  nextTick(() => {
    if (nameEl.value) {
      nameEl.value.focus()
      nameEl.value.select()
    }
  })
}
function closeForm() {
  formOpen.value = false
  nameInput.value = ''
}
function confirmSave() {
  const name = String(nameInput.value || '').trim()
  if (!name) return
  emit('save', name)
  closeForm()
}
function confirmDelete(it) {
  pendingId.value = ''
  emit('remove', it)
}
function apply(it) {
  emit('apply', it)
  open.value = false
}
</script>

<style scoped lang="scss">
.tb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--fg-dim);
  cursor: pointer;
}
.tb-btn:hover {
  color: var(--fg);
  border-color: var(--line-2);
}
.tb-btn.is-active {
  color: var(--accent);
  border-color: var(--accent);
  background: var(--accent-soft);
}

.sfm {
  position: relative;
  flex: 0 0 auto;
}
.sfm-count {
  position: absolute;
  top: -3px;
  right: -3px;
  min-width: 14px;
  height: 14px;
  padding: 0 3px;
  border-radius: var(--m-radius-sm);
  background: var(--accent-btn);
  color: var(--accent-on);
  font-size: 9px;
  line-height: 14px;
  text-align: center;
}
.sfm-pop {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 30;
  width: 288px;
  padding: var(--m-space-3) var(--m-space-3) var(--m-space-3);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
}
.sfm-head {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  padding-bottom: var(--m-space-2);
  border-bottom: 1px solid var(--line);
  margin-bottom: var(--m-space-2);
}
.sfm-title {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--fg-dim);
}
.sfm-head .sfm-mini {
  margin-left: auto;
}
.sfm-mini {
  padding: var(--m-space-1) var(--m-space-2);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-3);
  color: var(--fg-dim);
  font-size: 12px;
  line-height: 1.2;
  cursor: pointer;
  white-space: nowrap;
}
.sfm-mini:hover {
  border-color: var(--line-2);
  color: var(--fg);
}
.sfm-mini--primary {
  background: var(--accent-btn);
  border-color: var(--accent-btn);
  color: var(--accent-on);
}
.sfm-mini--danger {
  border-color: var(--warn);
  color: var(--warn);
}
.sfm-form {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  padding-bottom: var(--m-space-2);
}
.sfm-input {
  flex: 1;
  min-width: 0;
  padding: var(--m-space-1) var(--m-space-2);
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  color: var(--fg);
  font-size: 12.5px;
  outline: none;
}
.sfm-input:focus {
  border-color: var(--accent);
}
.sfm-note {
  margin: 0;
  padding: 2px 2px var(--m-space-2);
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--fg-dim);
}
.sfm-note--warn {
  color: var(--warn);
}
.sfm-list {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 240px;
  overflow-y: auto;
  scrollbar-width: thin;
}
.sfm-item {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  padding: 2px 0;
}
.sfm-apply {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: var(--m-space-2);
  padding: var(--m-space-2) var(--m-space-2);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg);
  color: var(--fg);
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
}
.sfm-apply:hover {
  border-color: var(--accent);
  background: var(--bg-3);
}
.sfm-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sfm-apply em {
  margin-left: auto;
  flex: 0 0 auto;
  font-style: normal;
  font-size: 11px;
  color: var(--fg-dim);
}
.sfm-del {
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--fg-dim);
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}
.sfm-del:hover {
  border-color: var(--warn);
  color: var(--warn);
}
</style>
