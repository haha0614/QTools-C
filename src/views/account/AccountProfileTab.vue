<!--
  AccountProfileTab.vue —— 个人中心「个人资料」tab
  参照 30aitool 账号页：左侧标签 / 右侧值的信息行；昵称支持 inline 编辑（PUT /api/app/auth/profile）。
  不修改用户名/角色/邮箱；邮箱绑定尚未开放，仅显示「未绑定」。
-->
<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { Right } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useAppAuth } from '@/composables/useAppAuth'
import { useToolAccess } from '@/composables/useToolAccess'

const { state, updateProfile } = useAppAuth()
// 2027-01-01 工具可见权限：每日大赛不在可见清单里时，资料页下方的推广卡整块不渲染（无权限完全隐藏）
const { state: toolAccessState } = useToolAccess()
const mrdsVisible = computed(() => !toolAccessState.loaded || toolAccessState.routes.includes('/tool/mrds'))
const user = computed(() => state.user || {})
const currentNickname = computed(() => String(user.value.nickname || ''))
const roleText = computed(() => {
  const role = String(user.value.role || '').toLowerCase()
  if (role === 'owner') return '站长'
  if (role === 'admin') return '管理员'
  return '普通用户'
})

const editing = ref(false)
const nicknameInput = ref(null)
const form = reactive({ nickname: '', touched: false, saving: false, error: '' })

watch(currentNickname, (value) => {
  if (!editing.value) form.nickname = value
}, { immediate: true })

const trimmed = computed(() => String(form.nickname || '').trim())
const nicknameProblem = computed(() => {
  if (!trimmed.value) return '昵称不能为空'
  if (trimmed.value.length > 64) return '昵称最长 64 个字符'
  return ''
})
const isDirty = computed(() => trimmed.value !== currentNickname.value.trim())
const showProblem = computed(() => form.touched && !!nicknameProblem.value)
const canSave = computed(() => isDirty.value && !nicknameProblem.value && !form.saving.value)

function focusNickname() {
  nextTick(() => {
    const input = nicknameInput.value
    if (input && typeof input.focus === 'function') input.focus()
  })
}
function startEdit() {
  form.nickname = currentNickname.value
  form.touched = false
  form.error = ''
  editing.value = true
  focusNickname()
}
function cancelEdit() {
  if (form.saving) return
  editing.value = false
  form.nickname = currentNickname.value
  form.touched = false
  form.error = ''
}
async function save() {
  if (form.saving) return
  form.touched = true
  if (nicknameProblem.value || !isDirty.value) return
  form.saving = true
  form.error = ''
  try {
    await updateProfile(trimmed.value)
    ElMessage.success('昵称已更新')
    editing.value = false
    form.touched = false
    form.nickname = String(state.user && state.user.nickname ? state.user.nickname : trimmed.value)
  } catch (err) {
    form.error = (err && err.message) || '保存失败，请稍后重试'
  } finally {
    form.saving = false
  }
}
</script>

<template>
  <div class="acct-tab-body" data-testid="account-profile-tab">
    <div class="acct-rows">
      <div class="acct-row">
        <span class="acct-row__label">昵称</span>
        <div class="acct-row__value">
          <template v-if="!editing">
            <span class="acct-row__text" data-testid="profile-nickname-value">{{ currentNickname || '—' }}</span>
            <button type="button" class="acct-linkbtn" data-testid="profile-edit" @click="startEdit">编辑</button>
          </template>
          <div v-else class="acct-editbox">
            <div class="acct-field" :class="{ 'is-invalid': showProblem }">
              <el-input
                ref="nicknameInput"
                id="acct-nickname"
                v-model="form.nickname"
                :maxlength="64"
                show-word-limit
                placeholder="请输入昵称"
                data-testid="profile-nickname"
                @blur="form.touched = true"
                @keyup.enter="save"
              />
              <p v-if="showProblem" class="acct-field__error" role="alert">{{ nicknameProblem }}</p>
            </div>
            <p v-if="form.error" class="acct-alert acct-editbox__error" role="alert">{{ form.error }}</p>
            <div class="acct-editbox__actions">
              <el-button size="small" :disabled="form.saving" data-testid="profile-cancel" @mousedown.prevent @click="cancelEdit">取消</el-button>
              <el-button size="small" type="primary" :loading="form.saving" :disabled="!canSave" data-testid="profile-save" @mousedown.prevent @click="save">保存</el-button>
            </div>
          </div>
        </div>
      </div>
      <div class="acct-row">
        <span class="acct-row__label">用户名</span>
        <div class="acct-row__value" data-testid="profile-username">@{{ user.username || '—' }}</div>
      </div>
      <div class="acct-row">
        <span class="acct-row__label">角色</span>
        <div class="acct-row__value"><span class="acct-chip">{{ roleText }}</span></div>
      </div>
      <div class="acct-row">
        <span class="acct-row__label">邮箱</span>
        <div class="acct-row__value"><span class="acct-muted">未绑定</span></div>
      </div>
      <div class="acct-row">
        <span class="acct-row__label">注册日期</span>
        <div class="acct-row__value" data-testid="profile-created-at">{{ user.createdAt || '—' }}</div>
      </div>
    </div>

    <div v-if="mrdsVisible" class="acct-promo">
      <div class="acct-promo__main">
        <p class="acct-promo__title">每日大赛 <span class="acct-promo__badge">内容工具</span></p>
        <p class="acct-promo__desc">浏览最新内容，收藏会同步到「收藏」标签页。</p>
      </div>
      <RouterLink
        class="acct-promo__btn"
        to="/tool/mrds"
        aria-label="打开每日大赛"
        title="打开每日大赛"
        data-testid="profile-go-mrds"
      >
        <el-icon :size="16"><Right /></el-icon>
      </RouterLink>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '../account.scss';

.acct-editbox__error {
  margin-top: 10px;
}
</style>
