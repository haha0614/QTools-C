/**
 * 路由配置
 * 用途：定义首页、全部工具页、各工具页（含每日大赛列表与条目深链）、个人中心与站级账号页
 *      （登录 / 注册），全部懒加载；切换路由时回到页面顶部；进入需登录的页面前校验登录态。
 *
 * 外壳：所有前台页面都是 layouts/AppShell.vue 的子路由（全站唯一外壳：左侧可折叠导航 + 内容区）。
 * 媒体站（视频 / 图片 / 相册 / 人物 / 审核）已迁到 QMedia（8094），本仓不再有 /media 与 /v2；
 * 旧地址与未知路径由文件末尾的兜底路由送回首页。
 */
import { createRouter, createWebHistory } from 'vue-router'
// 首页标题取全局站点名，避免多处硬编码
import { APP_INFO } from '@/utils/constants'
// 每日大赛列表能否自己恢复位置：决定返回列表时这里要不要归零
import { hasFreshMrdsListState } from '@/utils/mrdsListState'
// 登录态单例：刷新页面后由此恢复用户信息
import { useAppAuth } from '@/composables/useAppAuth'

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
        // P6.110：内容聚合（承载页是我们自己的，内容来自源站）
        path: 'tool/mrds',
        name: 'ToolMrds',
        component: () => import('../views/tool/MrdsTool.vue'),
        meta: { title: '每日大赛' }
      },
      {
        // P6.112：条目深链（与列表弹窗共用 MrdsDetail，刷新/分享都不丢）
        path: 'tool/mrds/post/:id',
        name: 'ToolMrdsPost',
        component: () => import('../views/tool/MrdsPostPage.vue'),
        meta: { title: '条目详情' }
      },

      // ---------- 个人中心（媒体站已独立到 8094，这里只剩站级账号信息） ----------
      {
        path: 'me',
        name: 'Me',
        component: () => import('../views/AccountPage.vue'),
        meta: { title: '个人中心', online: true }
      },
      // 旧的账号页已并入个人中心 /me：保留重定向，书签与页内旧链接不失效
      { path: 'account', redirect: '/me' },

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

  // 媒体站已迁到 8094（QMedia），QTools-C 不再承载 /media、/v2：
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
  scrollBehavior(to) {
    // 列表弹窗的开关也会压/退一条历史，但那是"关一个弹窗"不是换页面
    if (typeof window !== 'undefined' && window.__mrdsNoScroll) {
      window.__mrdsNoScroll = false
      return false
    }
    if (to.query && to.query.restore === '1') return false
    // 系统返回（浏览器后退/侧滑）落到列表页时 URL 上没有 restore=1：
    // 列表页自己会用快照把位置对齐，这里若还返回 { top: 0 }，会在对齐后 1ms
    // 再把页面顶回 0（2026-12-10 实测栈：scrollToPosition ← scrollBehavior）。
    if (to.path === '/tool/mrds' && hasFreshMrdsListState()) return false
    return { top: 0 }
  }
})

router.beforeEach(async (to) => {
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

  return true
})

// 浏览器标签页标题：统一取路由 meta.title（首页即站点名），缺省回退站点名
router.afterEach((to) => {
  document.title = to.meta.title || APP_INFO.name
})

export default router
