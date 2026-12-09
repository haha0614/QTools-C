<!--
  AccountPage.vue —— 个人中心（/me）
  用途：登录后的账号信息与退出入口。媒体站已独立到 8094，这里只保留站级账号相关内容：
        昵称 / 用户名 / 角色 / 注册时间 / 退出登录。
  数据来源：useAppAuth 单例（localStorage['app.token'] + /api/app/auth/me）。
-->
<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAppAuth } from '@/composables/useAppAuth'

const router = useRouter()
const { state, doLogout } = useAppAuth()

const user = computed(() => state.user || {})
const displayName = computed(() => String(user.value.nickname || user.value.username || '未登录'))
const avatarText = computed(() => String(displayName.value).charAt(0).toUpperCase() || '我')
const roleText = computed(() => {
  const role = String(user.value.role || '')
  if (role === 'owner') return '站长'
  if (role === 'admin') return '管理员'
  return '普通用户'
})

async function onLogout() {
  try {
    await doLogout()
    ElMessage.success('已退出登录')
    router.push('/')
  } catch (err) {
    ElMessage.error((err && err.message) || '退出失败，请稍后重试')
  }
}
</script>

<template>
  <div class="acct">
    <section class="acct-card">
      <header class="acct-head">
        <span class="acct-avatar" aria-hidden="true">{{ avatarText }}</span>
        <div class="acct-id">
          <h1 class="acct-name">{{ displayName }}</h1>
          <p class="acct-meta">
            <span v-if="user.username">@{{ user.username }}</span>
            <span class="acct-chip">{{ roleText }}</span>
          </p>
        </div>
      </header>

      <dl class="acct-rows">
        <div class="acct-row"><dt>注册时间</dt><dd>{{ user.createdAt || '—' }}</dd></div>
        <div class="acct-row"><dt>最近登录</dt><dd>{{ user.lastLoginAt || '—' }}</dd></div>
      </dl>

      <footer class="acct-actions">
        <el-button type="danger" plain @click="onLogout">退出登录</el-button>
        <el-button @click="router.push('/')">返回首页</el-button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.acct {
  max-width: 640px;
  margin: 32px auto;
  padding: 0 16px;
}
.acct-card {
  border: 1px solid var(--qt-border, rgba(255, 255, 255, 0.1));
  border-radius: 12px;
  background: var(--qt-bg-card, rgba(255, 255, 255, 0.03));
  padding: 24px;
}
.acct-head {
  display: flex;
  align-items: center;
  gap: 16px;
}
.acct-avatar {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 24px;
  font-weight: 600;
  color: #fff;
  background: var(--qt-primary, #409eff);
}
.acct-name {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}
.acct-meta {
  margin: 6px 0 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--qt-text-2, rgba(255, 255, 255, 0.6));
}
.acct-chip {
  padding: 1px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--qt-primary, #409eff) 18%, transparent);
  color: var(--qt-primary, #409eff);
}
.acct-rows {
  margin: 24px 0 0;
  border-top: 1px solid var(--qt-border, rgba(255, 255, 255, 0.08));
}
.acct-row {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid var(--qt-border, rgba(255, 255, 255, 0.08));
  font-size: 14px;
}
.acct-row dt {
  color: var(--qt-text-2, rgba(255, 255, 255, 0.6));
}
.acct-row dd {
  margin: 0;
}
.acct-actions {
  display: flex;
  gap: 8px;
  margin-top: 24px;
}
</style>
