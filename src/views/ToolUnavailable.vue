<!--
  ToolUnavailable.vue —— 工具「未开放 / 需登录」提示页（2027-01-01 工具可见权限）
  用途：路由守卫发现当前账号的可见清单里没有某个 /tool/* 路由时落到这里；
        或用户手敲了受限工具地址。
  逻辑：本页自己调 GET /api/toolInfo/check?route=... 拿准确原因（need_login / no_permission /
        disabled / not_found），对应的文案与按钮各不相同；如果检查结果是 allowed（比如刚被
        站长开通权限 / 刚登录完），强制刷新可见清单后自动回跳原地址。
-->
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { checkToolAccess } from '@/api/tool'
import { ensureVisibleTools } from '@/composables/useToolAccess'

const route = useRoute()
const router = useRouter()

// 工具路由（只接受 /tool/ 开头的站内路由，防止被塞奇怪的东西）
const toolRoute = computed(() => {
  const r = route.query.route
  return typeof r === 'string' && r.startsWith('/tool/') ? r : ''
})

// 回跳地址：只接受站内绝对路径（与登录页同一口径，防开放重定向）
const fromPath = computed(() => {
  const f = route.query.from
  return typeof f === 'string' && f.startsWith('/') && !f.startsWith('//') ? f : (toolRoute.value || '/tools')
})

const loading = ref(true)
const error = ref('')
const result = ref(null) // { allowed, reason, message, toolName }

const titleOf = computed(() => {
  const reason = result.value && result.value.reason
  if (reason === 'need_login') return '该工具需要登录后使用'
  if (reason === 'no_permission') return '该工具暂未对你开放'
  if (reason === 'disabled') return '该工具已停用'
  if (reason === 'not_found') return '工具不存在或已下线'
  return '工具暂不可用'
})

const detailOf = computed(() => {
  const reason = result.value && result.value.reason
  if (reason === 'need_login') return '请先登录你的账号；如果这是「指定用户」工具，还需要站长在后台为你开通权限。'
  if (reason === 'no_permission') return '这个工具只对指定账号开放。如需使用，请联系站长在后台开通可见权限。'
  if (reason === 'disabled') return '站长已暂时停用这个工具，稍后再来看看。'
  if (reason === 'not_found') return '检查一下链接是否写错了，或者该工具已经下线。'
  return ''
})

const needLogin = computed(() => Boolean(result.value && result.value.reason === 'need_login'))

async function load() {
  loading.value = true
  error.value = ''
  result.value = null
  if (!toolRoute.value) {
    loading.value = false
    error.value = '缺少工具地址参数，请从「全部工具」页重新进入。'
    return
  }
  try {
    const res = await checkToolAccess(toolRoute.value)
    const data = res && res.data ? res.data : null
    if (!data) throw new Error('接口返回格式不对')
    result.value = data
    if (data.allowed) {
      // 已恢复可用（刚被授权 / 刚登录）→ 强制刷新可见清单，再回跳原地址（否则守卫还拿旧清单拦人）
      await ensureVisibleTools({ force: true })
      router.replace(fromPath.value)
      return
    }
  } catch (err) {
    error.value = '暂时无法检查这个工具的权限，请稍后重试。'
  } finally {
    loading.value = false
  }
}

function goLogin() {
  router.push({ path: '/login', query: { redirect: fromPath.value } })
}

onMounted(load)
</script>

<template>
  <main class="qt-unavail-page">
    <section class="qt-unavail-card">
      <div class="qt-unavail-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <rect x="4" y="10" width="16" height="10" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
      </div>
      <h1 class="qt-unavail-title">{{ loading ? '正在检查权限…' : (error ? '暂时无法访问' : titleOf) }}</h1>
      <p v-if="loading" class="qt-unavail-desc">正在确认当前账号是否可以使用这个工具…</p>
      <p v-else-if="error" class="qt-unavail-desc">{{ error }}</p>
      <p v-else class="qt-unavail-desc">{{ detailOf }}</p>
      <p v-if="!loading && !error && result && result.toolName" class="qt-unavail-tool">
        工具：{{ result.toolName }}（{{ toolRoute }}）
      </p>
      <div class="qt-unavail-actions">
        <el-button v-if="needLogin" type="primary" @click="goLogin">去登录</el-button>
        <el-button v-if="error" type="primary" @click="load">重试</el-button>
        <el-button @click="router.push('/tools')">全部工具</el-button>
        <el-button @click="router.push('/')">回首页</el-button>
      </div>
    </section>
  </main>
</template>

<style scoped lang="scss">
.qt-unavail-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  padding: var(--qt-space-6) var(--qt-space-4);
}
.qt-unavail-card {
  width: min(480px, 100%);
  padding: var(--qt-space-6) var(--qt-space-5);
  text-align: center;
  background: var(--qt-bg-card);
  border: 1px solid var(--qt-border);
  border-radius: var(--qt-radius-lg);
  box-shadow: var(--qt-shadow-card);
}
.qt-unavail-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  margin-bottom: var(--qt-space-4);
  color: var(--qt-text-secondary);
  background: var(--qt-bg-subtle);
  border-radius: var(--qt-radius-pill);
}
.qt-unavail-title {
  margin: 0 0 var(--qt-space-3);
  font-size: 20px;
  font-weight: 600;
  color: var(--qt-text-primary);
}
.qt-unavail-desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--qt-text-secondary);
}
.qt-unavail-tool {
  margin: var(--qt-space-3) 0 0;
  font-size: 12px;
  color: var(--qt-text-tertiary);
  word-break: break-all;
}
.qt-unavail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--qt-space-2);
  justify-content: center;
  margin-top: var(--qt-space-5);
}
</style>
