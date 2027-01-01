<!--
  MrdsAccountDialog.vue —— 每日大赛独立页的个人中心弹窗
  与工具站 AccountDialog 同结构、同视觉（5 tab：个人资料 / 消息 / 收藏 / 历史 / 账号设置），
  但收藏/历史只展示每日大赛视频，不依赖工具站页面与 useToolAccess；URL 仍由 ?account=<tab> 驱动。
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
import AccountSecurityTab from '@/views/account/AccountSecurityTab.vue'
import MrdsFavoritesTab from './MrdsFavoritesTab.vue'
import MrdsHistoryTab from './MrdsHistoryTab.vue'

const { state } = useAppAuth()
const { state: authDialogState } = useAuthDialog()
const { isOpen, activeKey, setAccountTab, closeAccountDialog } = useAccountDialog()

const TABS = [
  { key: 'profile', label: '个人资料', icon: User, component: AccountProfileTab },
  { key: 'messages', label: '消息', icon: ChatDotRound, component: AccountMessagesTab },
  { key: 'favorites', label: '收藏', icon: Star, component: MrdsFavoritesTab },
  { key: 'history', label: '历史', icon: Clock, component: MrdsHistoryTab },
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
                <KeepAlive>
                  <component
                    :is="activeTab.component"
                    :key="activeKey"
                    v-bind="activeKey === 'security' ? { homePath: '/mrds' } : {}"
                  />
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
  z-index: 290;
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
