<!--
  AccountGuestCard.vue —— 个人中心未登录占位
  用途：未登录时只展示登录引导，不渲染任何账号数据与表单。
-->
<script setup>
import { User } from '@element-plus/icons-vue'
import { useAuthDialog } from '@/composables/useAuthDialog'

// 去登录改为在全站登录悬浮窗内完成（m05094：个人中心是弹窗，去登录不再跳 /login 整页）；
// 登录成功后 useAppAuth 会整页刷新当前 URL（仍带 ?account=...），弹窗自动以已登录状态重新打开。
const { openAuthDialog } = useAuthDialog()

function goLogin() {
  openAuthDialog()
}
</script>

<template>
  <section class="acct-guest" data-testid="account-guest">
    <span class="acct-guest__icon" aria-hidden="true">
      <el-icon :size="24"><User /></el-icon>
    </span>
    <p class="acct-guest__title">未登录</p>
    <p class="acct-guest__text">登录后查看个人资料、消息、收藏、历史与账号设置。</p>
    <el-button type="primary" data-testid="account-guest-login" @click="goLogin">去登录</el-button>
  </section>
</template>

<style scoped>
.acct-guest {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 40px 24px;
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-lg);
  background: var(--qt-bg-card);
  box-shadow: var(--qt-shadow-card);
  text-align: center;
}
.acct-guest__icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--qt-bg-hover);
  color: var(--qt-text-secondary);
}
.acct-guest__title {
  margin: 14px 0 0;
  font-size: 18px;
  line-height: 1.4;
  font-weight: 600;
  color: var(--qt-text-primary);
}
.acct-guest__text {
  margin: 6px 0 18px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--qt-text-secondary);
}
</style>
