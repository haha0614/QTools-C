<!--
  MrdsLoginGate.vue —— 每日大赛独立页的登录 / 权限门禁
  用途：未登录、正在检查 /tool/mrds 授权、授权检查失败、已登录但无授权时占位，
        不渲染 MrdsTool，避免匿名或未授权时发出内容接口请求。
-->
<script setup>
import { computed } from 'vue'
import { Lock } from '@element-plus/icons-vue'

const props = defineProps({
  mode: { type: String, default: 'need_login' },
  username: { type: String, default: '' }
})

defineEmits(['login', 'retry', 'logout'])

const title = computed(() => {
  if (props.mode === 'checking') return '正在检查访问权限…'
  if (props.mode === 'error') return '暂时无法检查访问权限'
  if (props.mode === 'no_permission') return '每日大赛暂未对你开放'
  return '每日大赛需要登录后访问'
})

const desc = computed(() => {
  if (props.mode === 'checking') return '正在确认当前账号是否可以进入每日大赛…'
  if (props.mode === 'error') return '请检查网络或后端服务后重试。'
  if (props.mode === 'no_permission') return '这个页面只对已开通权限的账号开放；如需使用，请联系站长开通。'
  return '请先登录账号，登录后即可浏览内容、收藏与查看观看记录。'
})
</script>

<template>
  <section class="mrds-gate" data-testid="mrds-login-gate">
    <div class="mrds-gate__card">
      <span class="mrds-gate__badge" aria-hidden="true">
        <el-icon :size="26"><Lock /></el-icon>
      </span>
      <h1 class="mrds-gate__title" data-testid="mrds-gate-title">{{ title }}</h1>
      <p class="mrds-gate__desc">{{ desc }}</p>
      <p v-if="mode === 'no_permission' && username" class="mrds-gate__who">
        当前账号：{{ username }}
      </p>
      <div v-if="mode !== 'checking'" class="mrds-gate__actions">
        <el-button
          v-if="mode === 'need_login'"
          type="primary"
          data-testid="mrds-gate-login"
          @click="$emit('login')"
        >登录 / 注册</el-button>
        <el-button
          v-if="mode === 'error' || mode === 'no_permission'"
          :type="mode === 'error' ? 'primary' : 'default'"
          data-testid="mrds-gate-retry"
          @click="$emit('retry')"
        >重新检查</el-button>
        <el-button
          v-if="mode === 'no_permission'"
          data-testid="mrds-gate-logout"
          @click="$emit('logout')"
        >切换账号</el-button>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.mrds-gate {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: calc(100vh - 140px);
  padding: 24px 8px;
}
.mrds-gate__card {
  width: min(460px, 100%);
  padding: 32px 28px;
  text-align: center;
  background: var(--qt-bg-card);
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-lg);
  box-shadow: var(--qt-shadow-card);
}
.mrds-gate__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  margin-bottom: 16px;
  color: var(--qt-text-secondary);
  background: var(--qt-bg-subtle);
  border-radius: var(--qt-radius-pill);
}
.mrds-gate__title {
  margin: 0 0 10px;
  font-size: 20px;
  font-weight: 600;
  color: var(--qt-text-primary);
}
.mrds-gate__desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--qt-text-secondary);
}
.mrds-gate__who {
  margin: 12px 0 0;
  font-size: 12px;
  color: var(--qt-text-tertiary);
}
.mrds-gate__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 20px;
}
</style>
