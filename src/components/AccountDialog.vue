<!--
  AccountDialog.vue —— 全站唯一的个人中心居中弹窗（m05094：取消 /me 整页，改为弹窗并保留 URL 参数）
  挂载点：layouts/AppShell.vue 只挂一次（内部 Teleport 到 body）。
  打开方式：
    · 侧栏「个人中心」/ 移动端顶部「我的」→ useAccountDialog().openAccountDialog()
    · 直接访问 ?account=<tab>（刷新 / 分享 / 旧 /me 链接重定向）也打开对应 tab
  URL：打开/切 tab 时 ?account=profile|messages|favorites|history|security；关闭只去掉 account，保留其它 query。
  形态：宽 720px、最高 86vh、面板头部固定 + 内容区内部滚动；点遮罩 / × / Esc 关闭，底层页面与滚动位置不动。
  内容：沿用 30aitool 风格的 5 tab（个人资料 / 消息 / 收藏 / 历史 / 账号设置），未登录显示 AccountGuestCard。
  m05652：已登录的 5 tab 共用一个固定高度的窗体（min(800px, 86vh)）；tab 切换只替换中间内容，
    不再随内容变高变矮导致整个弹窗上下跳；切换过的 tab 在本次打开期间由 KeepAlive 缓存（不重复请求），
    切换时内容区滚回顶部；关闭弹窗即销毁缓存，下次打开仍取最新数据。
-->
<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Camera, ChatDotRound, Clock, Setting, Star, User } from '@element-plus/icons-vue'
import { useAppAuth } from '@/composables/useAppAuth'
import { useAuthDialog } from '@/composables/useAuthDialog'
import { useAccountDialog } from '@/composables/useAccountDialog'
import AccountGuestCard from '@/components/AccountGuestCard.vue'
import AccountProfileTab from '@/views/account/AccountProfileTab.vue'
import AccountMessagesTab from '@/views/account/AccountMessagesTab.vue'
import AccountFavoritesTab from '@/views/account/AccountFavoritesTab.vue'
import AccountHistoryTab from '@/views/account/AccountHistoryTab.vue'
import AccountSecurityTab from '@/views/account/AccountSecurityTab.vue'

const { state } = useAppAuth()
const { state: authDialogState } = useAuthDialog()
const { isOpen, activeKey, setAccountTab, closeAccountDialog } = useAccountDialog()

const TABS = [
  { key: 'profile', label: '个人资料', icon: User, component: AccountProfileTab },
  { key: 'messages', label: '消息', icon: ChatDotRound, component: AccountMessagesTab },
  { key: 'favorites', label: '收藏', icon: Star, component: AccountFavoritesTab },
  { key: 'history', label: '历史', icon: Clock, component: AccountHistoryTab },
  { key: 'security', label: '账号设置', icon: Setting, component: AccountSecurityTab }
]

const visible = computed(() => isOpen.value)
const activeTab = computed(() => TABS.find((tab) => tab.key === activeKey.value) || TABS[0])
const displayName = computed(() => {
  const user = state.user || {}
  return String(user.nickname || user.username || '')
})
const avatarText = computed(() => {
  const name = displayName.value.trim()
  return name ? Array.from(name)[0].toUpperCase() : '?'
})

function onAvatarClick() {
  ElMessage.info('头像修改暂未开放')
}

/* ================================================================ 模态外壳：遮罩 / Esc / 焦点 / 滚动锁 */
const panelRef = ref(null)
const bodyRef = ref(null)
let triggerEl = null
let bodyOverflowBeforeLock = ''
let openedOnce = false

function onScrimClick(event) {
  if (event.target === event.currentTarget) closeAccountDialog()
}

function onKeydown(event) {
  if (!visible.value) return
  // 登录弹窗（z-index 300）盖在个人中心弹窗（290）上方时，键盘交互归登录弹窗处理
  if (authDialogState.open) return
  if (event.key === 'Escape') {
    event.stopPropagation()
    event.preventDefault()
    closeAccountDialog()
    return
  }
  if (event.key !== 'Tab') return
  const panel = panelRef.value
  if (!panel) return
  const focusables = Array.from(panel.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter((el) => el.getClientRects().length > 0)
  if (!focusables.length) return
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  const active = document.activeElement
  if (active === panel) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
    return
  }
  const inside = panel.contains(active)
  if (event.shiftKey && (active === first || !inside)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || !inside)) {
    event.preventDefault()
    first.focus()
  }
}

watch(visible, async (open) => {
  if (open) {
    openedOnce = true
    triggerEl = typeof document !== 'undefined' ? document.activeElement : null
    bodyOverflowBeforeLock = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeydown, true)
    await nextTick()
    if (panelRef.value) panelRef.value.focus()
    return
  }
  if (!openedOnce) return
  window.removeEventListener('keydown', onKeydown, true)
  document.body.style.overflow = bodyOverflowBeforeLock
  const back = triggerEl
  triggerEl = null
  if (back && typeof back.focus === 'function' && document.body.contains(back)) back.focus()
}, { immediate: true })

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  if (visible.value) document.body.style.overflow = bodyOverflowBeforeLock
})

