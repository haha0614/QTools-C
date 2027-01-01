/**
 * 路由配置
 * 用途：定义首页、全部工具页、各工具页与站级账号页（登录 / 注册），全部懒加载；
 *      每日大赛已拆到独立仓库 QTools-Mrds-Client（路径 /mrds 与 /mrds/post/:id），本仓不再承载页面；
 *      旧的 /tool/mrds 与 /tool/mrds/post/:id 在守卫最前面整页重定向到 /mrds（保留子路径与查询串）。
 *      切换路由时回到页面顶部；进入需登录的页面前校验登录态。
 *      个人中心（m05094 起）不是页面：是 AppShell 挂载的居中弹窗，由当前路径的 ?account=<tab> 驱动；
 *      旧的 /me、/me/<tab>、/account 仍保留重定向到首页并打开对应 tab 弹窗，书签不失效。
 *
 * 外壳：所有前台页面都是 layouts/AppShell.vue 的子路由（全站唯一外壳：左侧可折叠导航 + 内容区）。
 * 未知路径由文件末尾的兜底路由送回首页。
 */
import { createRouter, createWebHistory } from 'vue-router'
// 首页标题取全局站点名，避免多处硬编码
import { APP_INFO } from '@/utils/constants'
// 登录态单例：刷新页面后由此恢复用户信息
import { useAppAuth } from '@/composables/useAppAuth'
// 个人中心弹窗 tab 归一（?account=<tab>；旧 tab=points 统一落到 history）
import { normalizeAccountTab } from '@/utils/accountTabs'
// 2027-01-01 工具可见权限：/tool/* 路由守卫要对照「当前账号可见工具清单」
import { ensureVisibleTools, baseToolRoute } from '@/composables/useToolAccess'

const routes = [
  {
    // 顶层外壳：路径为 '/'，子路由沿用相对路径（不带前导斜杠）
    path: '/',
    component: () => import('../layouts/AppShell.vue'),
    children: [
      {
        path: '',
        name: 'Home',
        // 首页视图（由页面开发者提供，本文件只声明路径）
        component: () => import('../views/Home.vue'),
        meta: { title: APP_INFO.name }
      },
      {
        // 独立的「全部工具」页：侧栏入口直达，不再回首页滚动到索引锚点
        path: 'tools',
        name: 'Tools',
        component: () => import('../views/ToolsPage.vue'),
        meta: { title: '全部工具' }
      },
      {
        path: 'tool/json',
        name: 'ToolJson',
        component: () => import('../views/tool/JsonFormat.vue'),
        meta: { title: 'JSON 格式化' }
      },
      {
        path: 'tool/text-count',
        name: 'ToolTextCount',
        component: () => import('../views/tool/TextCount.vue'),
        meta: { title: '文本字数统计' }
      },
      {
        path: 'tool/pwd-gen',
        name: 'ToolPwdGen',
        component: () => import('../views/tool/PwdGen.vue'),
        meta: { title: '随机密码生成' }
      },
      {
        path: 'tool/timestamp',
        name: 'ToolTimestamp',
        component: () => import('../views/tool/TimestampTool.vue'),
        meta: { title: '时间戳转换' }
      },
      {
        path: 'tool/codec',
        name: 'ToolCodec',
        component: () => import('../views/tool/CodecTool.vue'),
        meta: { title: 'Base64 / URL 编解码' }
      },
      {
        path: 'tool/regex',
        name: 'ToolRegex',
        component: () => import('../views/tool/RegexTool.vue'),
        meta: { title: '正则测试' }
      },
      {
        path: 'tool/cron',
        name: 'ToolCron',
        component: () => import('../views/tool/CronTool.vue'),
        meta: { title: 'Cron 解析' }
      },
      {
        path: 'tool/watermark',
        name: 'ToolWatermark',
        component: () => import('../views/tool/WatermarkTool.vue'),
        meta: { title: '抖音去水印' }
      },
      {
        // 2027-01-01 工具可见权限：路由守卫拦下不在可见清单里的 /tool/* 后落到这里
        // （本页自己调 /toolInfo/check 区分「需登录 / 未授权 / 已停用」；允许后自动回跳原地址）
        path: 'tool-unavailable',
        name: 'ToolUnavailable',
        component: () => import('../views/ToolUnavailable.vue'),
        meta: { title: '工具暂不可用' }
      },

      // ---------- 个人中心（m05094：/me 整页已取消，改为全站居中弹窗 components/AccountDialog.vue） ----------
      // 弹窗由当前路径的 ?account=profile|messages|favorites|history|security 驱动（见 composables/useAccountDialog.js）；
      // 以下旧 /me 深链不再渲染页面：跳到首页并自动打开对应 tab 的弹窗，书签与旧链接不失效。
      {
        path: 'me',
        // 旧 ?tab=<tab> 归一为 ?account=<tab>；points→history、未知→profile
        redirect: (to) => ({ path: '/', query: { account: normalizeAccountTab(to.query.tab) } })
      },
      { path: 'me/profile', redirect: { path: '/', query: { account: 'profile' } } },
      { path: 'me/security', redirect: { path: '/', query: { account: 'security' } } },
      { path: 'me/messages', redirect: { path: '/', query: { account: 'messages' } } },
      { path: 'me/favorites', redirect: { path: '/', query: { account: 'favorites' } } },
      { path: 'me/history', redirect: { path: '/', query: { account: 'history' } } },
      // 旧的积分 tab 已改为历史：旧书签与深链统一落到历史
      { path: 'me/points', redirect: { path: '/', query: { account: 'history' } } },
      // 旧的账号页已并入个人中心：保留重定向，书签与页内旧链接不失效
      { path: 'account', redirect: { path: '/', query: { account: 'profile' } } },

      // ---------- 用户端账号（站级：独立于若依后台） ----------
      {
        path: 'login',
        name: 'Login',
        component: () => import('../views/auth/Login.vue'),
        meta: { title: '登录', online: true }
      },
      {
        path: 'register',
        name: 'Register',
        component: () => import('../views/auth/Register.vue'),
        meta: { title: '注册', online: true }
      }
    ]
  },

  // 每日大赛旧入口：顶层显式路由 + 守卫整页跳 /mrds（不能交给末尾 catch-all，否则 redirect 在守卫前就吃掉路径）
  {
    path: '/tool/mrds',
    name: 'LegacyMrds',
    component: { render: () => null },
    meta: { title: '每日大赛' }
  },
  {
    path: '/tool/mrds/post/:id',
    name: 'LegacyMrdsPost',
    component: { render: () => null },
    meta: { title: '条目详情' }
  },

  // 活路由之外一律回首页，旧书签不留白屏
  { path: '/:pathMatch(.*)*', redirect: '/' }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  // 每次切换路由回到顶部（#tools 等锚点的滚动由 AppShell 负责：首页索引要等接口数据渲染）。
  // 两种例外，都交给列表页自己恢复：① 带 restore=1 的「返回列表」；
  // ② 系统返回落到列表页且快照还新鲜。这里不能抢先滚到 0
  // （之前就是它把恢复好的位置又顶回顶部的）。
  scrollBehavior(to, from) {
    // 个人中心弹窗（m05094）：同一路径上只是 ?account=<tab> 增加/切换/移除（打开、切 tab、关闭），
    // 不是换页 —— 返回 false 保住底层页面的滚动位置；跨路径导航仍按下面的规则走。
    if (from && to.path === from.path && (to.query.account !== undefined || from.query.account !== undefined)) {
      return false
    }
    if (to.query && to.query.restore === '1') return false
    // 系统返回（浏览器后退/侧滑）落到列表页时 URL 上没有 restore=1：
    // 列表页自己会用快照把位置对齐，这里若还返回 { top: 0 }，会在对齐后 1ms
    // 再把页面顶回 0（之前实测栈：scrollToPosition ← scrollBehavior）。
    return { top: 0 }
  }
})

