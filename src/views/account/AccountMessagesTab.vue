<!--
  AccountMessagesTab.vue —— 个人中心「消息」tab
  当前没有消息通知后端，按 30aitool 账号页结构展示说明 + 空态占位（不造假数据）。
-->
<script setup>
import { ChatDotRound } from '@element-plus/icons-vue'
import AccountEmpty from './AccountEmpty.vue'
</script>

<template>
  <div class="acct-tab-body" data-testid="messages-placeholder">
    <div class="acct-intro-row">
      <p class="acct-intro">审核结果、系统公告与站长通知会出现在这里。</p>
      <span class="acct-soon">暂未开放</span>
    </div>
    <AccountEmpty
      :icon="ChatDotRound"
      title="暂无消息"
      desc="消息通知尚未接入，开放后会在这里显示审核结果与系统通知。"
    />
  </div>
</template>

<style scoped lang="scss">
@use '../account.scss';
</style>
