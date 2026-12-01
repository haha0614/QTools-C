<!--
  MediaShell.vue —— 媒体库 v2 顶部导航外壳（原型）
  用途：/v2 下的页面共用一层「顶部轻导航」，替代 AppShell 的左侧栏。
       布局参考 Stash（顶部一级导航 + 右侧工具），视觉沿用本站（颜色 / 字体 / 圆角 / BrandMark）。
  说明：这只是原型外壳，不影响现有 /media 的 AppShell 路由。
-->
<template>
  <div class="media-shell" :class="{ 'is-light': !isDark }">
    <header class="ms-head">
      <RouterLink class="ms-brand" to="/" :title="BRAND.name + ' · 返回首页'">
        <BrandMark :size="22" />
        <span class="ms-brand-name">{{ BRAND.name }}</span>
      </RouterLink>

      <nav class="ms-nav" aria-label="媒体库导航">
        <RouterLink
          v-for="item in NAV"
          :key="item.to"
          :to="item.to"
          class="ms-nav-item"
          :class="{ 'is-active': isActive(item) }"
        >
          <el-icon :size="16"><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
        </RouterLink>
      </nav>

      <div class="ms-right">
        <RouterLink class="ms-legacy" to="/media" title="切回当前线上版本，方便对照">旧版</RouterLink>
        <button
          class="ms-icon"
          type="button"
          :title="isDark ? '切换到浅色' : '切换到深色'"
          :aria-label="isDark ? '切换到浅色' : '切换到深色'"
          @click="toggleTheme"
        >
          <el-icon :size="17"><Moon v-if="isDark" /><Sunny v-else /></el-icon>
        </button>
        <a
          v-if="isOwner"
          class="ms-icon"
          href="/admin-ui/"
          target="_blank"
          rel="noopener"
          title="管理后台"
          aria-label="管理后台"
        >
          <el-icon :size="17"><Setting /></el-icon>
        </a>
        <RouterLink v-if="!state.user" class="ms-login" to="/login">登录</RouterLink>
        <RouterLink v-else class="ms-user" to="/v2/me" :title="userName + ' · 我的'">{{ userName }}</RouterLink>
      </div>
    </header>

    <main class="ms-main">
      <!-- 子路由出口：列表页缓存，进出详情不重载、不丢滚动；详情页不缓存 -->
      <RouterView v-slot="{ Component }">
        <KeepAlive :include="['PhotosPage', 'LibraryPage']">
          <component :is="Component" />
        </KeepAlive>
      </RouterView>
    </main>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Moon, Picture, Setting, Sunny, User, VideoPlay } from '@element-plus/icons-vue'
import BrandMark from '@/components/BrandMark.vue'
import { BRAND } from '@/utils/brandMark'
import { useAppAuth } from '@/composables/useAppAuth'
import { useTheme } from '@/composables/useTheme'

const route = useRoute()
const { state } = useAppAuth()
const { isDark, toggleTheme } = useTheme()

// 与站内其它页面同一套图标语言；媒体库一级导航只放内容类型
const NAV = [
  { to: '/v2', label: '视频库', icon: VideoPlay },
  { to: '/v2/photos', label: '图片站', icon: Picture },
  { to: '/v2/persons', label: '人物', icon: User }
]

function isActive(item) {
  // 「视频库」只覆盖 /v2 与 /v2/videos/*，否则 /v2/photos、/v2/persons 也会被算成视频库
  if (item.to === '/v2') return route.path === '/v2' || route.path.startsWith('/v2/videos/')
  return route.path === item.to || route.path.startsWith(item.to + '/')
}

const isOwner = computed(() => String((state.user && state.user.role) || '').toLowerCase() === 'owner')
const userName = computed(() => {
  const u = state.user || {}
  return u.nickname || u.username || '已登录'
})
</script>

<style scoped>
.media-shell {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--qt-bg-page);
  color: var(--qt-text-primary);
}

/* 顶部导航：48px，与 Stash 同一量级，但不做半透明覆盖，独立占位（内容不会被挡住） */
.ms-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: var(--m-space-5);
  height: var(--m-layout-head);
  padding: 0 var(--m-space-4);  /* 左右留白比内容区小，导航更贴边 */
  background: var(--qt-bg-card);
  border-bottom: 1px solid var(--qt-border);
  position: relative;
  z-index: 20;
}

.ms-brand {
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-2);
  color: var(--qt-text-primary);
  text-decoration: none;
  flex: 0 0 auto;
}
.ms-brand:hover { color: var(--qt-primary); }
.ms-brand-name {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.2px;
  white-space: nowrap;
}

.ms-nav {
  display: flex;
  align-items: stretch;
  gap: 2px;
  height: 100%;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.ms-nav::-webkit-scrollbar { display: none; }

.ms-nav-item {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-2);
  height: 100%;
  padding: 0 var(--m-space-3);
  font-size: 13px;
  color: var(--qt-text-secondary);
  text-decoration: none;
  white-space: nowrap;
}
.ms-nav-item:hover { color: var(--qt-text-primary); }
.ms-nav-item.is-active { color: var(--qt-primary); font-weight: 600; }
.ms-nav-item.is-active::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  border-radius: var(--m-radius-xs) var(--m-radius-xs) 0 0;
  background: var(--qt-primary);
}

.ms-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  flex: 0 0 auto;
}

.ms-legacy {
  font-size: 12px;
  color: var(--qt-text-tertiary);
  text-decoration: none;
  padding: var(--m-space-1) var(--m-space-2);
  border: 1px solid var(--qt-border);
  border-radius: var(--m-radius-pill);
}
.ms-legacy:hover { color: var(--qt-primary); border-color: var(--qt-primary); }

.ms-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--qt-text-secondary);
  cursor: pointer;
  text-decoration: none;
}
.ms-icon:hover { background: var(--qt-bg-hover); color: var(--qt-text-primary); }

.ms-login {
  font-size: 13px;
  color: var(--qt-primary);
  text-decoration: none;
  padding: 0 var(--m-space-2);
}
.ms-login:hover { text-decoration: underline; }

.ms-user {
  max-width: 110px;
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  color: var(--qt-text-secondary);
  padding-right: var(--m-space-2);
}

.ms-user:hover { color: var(--qt-primary); }

.ms-main {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

@media (max-width: 720px) {
  .ms-head { gap: var(--m-space-3); padding: 0 var(--m-space-3); }
  .ms-brand-name,
  .ms-legacy,
  .ms-nav-item span { display: none; }
  .ms-nav-item { padding: 0 var(--m-space-3); }
  .ms-nav-item.is-active::after { left: 6px; right: 6px; }
}
</style>
