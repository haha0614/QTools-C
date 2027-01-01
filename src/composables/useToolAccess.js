/**
 * useToolAccess.js —— 当前账号「可见工具清单」单例（2027-01-01 工具可见权限）
 *
 * 用途：给路由守卫判断「这个 /tool/* 路由当前账号能不能进」。
 * 数据源与首页 / 全部工具页同一个接口（GET /toolInfo/list，已带 Authorization），
 * 后端按下发时的账号返回过滤后的清单：匿名只有公开工具，登录账号多出「登录可见」+ 白名单里的「指定用户」工具。
 *
 * 口径：
 *   - loaded=true  → 清单可信：不在 routes 里的 /tool/* 路由一律拦下，跳 /tool-unavailable；
 *   - loaded=false → 接口失败（后端挂了 / 网络断）：**放行**，交给页面自己的兜底逻辑
 *                    （离线工具照常能用；在线工具页面本来就会提示服务不可用）。
 *                    不在这里用静态兜底冒充「可见清单」——那等于把受限工具的入口又放出来。
 *
 * 登录 / 登出由 useAppAuth 整页刷新（reloadSoon），模块状态随之重置，不会串账号。
 */
import { reactive } from 'vue'
import { getToolList } from '@/api/tool'
import { normalizeRoute } from '@/utils/serviceCatalog'
import { resolveToolCategory } from '@/utils/toolCategories'

const state = reactive({
  loaded: false, // 是否拿到过后端成功响应
  routes: [], // 归一化后的可见工具路由（如 '/tool/json'）
  // 2027-01-01 侧栏分类子项：可见工具的 { route, category }（category 已按 toolCategories 归一）
  items: []
})

let pending = null

/**
 * 把 /tool/* 下的具体路径归到它所属的工具路由：
 *   /tool/mrds            → /tool/mrds
 *   /tool/mrds/post/123   → /tool/mrds（条目深链属于每日大赛这个工具）
 *   /tools、/              → ''（不是工具路由）
 * @param {string} path 路由 path
 * @returns {string} 工具路由；不属于 /tool/* 时返回空串
 */
export function baseToolRoute(path) {
  const clean = String(path || '').split('?')[0].split('#')[0].replace(/\/+$/, '')
  const segs = clean.split('/').filter(Boolean)
  if (segs.length < 2 || segs[0] !== 'tool') return ''
  return '/' + segs[0] + '/' + segs[1]
}

/**
 * 确保可见工具清单已加载（同一页面生命周期内只请求一次；并发调用共享同一个 promise）
 * @param {{force?: boolean}} [opts] force=true 强制重拉（提示页「重试」用）
 * @returns {Promise<{loaded: boolean, routes: string[]}>}
 */
export function ensureVisibleTools(opts = {}) {
  if (state.loaded && !opts.force) return Promise.resolve(state)
  if (pending) return pending
  pending = (async () => {
    try {
      const raw = await getToolList(true)
      // 兼容若依 AjaxResult 包装体（{ code, msg, data: [...] }）与直接数组两种形态
      const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.data) ? raw.data : null
      if (!list) throw new Error('工具列表返回格式不是数组')
      const items = list
        .map((item) => ({
          route: normalizeRoute(item && (item.toolRoute || item.tool_route) || ''),
          category: resolveToolCategory(item)
        }))
        .filter((item) => item.route)
      state.items = items
      state.routes = items.map((item) => item.route)
      state.loaded = true
    } catch (err) {
      console.warn('[qtools] 可见工具清单加载失败（本次导航不按可见性拦截）：', err && err.message)
    } finally {
      pending = null
    }
    return state
  })()
  return pending
}

export function useToolAccess() {
  return { state, ensureVisibleTools, baseToolRoute }
}
