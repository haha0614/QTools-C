<!--
  MrdsShell.vue —— 每日大赛独立页面外壳
  用途：替代工具站 AppShell，只保留品牌条 + 主题切换 + 账号入口；不带工具站左侧导航。
  权限：沿用后端 tool_info.route=/tool/mrds 的可见性（登录态 + /api/toolInfo/list 清单）：
        - 未登录 → 登录门禁（点登录/注册打开 AuthLoginDialog）
        - 登录后清单加载中 / 失败 / 不含 /tool/mrds → 对应门禁状态，不渲染内容页
        - 可访问 → 渲染 <router-view>（列表或详情深链）
  全局弹窗：登录悬浮窗 AuthLoginDialog + 独立个人中心 MrdsAccountDialog（收藏/历史只展示每日大赛视频）。
-->
<script setup>
import { computed, ref, watch } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { Moon, Sunny } from '@element-plus/icons-vue'
import BrandMark from '@/components/BrandMark.vue'
import AuthLoginDialog from '@/components/AuthLoginDialog.vue'
import MrdsAccountDialog from './MrdsAccountDialog.vue'
import MrdsLoginGate from './MrdsLoginGate.vue'
import { useAppAuth } from '@/composables/useAppAuth'
import { useAuthDialog } from '@/composables/useAuthDialog'
import { useAccountDialog } from '@/composables/useAccountDialog'
import { useTheme } from '@/composables/useTheme'
import { useToolAccess } from '@/composables/useToolAccess'
import { isNativeShell, openServerPicker } from './nativeShell'

const MRDS_TOOL_ROUTE = '/tool/mrds'
const nativeShell = isNativeShell()

const { state, doLogout } = useAppAuth()
const { openAuthDialog } = useAuthDialog()
const { isOpen: accountDialogOpen, openAccountDialog } = useAccountDialog()
const { isDark, toggleTheme } = useTheme()
const { state: accessState, ensureVisibleTools } = useToolAccess()

const accessChecking = ref(false)
const accessError = ref('')
let accessSeq = 0

async function refreshAccess(force = false) {
  if (!state.token) {
    accessSeq += 1
    accessChecking.value = false
    accessError.value = ''
    return
  }
  const seq = ++accessSeq
  accessChecking.value = true
  accessError.value = ''
  try {
    const access = await ensureVisibleTools({ force })
    if (seq !== accessSeq) return
    if (!access || !access.loaded) {
      accessError.value = '暂时无法检查访问权限，请稍后重试。'
    }
  } finally {
    if (seq === accessSeq) accessChecking.value = false
  }
}

watch(
  () => state.token,
  (token) => {
    if (token) refreshAccess(false)
    else {
      accessSeq += 1
      accessChecking.value = false
      accessError.value = ''
    }
  },
  { immediate: true }
)

const hasAccess = computed(() => Boolean(state.token)
  && accessState.loaded
  && accessState.routes.includes(MRDS_TOOL_ROUTE))

const gateMode = computed(() => {
  if (!state.token) return 'need_login'
  if (accessError.value) return 'error'
  if (accessChecking.value || !accessState.loaded) return 'checking'
  if (!hasAccess.value) return 'no_permission'
  return ''
})

const displayName = computed(() => {
  const user = state.user || {}
  return String(user.nickname || user.username || '')
})
const avatarText = computed(() => {
  const name = displayName.value.trim()
  return name ? Array.from(name)[0].toUpperCase() : '?'
})

function onAccountClick() {
  if (!state.token) {
    openAuthDialog()
    return
  }
  openAccountDialog('profile')
}

async function onSwitchAccount() {
  try {
    await doLogout()
  } catch (err) {
    /* doLogout 内部已兜底清理并触发刷新 */
  }
}
</script>

<template>
  <div class="mrds-shell" :class="{ 'is-account-open': accountDialogOpen }">
    <header class="mrds-header">
      <RouterLink class="mrds-brand" to="/mrds" title="每日大赛">
        <span class="mrds-brand__mark"><BrandMark :size="20" :stroke-width="2" /></span>
        <span class="mrds-brand__text">QTools</span>
      </RouterLink>
      <span class="mrds-header__spacer" />
      <button
        v-if="nativeShell"
        class="mrds-switch"
        type="button"
        title="切换设备"
        aria-label="切换设备"
        data-testid="mrds-switch-server"
        @click="openServerPicker()"
      >切换设备</button>
      <button
        class="mrds-iconbtn"
        type="button"
        :title="isDark ? '切换到浅色模式' : '切换到暗色模式'"
        :aria-label="isDark ? '切换到浅色模式' : '切换到暗色模式'"
        @click="toggleTheme"
      >
        <el-icon :size="18"><component :is="isDark ? Moon : Sunny" /></el-icon>
      </button>
      <button
        v-if="state.token"
        class="mrds-account"
        type="button"
        :class="{ 'is-active': accountDialogOpen }"
        title="个人中心"
        data-testid="mrds-account"
        @click="onAccountClick"
      >
        <span class="mrds-account__avatar" aria-hidden="true">{{ avatarText }}</span>
        <span class="mrds-account__label">{{ displayName || '我的' }}</span>
      </button>
      <button
        v-else
        class="mrds-login"
        type="button"
        data-testid="mrds-login"
        @click="openAuthDialog()"
      >登录</button>
    </header>

    <main class="mrds-main">
      <MrdsLoginGate
        v-if="gateMode"
        :mode="gateMode"
        :username="displayName"
        @login="openAuthDialog()"
        @retry="refreshAccess(true)"
        @logout="onSwitchAccount"
      />
      <RouterView v-else />
    </main>

    <AuthLoginDialog />
    <MrdsAccountDialog />
  </div>
