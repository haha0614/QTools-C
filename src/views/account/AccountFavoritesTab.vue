<!--
  AccountFavoritesTab.vue —— 个人中心「收藏」tab
  结构（参照 30aitool 收藏页）：二级子 tab「工具」「视频」，默认工具（优先展示工具；tab 名不带「收藏的」前缀）。
    · 工具：/api/tool/web/tool-favorites（与首页 / 全部工具页的卡片星标同一份数据）
    · 视频：每日大赛内容（/api/tool/web/user-items?kind=fav）
  目前只有这两类收藏；资源 / Skill / 文章收藏暂未开放，不展示假数据。
-->
<script setup>
import { computed, ref } from 'vue'
import AccountSubTabs from './AccountSubTabs.vue'
import AccountVideoList from './AccountVideoList.vue'
import AccountToolList from './AccountToolList.vue'
import { useToolAccess } from '@/composables/useToolAccess'

const SUB_TABS = [
  { key: 'tools', label: '工具' },
  { key: 'videos', label: '视频' }
]
const sub = ref('tools')
// 2027-01-01 工具可见权限：每日大赛不可见时，「视频」子 tab 与空态里的「去每日大赛看看」入口一并收起
const { state: toolAccessState } = useToolAccess()
const mrdsVisible = computed(() => !toolAccessState.loaded || toolAccessState.routes.includes('/tool/mrds'))
const subTabs = computed(() => SUB_TABS.filter((t) => t.key !== 'videos' || mrdsVisible.value))
</script>

<template>
  <div class="acct-tab-body fav-tab" data-testid="favorites-tab">
    <AccountSubTabs v-model="sub" :tabs="subTabs" />

    <AccountVideoList
      v-if="sub === 'videos'"
      key="fav-videos"
      kind="fav"
      test-id="fav-videos"
      intro="收藏的每日大赛内容会出现在这里。"
      badge="仅每日大赛"
      time-label="收藏于"
      empty-title="暂无收藏"
      empty-desc="在每日大赛里点卡片右上角的 ☆ 收藏后，会出现在这里。"
      :link-to="mrdsVisible ? '/tool/mrds' : ''"
      link-text="去每日大赛看看"
    />

    <AccountToolList
      v-else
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
