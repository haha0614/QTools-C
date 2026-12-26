/**
 * request.js —— axios 实例与统一拦截
 * 用途：全项目唯一的 HTTP 出口；统一 baseURL、超时、响应解包与错误提示。
 * 约定：后端业务响应形如 { code, msg, data }，code === 200 视为成功。
 *      请求配置带 silent: true 时为静默请求，失败不弹任何提示（埋点等场景使用）。
 */
import axios from 'axios'
import { ElMessage } from 'element-plus'
import { ownerHeaders } from './webOwner'
import { useAppAuth } from '@/composables/useAppAuth'

const service = axios.create({
  // 基础路径取自环境变量，缺省回退到 /api
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 10000
})

/**
 * 内容聚合（/tool/web/**）的 401：说明请求带了 Authorization 但 token 已过期/被撤销/被拦截。
 * 后端严格归属接口不再静默降级匿名，因此这里同步清掉本地登录态并提示重新登录，
 * 而不是让用户对着一份空收藏 / 空浏览记录发呆。未带 token 的匿名请求不会走到这里。
 * @returns {boolean} 是否已按「登录过期」处理（true 时不再弹通用的「网络异常」）
 */
function handleToolWebUnauthorized(config) {
  const url = (config && config.url) || ''
  if (!/(^|\/)tool\/web\//.test(url)) return false
  const { state, clearAuth } = useAppAuth()
  const hadToken = !!state.token
  clearAuth()
  if (hadToken) ElMessage.warning('登录已过期，请重新登录')
  return true
}

// 请求拦截器
// 内容聚合（/api/tool/web/**）的写接口要带归属键 X-Ms-Owner：匿名前台没有登录态，
// 后端靠它判断「这条记录/这条字幕是不是你的」（代码审查 P0-01）。集中在这里补，
// 各组件不必再自己拼 header；调用方已经显式给了同名头时以调用方为准。
service.interceptors.request.use((config) => {
  const url = config.url || ''
  if (!/(^|\/)tool\/web\//.test(url)) return config
  const identity = ownerHeaders()
  const merged = Object.assign({}, identity)
  Object.keys(config.headers || {}).forEach((name) => {
    merged[name] = config.headers[name]
  })
  config.headers = merged
  return config
})

// 响应拦截器
service.interceptors.response.use(
  (res) => {
    const data = res.data
    // 成功分支：从响应配置读取静默标记
    const silent = !!(res.config && res.config.silent === true)

    // 存在业务状态码且非 200 时，非静默请求提示并中断后续流程
    if (data && typeof data === 'object' && data.code !== undefined && data.code !== 200) {
      const msg = data.msg || '请求失败'
      const expired = data.code === 401 && handleToolWebUnauthorized(res.config)
      if (!silent) {
        if (!expired) ElMessage.error(msg)
      }
      // 无论是否静默，都保持 reject 行为不变；业务码与原始体挂到 error 上，
      // 调用方据此区分「接口未就绪（401）/ 参数非法 / 无权限」，不必再猜（P5.41）
      const error = new Error(expired ? '登录已过期，请重新登录' : msg)
      error.status = data.code
      error.body = data
      return Promise.reject(error)
    }

    // 直接解包，调用方拿到的就是 data
    return data
  },
  (error) => {
    // 错误分支：axios 会把请求配置挂在 error.config 上
    const silent = !!(error && error.config && error.config.silent === true)
    const status = error && error.response ? error.response.status : 0
    const expired = status === 401 && handleToolWebUnauthorized(error.config)

    // 非静默请求的网络类错误（超时、断网、5xx 等）统一给出友好提示
    if (!silent && !expired) {
      ElMessage.error('网络异常，请稍后重试')
    }
    if (expired && error && typeof error === 'object') {
      try { error.message = '登录已过期，请重新登录' } catch (e) { /* 只读 message 时忽略 */ }
    }
    return Promise.reject(error)
  }
)

export default service
