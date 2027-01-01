<!--
  AccountSecurityTab.vue —— 个人中心「账号设置」tab
  参照 30aitool 账号页：账号绑定分组（未开放，按钮禁用占位）、登录与安全（修改密码 inline 展开 + 最近登录）、
  账号管理（注销账号未开放占位 + 退出当前账号）。
  修改密码走 POST /api/app/auth/change-password，成功后其他设备会话退出、当前会话保持登录。
-->
<script setup>
import { computed, nextTick, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAppAuth } from '@/composables/useAppAuth'

const props = defineProps({
  /** 退出登录后跳转的回首页路径：工具站为 /，每日大赛独立页传 /mrds */
  homePath: { type: String, default: '/' }
})

const router = useRouter()
const { state, changePassword, doLogout } = useAppAuth()
const user = computed(() => state.user || {})

const pwdOpen = ref(false)
const oldPwdRef = ref(null)
const loggingOut = ref(false)
const form = reactive({
  oldPassword: '',
  newPassword: '',
  confirmPassword: '',
  touchedOld: false,
  touchedNew: false,
  touchedConfirm: false,
  saving: false,
  error: ''
})

const oldProblem = computed(() => (String(form.oldPassword || '').trim() ? '' : '请输入当前密码'))
const newProblem = computed(() => {
  const value = String(form.newPassword || '')
  if (!value) return '请输入新密码'
  if (value.length < 8) return '密码至少 8 位'
  if (value.length > 64) return '密码最长 64 位'
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return '密码需同时包含字母和数字'
  if (form.oldPassword && value === form.oldPassword) return '新密码不能与当前密码相同'
  return ''
})
const confirmProblem = computed(() => {
  const value = String(form.confirmPassword || '')
  if (!value) return '请再次输入新密码'
  if (value !== form.newPassword) return '两次输入的新密码不一致'
  return ''
})
const showOldProblem = computed(() => form.touchedOld && !!oldProblem.value)
const showNewProblem = computed(() => form.touchedNew && !!newProblem.value)
const showConfirmProblem = computed(() => form.touchedConfirm && !!confirmProblem.value)

const strength = computed(() => {
  const value = String(form.newPassword || '')
  if (!value) return { level: 0, label: '', cls: '' }
  let score = 0
  if (value.length >= 8) score += 1
  if (value.length >= 12) score += 1
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1
  if (/[0-9]/.test(value)) score += 1
  if (/[^A-Za-z0-9]/.test(value)) score += 1
  if (score <= 2) return { level: 1, label: '弱', cls: 'is-weak' }
  if (score <= 4) return { level: 2, label: '中', cls: 'is-medium' }
  return { level: 3, label: '强', cls: 'is-strong' }
})

function resetForm() {
  form.oldPassword = ''
  form.newPassword = ''
  form.confirmPassword = ''
  form.touchedOld = false
  form.touchedNew = false
  form.touchedConfirm = false
  form.error = ''
}
function closePwd() {
  pwdOpen.value = false
  resetForm()
}
function togglePwd() {
  if (form.saving) return
  if (pwdOpen.value) {
    closePwd()
    return
  }
  pwdOpen.value = true
  nextTick(() => {
    const input = oldPwdRef.value
    if (input && typeof input.focus === 'function') input.focus()
  })
}

async function onSubmit() {
  if (form.saving) return
  form.touchedOld = true
  form.touchedNew = true
  form.touchedConfirm = true
  if (oldProblem.value || newProblem.value || confirmProblem.value) return
  form.saving = true
  form.error = ''
  try {
    const result = await changePassword(form.oldPassword, form.newPassword)
    const revoked = result && typeof result.sessionsRevoked === 'number' ? result.sessionsRevoked : 0
    closePwd()
    ElMessage.success(revoked > 0
      ? '密码已修改，其他设备上的 ' + revoked + ' 个会话已退出'
      : '密码已修改')
  } catch (err) {
    form.error = (err && err.message) || '修改密码失败，请稍后重试'
  } finally {
    form.saving = false
  }
}

async function onLogout() {
  if (loggingOut.value) return
  loggingOut.value = true
  try {
    await doLogout()
    ElMessage.success('已退出登录')
    await router.push(props.homePath || '/')
  } catch (err) {
    ElMessage.error((err && err.message) || '退出登录失败，请稍后重试')
  } finally {
    loggingOut.value = false
  }
}
</script>

