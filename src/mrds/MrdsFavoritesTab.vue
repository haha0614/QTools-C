<!-- 每日大赛个人中心：收藏（仅视频，不再混入工具收藏） -->
<script setup>
import AccountVideoList from '@/views/account/AccountVideoList.vue'
</script>

<template>
  <div class="acct-tab-body fav-tab" data-testid="favorites-tab">
    <AccountVideoList
      key="fav-videos"
      kind="fav"
      test-id="fav-videos"
      intro="收藏的每日大赛内容会出现在这里。"
      badge="仅每日大赛"
      time-label="收藏于"
      empty-title="暂无收藏"
      empty-desc="在每日大赛里点卡片右上角的 ☆ 收藏后，会出现在这里。"
      link-to="/mrds"
      link-text="去每日大赛看看"
    />
  </div>
</template>

<style scoped lang="scss">
@use '../views/account.scss';
</style>
