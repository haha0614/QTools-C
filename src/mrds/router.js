/**
 * 每日大赛独立页面路由（主入口 mrds.html）
 *
 * 路径：
 *   /mrds                 列表（MrdsShell 内根据登录与 /tool/mrds 授权决定显示门禁或内容）
 *   /mrds/post/:id        条目深链
 *   /mrds.html 或其它路径  统一回到 /mrds
 *
 * 说明：后端仍以 tool_info.id=10（route=/tool/mrds）与 @RequiresTool("/tool/mrds") 做权限校验，
 *      前端只把入口从工具站拆出来；登录态仍由 useAppAuth 单例管理，刷新后由守卫静默恢复。
 */
import { createRouter, createWebHistory } from 'vue-router'
import { useAppAuth } from '@/composables/useAppAuth'
import { hasFreshMrdsListState } from '@/utils/mrdsListState'

const routes = [
  {
    path: '/mrds',
    component: () => import('./MrdsShell.vue'),
    children: [
      {
        path: '',
        name: 'MrdsHome',
        component: () => import('@/views/tool/MrdsTool.vue'),
        meta: { title: '每日大赛' }
      },
      {
        path: 'post/:id',
        name: 'MrdsPost',
        component: () => import('@/views/tool/MrdsPostPage.vue'),
        meta: { title: '条目详情' }
      }
    ]
  },
  { path: '/:pathMatch(.*)*', redirect: '/mrds' }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from) {
    if (typeof window !== 'undefined' && window.__mrdsNoScroll) {
      window.__mrdsNoScroll = false
      return false
    }
    if (from && to.path === from.path && (to.query.account !== undefined || from.query.account !== undefined)) {
      return false
    }
    if (to.query && to.query.restore === '1') return false
    if (to.path === '/mrds' && hasFreshMrdsListState()) return false
    return { top: 0 }
  }
})

router.beforeEach(async () => {
  const { state, fetchMe } = useAppAuth()
  if (state.token && !state.restored) {
    await fetchMe()
  }
  return true
})

router.afterEach((to) => {
  document.title = to.meta.title || '每日大赛'
})

export default router