router.beforeEach(async (to) => {
  // 每日大赛已拆到独立仓库 QTools-Mrds-Client：旧链接整页跳到 /mrds，保留 /post/:id 与查询串/锚点。
  // 必须放在最前面，避免被 /tool/* 的可见性守卫截到工具站的未开放页。
  const legacyPath = String(to.path || '')
  if (legacyPath === '/tool/mrds' || legacyPath.startsWith('/tool/mrds/')) {
    const rest = legacyPath.slice('/tool/mrds'.length)
    const full = String(to.fullPath || legacyPath)
    const tailIndex = full.search(/[?#]/)
    const tail = tailIndex >= 0 ? full.slice(tailIndex) : ''
    if (typeof window !== 'undefined') window.location.replace('/mrds' + rest + tail)
    return false
  }

  const { state, fetchMe } = useAppAuth()

  // 每次页面加载最多校验一次登录态：有 token 时静默拉一次 /me（同时校正 localStorage 里的用户缓存）
  // fetchMe 内部吞掉所有异常（401 会自动清 token），因此不会阻断导航
  if (state.token && !state.restored) {
    await fetchMe()
  }

  // 需登录的页面：无 token 时带上回跳地址去登录页
  if (to.meta.requiresAuth && !state.token) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }

  // 2027-01-01 工具可见权限：/tool/* 必须在当前账号的可见清单里，
  // 否则跳「未开放」提示页（由该页调 /toolInfo/check 区分「需登录」和「没授权」）。
  // 清单拉取失败（loaded=false，后端挂了）时放行，交给页面自身兜底。
  const toolRoute = baseToolRoute(to.path)
  if (toolRoute) {
    const access = await ensureVisibleTools()
    if (access.loaded && !access.routes.includes(toolRoute)) {
      return { path: '/tool-unavailable', query: { route: toolRoute, from: to.fullPath } }
    }
  }

  return true
})

// 浏览器标签页标题：统一取路由 meta.title（首页即站点名），缺省回退站点名
router.afterEach((to) => {
  document.title = to.meta.title || APP_INFO.name
})

export default router
