<!--
  AccountFavoritesTab.vue —— 工具站个人中心「收藏」tab
  每日大赛已拆到独立页面 /mrds，这里只保留工具收藏（视频收藏在每日大赛个人中心查看）。
-->
<script setup>
import AccountToolList from './AccountToolList.vue'
</script>

<template>
  <div class="acct-tab-body fav-tab" data-testid="favorites-tab">
    <AccountToolList
      key="fav-tools"
      mode="fav"
      test-id="fav-tools"
      intro="收藏的工具会出现在这里，与首页 / 全部工具页的星标同步。"
      empty-title="暂无收藏的工具"
      empty-desc="在首页或全部工具页点工具卡片右上角的 ☆ 收藏后，会出现在这里。"
      link-to="/tools"
      link-text="去全部工具看看"
    />
  </div>
</template>

<style scoped lang="scss">
@use '../account.scss';
</style>
