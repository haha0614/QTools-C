<!--
  AccountHistoryTab.vue —— 个人中心「历史」tab（原「积分」占位改为真实历史）
  结构（与收藏 tab 类似）：二级子 tab「工具」「视频」，默认工具（优先展示工具；tab 名不带「观看记录 / 使用记录」尾缀）。
    · 工具：工具使用记录（/api/tool/web/tool-history，按工具去重：最近使用时间 + 使用次数）
    · 视频：视频观看记录（每日大赛看过内容，/api/tool/web/user-items?kind=seen，按最近看过时间倒序）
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
  <div class="acct-tab-body history-tab" data-testid="history-tab">
    <AccountSubTabs v-model="sub" :tabs="subTabs" />

    <AccountVideoList
      v-if="sub === 'videos'"
      key="hist-videos"
      kind="seen"
      test-id="hist-videos"
      intro="看过的每日大赛内容会按最近观看时间排列。"
      badge="仅每日大赛"
      time-label="看过"
      empty-title="暂无观看记录"
      empty-desc="在每日大赛里点开任意内容后，会出现在这里。"
      :link-to="mrdsVisible ? '/tool/mrds' : ''"
      link-text="去每日大赛看看"
    />

    <AccountToolList
      v-else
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