<template>
  <div class="acct-settings" data-testid="account-settings-tab">
    <header class="acct-settings__head">
      <h2 class="acct-settings__title">账号设置</h2>
      <p class="acct-settings__sub">管理登录方式与账号安全</p>
    </header>

    <h3 class="acct-section-label">账号绑定 <span class="acct-soon">暂未开放</span></h3>
    <div class="acct-list-card">
      <div class="acct-list-row">
        <div class="acct-list-row__main">
          <p class="acct-list-row__title">通知邮箱</p>
          <p class="acct-list-row__state">未绑定</p>
          <p class="acct-list-row__sub">绑定后用于接收通知与账号找回</p>
        </div>
        <div class="acct-list-row__action">
          <el-button size="small" disabled title="邮箱绑定暂未开放" data-testid="bind-email">绑定邮箱</el-button>
        </div>
      </div>
      <div class="acct-list-row">
        <div class="acct-list-row__main">
          <p class="acct-list-row__title">手机号</p>
          <p class="acct-list-row__state">未绑定</p>
          <p class="acct-list-row__sub">绑定后可用于登录与账号找回</p>
        </div>
        <div class="acct-list-row__action">
          <el-button size="small" disabled title="手机号绑定暂未开放" data-testid="bind-phone">绑定手机号</el-button>
        </div>
      </div>
      <div class="acct-list-row">
        <div class="acct-list-row__main">
          <p class="acct-list-row__title">微信</p>
          <p class="acct-list-row__state">未绑定</p>
          <p class="acct-list-row__sub">扫码登录与账号绑定暂未开放</p>
        </div>
        <div class="acct-list-row__action">
          <el-button size="small" disabled title="微信绑定暂未开放" data-testid="bind-wechat">绑定微信</el-button>
        </div>
      </div>
    </div>

    <h3 class="acct-section-label">登录与安全</h3>
    <div class="acct-list-card">
      <div class="acct-list-row">
        <div class="acct-list-row__main">
          <p class="acct-list-row__title">登录账号</p>
        </div>
        <span class="acct-list-row__value">@{{ user.username || '—' }}</span>
      </div>
      <div class="acct-list-row">
        <div class="acct-list-row__main">
          <p class="acct-list-row__title">登录密码</p>
          <p class="acct-list-row__sub">已设置。修改后其他设备上的登录会话会退出，当前设备保持登录。</p>
        </div>
        <div class="acct-list-row__action">
          <button
            type="button"
            class="acct-linkbtn"
            :aria-expanded="pwdOpen ? 'true' : 'false'"
            aria-controls="acct-pwd-panel"
            data-testid="security-toggle-password"
            @click="togglePwd"
          >{{ pwdOpen ? '收起' : '修改密码' }}</button>
        </div>
      </div>
      <div v-if="pwdOpen" id="acct-pwd-panel" class="acct-pwd-panel" data-testid="security-pwd-panel">
        <p class="acct-tip acct-pwd-panel__tip">新密码 8–64 位，需同时包含字母和数字。</p>
        <div class="acct-field" :class="{ 'is-invalid': showOldProblem }">
          <label class="acct-label" for="acct-old-password">当前密码</label>
          <el-input
            ref="oldPwdRef"
            id="acct-old-password"
            v-model="form.oldPassword"
            type="password"
            show-password
            autocomplete="current-password"
            placeholder="请输入当前密码"
            data-testid="security-old-password"
            @blur="form.touchedOld = true"
          />
          <p v-if="showOldProblem" class="acct-field__error" role="alert">{{ oldProblem }}</p>
        </div>
        <div class="acct-pwd-grid">
          <div class="acct-field" :class="{ 'is-invalid': showNewProblem }">
            <label class="acct-label" for="acct-new-password">新密码</label>
            <el-input
              id="acct-new-password"
              v-model="form.newPassword"
              type="password"
              show-password
              autocomplete="new-password"
              placeholder="8–64 位，包含字母和数字"
              data-testid="security-new-password"
              @blur="form.touchedNew = true"
            />
            <p v-if="showNewProblem" class="acct-field__error" role="alert">{{ newProblem }}</p>
            <p v-else-if="strength.level" class="acct-strength" :class="strength.cls" data-testid="security-strength">
              <span class="acct-strength__bars" aria-hidden="true"><i /><i /><i /></span>
              <span>密码强度：{{ strength.label }}</span>
            </p>
          </div>
          <div class="acct-field" :class="{ 'is-invalid': showConfirmProblem }">
            <label class="acct-label" for="acct-confirm-password">确认新密码</label>
            <el-input
              id="acct-confirm-password"
              v-model="form.confirmPassword"
              type="password"
              show-password
              autocomplete="new-password"
              placeholder="再次输入新密码"
              data-testid="security-confirm-password"
              @blur="form.touchedConfirm = true"
            />
            <p v-if="showConfirmProblem" class="acct-field__error" role="alert">{{ confirmProblem }}</p>
          </div>
        </div>
        <p v-if="form.error" class="acct-alert" role="alert">{{ form.error }}</p>
        <div class="acct-actions">
          <el-button :disabled="form.saving" data-testid="security-cancel" @mousedown.prevent @click="togglePwd">取消</el-button>
          <el-button type="primary" :loading="form.saving" data-testid="security-submit" @mousedown.prevent @click="onSubmit">修改密码</el-button>
        </div>
      </div>
      <div class="acct-list-row">
        <div class="acct-list-row__main">
          <p class="acct-list-row__title">最近登录</p>
        </div>
        <span class="acct-list-row__value" data-testid="security-last-login">{{ user.lastLoginAt || '—' }}</span>
      </div>
    </div>

    <h3 class="acct-section-label">账号管理</h3>
    <div class="acct-list-card">
      <div class="acct-list-row">
        <div class="acct-list-row__main">
          <p class="acct-list-row__title">注销账号 <span class="acct-soon">暂未开放</span></p>
          <p class="acct-list-row__sub">账号注销后，个人数据将无法恢复；目前暂未开放，如需注销请联系站长。</p>
        </div>
        <div class="acct-list-row__action">
          <el-button size="small" type="danger" plain disabled title="账号注销暂未开放" data-testid="delete-account">申请注销</el-button>
        </div>
      </div>
    </div>
    <div class="acct-list-card acct-list-card--standalone">
      <div class="acct-list-row">
        <div class="acct-list-row__main">
          <p class="acct-list-row__title">退出当前账号</p>
        </div>
        <div class="acct-list-row__action">
          <el-button size="small" :loading="loggingOut" data-testid="me-logout" @click="onLogout">退出登录</el-button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '../account.scss';

.acct-pwd-panel__tip {
  margin-top: 14px;
}
</style>
