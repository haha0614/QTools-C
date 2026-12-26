/**
 * api/tool.js —— 工具信息与访问上报接口
 * 用途：封装工具列表查询、访问量上报，以及对页面完全透明的“按路由上报”兜底逻辑。
 * 约定：所有函数支持 silent 开关（默认 false）；开启后请求失败不弹任何提示，仅 console.warn。
 */
import request from '@/utils/request'
import { FALLBACK_TOOL_IDS } from '@/utils/constants'
import { ownerHeaders } from '@/utils/webOwner'

/**
 * 查询全部工具
 * 后端：GET /api/toolInfo/list
 * 返回：工具数组，元素字段 { id, tool_name, tool_desc, tool_route, icon, sort }
 * @param {boolean} [silent=false] 为 true 时请求失败不弹提示
 */
export function getToolList(silent = false) {
  return request({
    url: '/toolInfo/list',
    method: 'get',
    silent
  })
}

/**
 * 新增一次工具访问记录
 * 后端：POST /api/toolVisit/add  body: { toolId }
 * @param {number|string} toolId 后端工具表主键
 * @param {boolean} [silent=false] 为 true 时请求失败不弹提示
 */
export function addToolVisit(toolId, silent = false) {
  return request({
    url: '/toolVisit/add',
    method: 'post',
    // m04778：工具使用记录按归属键落库（登录 u:<id> / 匿名设备键），必须带上身份头
    headers: ownerHeaders(),
    data: { toolId },
    silent
  })
}

/**
 * 我的工具收藏（分页）
 * 后端：GET /api/tool/web/tool-favorites  需归属键（登录 Bearer 或 X-Ms-Owner 设备键）
 */
export function getToolFavorites(page = 1, size = 24, silent = true) {
  return request({
    url: '/tool/web/tool-favorites',
    method: 'get',
    params: { page, size },
    silent
  })
}

/**
 * 收藏 / 取消收藏工具
 * 后端：POST /api/tool/web/tool-favorite?toolId=&on=1|0
 * 返回：{ ok, fav, toolId } 或 { ok:false, error }
 */
export function toggleToolFavorite(toolId, on = true, silent = true) {
  return request({
    url: '/tool/web/tool-favorite',
    method: 'post',
    params: { toolId, on: on ? 1 : 0 },
    silent
  })
}

/**
 * 我的工具使用记录（按工具去重：最近使用时间 + 使用次数）
 * 后端：GET /api/tool/web/tool-history
 */
export function getToolHistory(page = 1, size = 24, silent = true) {
  return request({
    url: '/tool/web/tool-history',
    method: 'get',
    params: { page, size },
    silent
  })
}

/**
 * 按前端路由上报一次访问
 * 逻辑：先取工具列表，用 tool_route 匹配 id；匹配不到或接口失败时用 FALLBACK_TOOL_IDS 兜底。
 * 约定：整个过程不抛出异常、不弹错误提示、不阻断页面渲染 —— 两次请求均以 silent 方式发起。
 * @param {string} toolRoute 例如 '/tool/json'
 */
export async function reportToolVisit(toolRoute) {
  try {
    // 先按兜底表给出候选 id
    let toolId = FALLBACK_TOOL_IDS[toolRoute]

    // 尝试用真实接口数据覆盖兜底 id（静默请求，失败不弹提示）
    try {
      const raw = await getToolList(true)
      // /toolInfo/list 返回若依包装体 { code, msg, data }，data 里工具字段为驼峰 toolRoute；
      // 同时兼容直接数组 / rows 形态与旧下划线字段 tool_route，避免新工具匹配不到只剩兜底表。
      const list = Array.isArray(raw) ? raw : Array.isArray(raw && raw.data) ? raw.data : Array.isArray(raw && raw.rows) ? raw.rows : []
      const matched = list.find((item) => item && (item.toolRoute || item.tool_route) === toolRoute)
      if (matched && (matched.id !== undefined && matched.id !== null)) {
        toolId = matched.id
      }
    } catch (err) {
      // 列表接口失败：保留兜底 id，仅记录告警
      console.warn('[qtools] 获取工具列表失败，使用兜底 id：', err)
    }

    // 兜底表也未命中时静默退出
    if (toolId === undefined || toolId === null) return

    // 上报同样静默：失败只记录告警，不影响页面
    await addToolVisit(toolId, true)
  } catch (err) {
    // 任何意外都不向上抛，只打印告警
    console.warn('[qtools] 工具访问上报失败：', err)
  }
}

/**
 * 去水印解析
 * 后端：POST /api/tool/watermark/parse  body: { url }
 * 返回：{ platform, videoId, title, author, cover, duration, width, height, items: [{ type, label, url }] }
 * @param {string} url 分享链接或整段分享文案
 */
export function parseWatermark(url) {
  return request({
    url: '/tool/watermark/parse',
    method: 'post',
    // 首次解析要拉起 Node 侧车 + 本机 Chrome（约 10~15 秒），默认 10s 不够
    timeout: 120000,
    data: { url }
  })
}
