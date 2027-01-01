<!--
  AccountHistoryTab.vue —— 工具站个人中心「历史」tab
  每日大赛已拆到独立页面 /mrds，这里只保留工具使用记录（视频观看记录在每日大赛个人中心查看）。
-->
<script setup>
import AccountToolList from './AccountToolList.vue'
</script>

<template>
  <div class="acct-tab-body history-tab" data-testid="history-tab">
    <AccountToolList
      key="hist-tools"
      mode="history"
      test-id="hist-tools"
      intro="使用过的工具会按最近使用时间排列，并显示使用次数。"
      empty-title="暂无使用记录"
      empty-desc="访问任意工具后，会出现在这里。"
      link-to="/tools"
      link-text="去全部工具看看"
    />
  </div>
</template>

<style scoped lang="scss">
@use '../account.scss';
</style>