/* ================================================================ tab 切换（m05652） */
// 内容区是同一个滚动容器：从滚动过的列表切到另一个 tab 时浏览器不会自动归零
// （缓存过的 tab 高度不变，旧 scrollTop 会原样保留，看起来像落在新 tab 的中段）。
// 这里在每次 tab 变化后把内容区滚回顶部——只切 tab，不动底层页面。
watch(activeKey, async () => {
  await nextTick()
  if (bodyRef.value) bodyRef.value.scrollTop = 0
})
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="qt-acct-dialog" data-testid="account-dialog" @click="onScrimClick">
      <div
        ref="panelRef"
        class="qt-acct-dialog__panel"
        :class="{ 'qt-acct-dialog__panel--guest': !state.token }"
        role="dialog"
        aria-modal="true"
        aria-labelledby="qt-acct-dialog-title"
        tabindex="-1"
        data-testid="account-dialog-panel"
      >
        <div class="qt-acct-dialog__head">
          <h2 id="qt-acct-dialog-title" class="qt-acct-dialog__title">个人中心</h2>
          <button
            type="button"
            class="qt-acct-dialog__close"
            aria-label="关闭个人中心弹窗"
            title="关闭"
            data-testid="account-dialog-close"
            @click="closeAccountDialog"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div ref="bodyRef" class="qt-acct-dialog__body">
          <div class="acct-page" data-testid="account-page">
            <template v-if="state.token">
              <section class="acct-hero" aria-label="账号信息">
                <div class="acct-hero__avatar-wrap">
                  <span class="acct-hero__avatar" aria-hidden="true">{{ avatarText }}</span>
                  <button
                    type="button"
                    class="acct-hero__camera"
                    aria-label="修改头像（暂未开放）"
                    title="头像修改暂未开放"
                    data-testid="avatar-edit"
                    @click="onAvatarClick"
                  >
                    <el-icon :size="15"><Camera /></el-icon>
                  </button>
                </div>
                <h3 class="acct-hero__name" data-testid="account-display-name">{{ displayName || '未命名用户' }}</h3>
              </section>

              <nav class="acct-tabs" role="tablist" aria-label="个人中心导航">
                <button
                  v-for="tab in TABS"
                  :key="tab.key"
                  type="button"
                  role="tab"
                  class="acct-tab"
                  :class="{ 'is-active': activeKey === tab.key }"
                  :aria-selected="activeKey === tab.key"
                  :data-testid="'account-tab-' + tab.key"
                  @click="setAccountTab(tab.key)"
                >
                  <el-icon class="acct-tab__icon" :size="15"><component :is="tab.icon" /></el-icon>
                  <span>{{ tab.label }}</span>
                </button>
              </nav>

              <section class="acct-panel" role="tabpanel" :aria-label="activeTab.label">
                <!-- m05652：KeepAlive 只缓存本次打开期间的 tab 状态与列表数据（不再切一次就 remount + 重新请求）；
                     关闭弹窗时整个弹窗随 v-if 销毁，缓存一并释放，下次打开仍是新数据。 -->
                <KeepAlive>
                  <component :is="activeTab.component" :key="activeKey" />
                </KeepAlive>
              </section>
            </template>

            <template v-else>
              <AccountGuestCard />
            </template>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
@use '../views/account.scss';

.qt-acct-dialog {
  position: fixed;
  inset: 0;
  z-index: 290; /* 高于外壳（60/70/80），低于登录弹窗（300） */
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  box-sizing: border-box;
  background-color: rgba(0, 0, 0, 0.45);
  overscroll-behavior: contain;
}

.qt-acct-dialog__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 720px;
  /* m05652：已登录 tab 窗体固定高度（上限 800px / 86vh）。此前只设 max-height、高度随内容走，
     居中后切换 tab（及列表 loading → 数据到达）会让整个弹窗上下跳最多 120px 左右。
     固定后各 tab 共用同一外框，只有中间内容区在变（内部滚动）。 */
  height: min(800px, 86vh);
  max-height: 86vh;
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-lg);
  background-color: var(--qt-bg-elevated);
  color: var(--qt-text-primary);
  box-shadow: var(--qt-shadow-pop);
  overflow: hidden;
}
.qt-acct-dialog__panel:focus {
  outline: none;
}
/* 未登录（访客卡）没有 tab 切换，保留自适应高度，不撑出一个空窗体 */
.qt-acct-dialog__panel--guest {
  height: auto;
}

.qt-acct-dialog__head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 12px 10px 24px;
  border-bottom: 1px solid var(--qt-border);
}
.qt-acct-dialog__title {
  margin: 0;
  font-size: 16px;
  line-height: 1.4;
  font-weight: 600;
  color: var(--qt-text-primary);
}
.qt-acct-dialog__close {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background-color: transparent;
  color: var(--qt-text-secondary);
  font-family: inherit;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.16s, color 0.16s;
}
.qt-acct-dialog__close:hover {
  background-color: var(--qt-bg-hover);
  color: var(--qt-text-primary);
}
.qt-acct-dialog__close:focus-visible {
  outline: 2px solid var(--qt-primary);
  outline-offset: 2px;
}

.qt-acct-dialog__body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 0 16px 20px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.qt-acct-dialog__body .acct-page {
  padding-bottom: 24px;
}
.qt-acct-dialog__body .acct-hero {
  padding: 20px 0 18px;
}
/* tab 条滚动后吸顶，长列表（收藏/历史）仍可随时切 tab */
.qt-acct-dialog__body .acct-tabs {
  position: sticky;
  top: 0;
  z-index: 2;
  background-color: var(--qt-bg-elevated);
}

@media (max-width: 640px) {
  .qt-acct-dialog {
    padding: 10px;
  }
  .qt-acct-dialog__panel {
    max-height: calc(100vh - 20px);
  }
  .qt-acct-dialog__head {
    padding: 6px 4px 6px 14px;
  }
  .qt-acct-dialog__title {
    font-size: 15px;
  }
  .qt-acct-dialog__body {
    padding: 0 2px 12px;
  }
  .qt-acct-dialog__body .acct-page {
    padding: 0 14px 24px;
  }
  .qt-acct-dialog__body .acct-hero {
    padding: 16px 0 14px;
  }
}
</style>