</template>

<style scoped lang="scss">
.mrds-shell {
  /* MrdsTool 的骨架屏定位用到 --qt-rail-w；独立页没有左侧栏，统一归零 */
  --qt-rail-w: 0px;
  min-height: 100vh;
  background-color: var(--qt-bg-page);
  color: var(--qt-text-primary);
  transition: background-color 0.2s, color 0.2s;
}

.mrds-header {
  position: sticky;
  top: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 56px;
  padding: 0 22px;
  padding-top: env(safe-area-inset-top, 0px);
  box-sizing: content-box;
  border-bottom: 1px solid var(--qt-border);
  background-color: var(--qt-bg-card);
  transition: background-color 0.2s, border-color 0.2s;
}

.mrds-brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  color: var(--qt-text-primary);
  text-decoration: none;
}
.mrds-brand__mark {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background-color: var(--qt-primary-soft);
  color: var(--qt-primary);
}
.mrds-brand__text {
  font-family: var(--qt-font-display, "SmileySans", sans-serif);
  font-synthesis: none;
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 0.4px;
  line-height: 1;
  white-space: nowrap;
}

.mrds-header__spacer {
  flex: 1 1 auto;
}

.mrds-iconbtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: var(--qt-radius-sm);
  background-color: transparent;
  color: var(--qt-text-secondary);
  cursor: pointer;
  transition: background-color 0.16s, color 0.16s;
}
.mrds-iconbtn:hover {
  background-color: var(--qt-bg-hover);
  color: var(--qt-text-primary);
}
.mrds-iconbtn:focus-visible {
  outline: 2px solid var(--qt-primary);
  outline-offset: 2px;
}

.mrds-switch {
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-pill);
  background-color: transparent;
  color: var(--qt-text-secondary);
  font-family: inherit;
  font-size: 12px;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 0.16s, color 0.16s, background-color 0.16s;
}
.mrds-switch:hover {
  border-color: var(--qt-border-strong);
  background-color: var(--qt-bg-hover);
  color: var(--qt-text-primary);
}
.mrds-switch:focus-visible {
  outline: 2px solid var(--qt-primary);
  outline-offset: 2px;
}

.mrds-login {
  height: 32px;
  padding: 0 14px;
  border: 1px solid var(--qt-primary);
  border-radius: var(--qt-radius-sm);
  background-color: transparent;
  color: var(--qt-primary);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.16s, color 0.16s, background-color 0.16s;
}
.mrds-login:hover {
  border-color: var(--qt-primary-hover);
  background-color: var(--qt-primary-soft);
  color: var(--qt-primary-hover);
}
.mrds-login:focus-visible {
  outline: 2px solid var(--qt-primary);
  outline-offset: 2px;
}

.mrds-account {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 180px;
  height: 34px;
  padding: 0 10px 0 6px;
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-pill);
  background-color: transparent;
  color: var(--qt-text-primary);
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: background-color 0.16s, border-color 0.16s;
}
.mrds-account:hover,
.mrds-account.is-active {
  border-color: var(--qt-border-strong);
  background-color: var(--qt-bg-hover);
}
.mrds-account:focus-visible {
  outline: 2px solid var(--qt-primary);
  outline-offset: 2px;
}
.mrds-account__avatar {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background-color: var(--qt-primary);
  color: var(--qt-on-primary);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}
.mrds-account__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mrds-main {
  padding: 16px 28px 24px;
  box-sizing: border-box;
}

@media (max-width: 1023.98px) {
  .mrds-header {
    height: 48px;
    padding-left: 14px;
    padding-right: 10px;
  }
  .mrds-brand__text {
    font-size: 16px;
  }
  .mrds-main {
    padding: 12px 16px 24px;
  }
}

@media (max-width: 480px) {
  .mrds-account__label {
    max-width: 72px;
  }
  .mrds-switch {
    padding: 0 8px;
    font-size: 11px;
  }
}
</style>
