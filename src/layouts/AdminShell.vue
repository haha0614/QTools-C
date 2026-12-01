<!--
  AdminShell.vue —— v2 管理后台外壳（/v2/admin）

  与站端共用 MediaShell 的顶部导航与设计令牌；这里只加一层「左侧管理菜单 + 内容出口」。
  权限：站长（role=owner）才渲染菜单与页面；其它角色只看到一句说明（后端 media:admin:* 仍会兜底 403）。

  5 个页面沿用旧管理端 sys_menu 的划分（媒体库 / 人物 / 工作室 / 库根 / 审核），
  当前进度：库根、工作室、人物、媒体库已接；审核置灰标注「待接」，避免点进空白页。
-->
<template>
  <div class="media-scope admin-shell-wrap">
    <div class="adm-shell">
      <aside class="adm-side" aria-label="管理菜单">
        <div class="adm-side-head">
          <span class="adm-side-title">管理后台</span>
          <a class="adm-side-legacy" href="/admin-ui/" target="_blank" rel="noopener">旧版</a>
        </div>
        <template v-for="item in NAV" :key="item.to">
          <RouterLink v-if="item.ready" class="adm-nav-item" :class="{ 'is-active': isActive(item) }" :to="item.to">
            <el-icon :size="15"><component :is="item.icon" /></el-icon>
            <span>{{ item.label }}</span>
          </RouterLink>
          <span v-else class="adm-nav-item is-disabled" :title="item.label + ' 即将接入'">
            <el-icon :size="15"><component :is="item.icon" /></el-icon>
            <span>{{ item.label }}</span>
            <em class="adm-nav-badge">待接</em>
          </span>
        </template>
        <p class="adm-side-hint">管理端按站端设计语言重做，先从低风险页面接入；未接的页面仍可在「旧版」操作。</p>
      </aside>

      <main class="adm-main">
        <div v-if="!isOwner" class="adm-card">
          <div class="adm-empty">
            <p>管理后台仅站长可用。</p>
            <p class="adm-muted">用站长账号登录后刷新；日常浏览不需要打开这里。</p>
          </div>
        </div>
        <RouterView v-else />
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Collection, FolderOpened, User, VideoPlay, View } from '@element-plus/icons-vue'
import { useAppAuth } from '@/composables/useAppAuth'

const route = useRoute()
const { state } = useAppAuth()

const isOwner = computed(() => String((state.user && state.user.role) || '').toLowerCase() === 'owner')

const NAV = [
  { to: '/v2/admin/library', label: '媒体库', icon: VideoPlay, ready: true },
  { to: '/v2/admin/persons', label: '人物管理', icon: User, ready: true },
  { to: '/v2/admin/studios', label: '工作室管理', icon: Collection, ready: true },
  { to: '/v2/admin/roots', label: '库根管理', icon: FolderOpened, ready: true },
  { to: '/v2/admin/review', label: '内容审核', icon: View, ready: false }
]

function isActive(item) {
  return route.path === item.to || route.path.startsWith(item.to + '/')
}
</script>

<style lang="scss">
@use '@/styles/mediaAdmin';
</style>
