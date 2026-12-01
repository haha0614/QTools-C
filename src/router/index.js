/**
 * 路由配置
 * 用途：定义首页、三个工具页、媒体站（视频库 / 图片站）、个人中心与用户端账号页
 *      （登录 / 注册），全部懒加载；切换路由时回到页面顶部；
 *      进入需登录的页面前校验登录态。
 *
 * 外壳：所有前台页面都是 layouts/AppShell.vue 的子路由（全站唯一外壳：左侧可折叠导航 + 内容区）。
 *      页面自己不再渲染 <AppHeader />；媒体站也不再需要 MediaLayout（二级导航已并入左栏）。
 *      meta.bleed = true 的页面（媒体站三页）取消内容区左右留白，贴边全宽。
 */
import { createRouter, createWebHistory } from 'vue-router'
// 首页标题取全局站点名，避免多处硬编码
import { APP_INFO } from '@/utils/constants'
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

      // ---------- 媒体站（手写静态页 → Vue，迁移中） ----------
      // 路由挂在 /media 下。服务端已配合改成「真实文件优先、其余回落 SPA」：
      //   nginx   : location /media/ { try_files $uri /index.html; }（去掉旧的 302 与 =404）
      //   Spring  : 去掉 /media/** 专用 handler，并把 media 从 SPA 回落排除前缀里移除
      // 旧静态页仍可通过 /media/index.html、/media/photos.html、/media/me.html 访问，便于随时回滚。
      // 二级导航已并入 AppShell 左栏，故不再有 MediaLayout 中间层；三页都标 bleed 以贴边全宽。
      {
        path: 'media',
        name: 'MediaVideo',
        component: () => import('../views/media/VideoPage.vue'),
        // meta.online：该页数据全部来自后端，后端不可用时由 AppShell 渲染离线占位页（P5.77）
        meta: { title: '媒体站 · 视频库', bleed: true, online: true }
      },
      {
        path: 'media/photos',
        name: 'MediaPhotos',
        component: () => import('../views/media/PhotosPage.vue'),
        meta: { title: '媒体站 · 图片站', bleed: true, online: true }
      },
      // 人物（P3-B）：人物墙 + 人物详情（该人物的视频 / 相册网格）。
      // 两条都标 bleed：人物墙是整幅网格，与视频库 / 图片站同一套贴边规则。
      {
        path: 'media/persons',
        name: 'MediaPersons',
        component: () => import('../views/media/PersonsPage.vue'),
        meta: { title: '媒体站 · 人物', bleed: true, online: true }
      },
      {
        path: 'media/person/:id',
        name: 'MediaPersonDetail',
        component: () => import('../views/media/PersonDetailPage.vue'),
        meta: { title: '媒体站 · 人物详情', bleed: true, online: true }
      },
      // 播放列表（P5.46）：独占页面取消 —— 它降级成视频库筛选条上的一个维度。
      // 旧地址保留为**重定向**（书签 / 外部链接不留死链）：跳到视频库并打开播放列表筛选下拉；
      // 带 ?playlist=<id> 的老链接把 id 一并带过去（它仍是播放器上下文的来源）。
      // plf 是一次性聚焦信号（下拉开一次就从地址栏抹掉，见 VideoPage.consumePlaylistFocus）。
      {
        path: 'media/playlists',
        name: 'MediaPlaylists',
        redirect: (to) => {
          const raw = to && to.query ? to.query.playlist : ''
          const id = Array.isArray(raw) ? raw[0] : raw
          const query = { plf: String(Date.now()) }
          if (id) query.playlist = String(id)
          return { path: '/media', query }
        }
      },
      // 旧的媒体站「我的」已升级为全站个人中心 /me，旧链接不失效
      { path: 'media/me', redirect: '/me' },

      // ---------- 个人中心（组件暂用媒体站的 MePage，由页面开发者继续扩写） ----------
      {
        path: 'me',
        name: 'Me',
        component: () => import('../views/media/MePage.vue'),
        // 媒体站身份是 ms.owner（由页面自己带 X-Ms-Owner），与 app.token 无关，故不加 requiresAuth
        meta: { title: '个人中心', bleed: true, online: true }
      },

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
      },
      // 旧的账号页已并入个人中心 /me：保留重定向，书签与页内旧链接不失效
      { path: 'account', redirect: '/me' }
    ]
  },

  // ---------- 媒体站 v2 布局原型（顶层独立外壳：顶部导航，不套 AppShell） ----------
  // 原型阶段只挂两页：视频库列表 / 视频详情；数据仍走现有 /api/media/*，后端不动。
  {
    path: '/v2',
    component: () => import('../layouts/MediaShell.vue'),
    children: [
      {
        path: '',
        name: 'V2Library',
        component: () => import('../views/media/v2/LibraryPage.vue'),
        meta: { title: '媒体库 · 视频' }
      },
      {
        path: 'videos/:id',
        name: 'V2Video',
        component: () => import('../views/media/v2/VideoDetailPage.vue'),
        meta: { title: '视频详情' }
      },
      {
        path: 'photos',
        name: 'V2Photos',
        component: () => import('../views/media/v2/PhotosPage.vue'),
        meta: { title: '媒体库 · 图片' }
      },
      {
        path: 'photos/:id',
        name: 'V2Album',
        component: () => import('../views/media/v2/AlbumPage.vue'),
        meta: { title: '相册' }
      },
      {
        path: 'photos/:id/:idx',
        name: 'V2Photo',
        component: () => import('../views/media/v2/PhotoDetailPage.vue'),
        meta: { title: '图片' }
      },
      {
        path: 'persons',
        name: 'V2Persons',
        component: () => import('../views/media/v2/PersonsPage.vue'),
        meta: { title: '媒体库 · 人物' }
      },
      {
        path: 'persons/:id',
        name: 'V2Person',
        component: () => import('../views/media/v2/PersonDetailPage.vue'),
        meta: { title: '人物详情' }
      },
      {
        path: 'me',
        name: 'V2Me',
        component: () => import('../views/media/v2/MePage.vue'),
        meta: { title: '我的' }
      },
      // 管理后台（站长）：v2 管理端逐页接入，先从工作室/库根开始
      {
        path: 'admin',
        component: () => import('../layouts/AdminShell.vue'),
        children: [
          { path: '', redirect: '/v2/admin/roots' },
          {
            path: 'roots',
            name: 'V2AdminRoots',
            component: () => import('../views/media/v2/admin/RootsAdminPage.vue'),
            meta: { title: '库根管理' }
          },
          {
            path: 'studios',
            name: 'V2AdminStudios',
            component: () => import('../views/media/v2/admin/StudiosAdminPage.vue'),
            meta: { title: '工作室管理' }
          },
          {
            path: 'persons',
            name: 'V2AdminPersons',
            component: () => import('../views/media/v2/admin/PersonAdminPage.vue'),
            meta: { title: '人物管理' }
          },
          {
            path: 'library',
            name: 'V2AdminLibrary',
            component: () => import('../views/media/v2/admin/MediaAdminPage.vue'),
            meta: { title: '媒体库' }
          },
          {
            path: 'review',
            name: 'V2AdminReview',
            component: () => import('../views/media/v2/admin/ReviewAdminPage.vue'),
            meta: { title: '内容审核' }
          }
        ]
      }
    ]
  },

  // 兼容迁移期曾用过的顶层路径（页面内部链接、书签）
  { path: '/video', redirect: '/media' },
  { path: '/photos', redirect: '/media/photos' }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  // 每次切换路由回到顶部（#tools 等锚点的滚动由 AppShell 负责：首页索引要等接口数据渲染）。
  // 例外：带 restore=1 的是「从整页详情返回列表」，位置由列表页自己恢复，
  // 这里不能抢先滚到 0（之前就是它把恢复好的位置又顶回顶部的）。
  scrollBehavior(to) {
    // 列表弹窗的开关也会压/退一条历史，但那是"关一个弹窗"不是换页面
    if (typeof window !== 'undefined' && window.__mrdsNoScroll) {
      window.__mrdsNoScroll = false
      return false
    }
    if (to.query && to.query.restore === '1') return false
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
