<!-- 每日大赛个人中心：历史（仅视频观看记录，不再混入工具使用记录） -->
<script setup>
import AccountVideoList from '@/views/account/AccountVideoList.vue'
</script>

<template>
  <div class="acct-tab-body history-tab" data-testid="history-tab">
    <AccountVideoList
      key="hist-videos"
      kind="seen"
      test-id="hist-videos"
      intro="看过的每日大赛内容会按最近观看时间排列。"
      badge="仅每日大赛"
      time-label="看过"
      empty-title="暂无观看记录"
      empty-desc="在每日大赛里点开任意内容后，会出现在这里。"
      link-to="/mrds"
      link-text="去每日大赛看看"
    />
  </div>
</template>

<style scoped lang="scss">
@use '../views/account.scss';
</style>
