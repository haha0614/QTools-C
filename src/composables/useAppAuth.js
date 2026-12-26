/**
 * useAppAuth.js —— 用户端登录态（reactive 单例）
 * 用途：全站唯一的账号状态来源；项目未安装 pinia，因此用模块级 reactive 单例实现同一效果。
 * 状态：state = { token, user, loading, restored }
 *   - token    登录 token（唯一真源是 localStorage['app.token']）
 *   - user     /me 或登录返回的用户信息（含 identities）
 *   - loading  请求中标记，用于按钮防重复提交
 *   - restored 是否已尝试过「刷新后恢复」，避免路由守卫每次都请求 /me
 * 约定：任何接口返回 401 → 立刻清 token 与 user（不弹全局提示，由页面自行决定是否跳登录页）。
 */
import { reactive } from 'vue'
import * as appAuthApi from '@/api/appAuth'
import { webOwnerKey } from '@/utils/webOwner'


const { TOKEN_KEY, USER_KEY } = appAuthApi

/** 读取 localStorage 中的用户缓存，解析失败一律当没有 */
function readUserCache() {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* 隐私模式下可能抛错：忽略，内存态照常工作 */
  }
}

function removeStorage(key) {
  try {
    localStorage.removeItem(key)
  } catch {
    /* 同上 */
  }
}

// 2026-12-26：旧版本曾把 token 同步到非 HttpOnly 的 qtools_app_token cookie，
// 但后端没有任何地方读取它（过滤器只认 Authorization: Bearer），属于死功能且扩大 XSS 面。
// 这里清掉浏览器里可能残留的旧 cookie，不再写入。
try {
  if (typeof document !== 'undefined') {
    document.cookie = 'qtools_app_token=; Path=/; Max-Age=0; SameSite=Lax'
  }
} catch {
  /* 忽略：cookie 被禁用时本来也没有旧值要清 */
}

/** P6.27：登录态变化后整页刷新（索引、收藏、列表都按账号算，不能只改内存里的 token） */
function reloadSoon() {
  if (typeof window === 'undefined') return
  setTimeout(() => { try { window.location.reload() } catch (err) { /* 忽略 */ } }, 60)
}

/** 全局唯一的登录态 */
const state = reactive({
  token: (typeof localStorage !== 'undefined' && localStorage.getItem(TOKEN_KEY)) || '',
  user: typeof localStorage !== 'undefined' ? readUserCache() : null,
  loading: false,
  restored: false
})

/** 清空登录态：401 与主动退出共用 */
function clearAuth() {
  state.token = ''
  state.user = null
  removeStorage(TOKEN_KEY)
  removeStorage(USER_KEY)
}

// 401 由 api 层统一广播到这里，页面层无需逐处处理
appAuthApi.setUnauthorizedHandler(clearAuth)

/** 写入登录结果（登录 / 注册返回体都走这里） */
function applySession(data) {
  if (data && data.token) {
    state.token = data.token
    writeStorage(TOKEN_KEY, data.token)
  }
  if (data && data.user) {
    state.user = data.user
    writeStorage(USER_KEY, JSON.stringify(data.user))
  }
}

/**
 * 用户名 + 密码登录
 * @param {string} identifier 用户名（后端也接受绑定后的邮箱/手机号）
 * @param {string} password 明文密码
 * @returns {Promise<{token:string, expiresIn:number, user:object}>} 失败时抛出带 status 的 Error
 */
async function doLogin(identifier, password) {
  state.loading = true
  try {
    const res = await appAuthApi.login({ identifier, password })
    applySession(res)
    // 2026-12-26：把本设备匿名态下的收藏/浏览/屏蔽/下载/字幕认领到账号 u:<id>（幂等）。
    // 失败不能阻断登录（例如后端旧版本没有该接口），只记 warning。
    try {
      await appAuthApi.claimDevice(webOwnerKey())
    } catch (claimErr) {
      console.warn('[qtools] 登录后认领设备数据失败（不影响登录）：', claimErr && claimErr.message)
    }
    // P6.27：登录后必须让页面重新取一次索引 —— 索引里有「按账号上限过滤」的结果，
    // 不刷新会继续显示未登录时那份（反之登出同理）。整页刷新最省事也最不会漏。
    reloadSoon()
    return res
  } finally {
    state.loading = false
  }
}

/**
 * 注册（开放注册；2026-11-30 起不再需要邀请码）
 *
 * P5.79 起后端是「审核制」：注册成功返回 { user, pending:true, message }，**没有 token**。
 * 因此这里不再自动登录——待审核账号登录必然 403，硬登一次只会把「注册成功」变成一条红色错误。
 * 是否自动登录由响应里的 pending 决定，前端不写死：万一以后关掉审核（后端不再回 pending），
 * 旧行为（自动登录）自动恢复。
 *
 * @param {{username:string,password:string,nickname?:string}} payload
 * @returns {Promise<object>} 后端注册响应（pending=true 表示等待审核）
 */
async function doRegister(payload) {
  state.loading = true
  try {
    const res = await appAuthApi.register(payload)
    if (res && res.pending) {
      // 待审核：不建登录态（不写 token、不写 user），等站长审核通过后再登录
      return res
    }
    if (res && res.token) {
      applySession(res)
    } else {
      try {
        await doLogin(payload.username, payload.password)
      } catch (loginErr) {
        // 账号已经建好了，只是随后的自动登录没成功：把这件事标在错误上，
        // 让调用方提示「注册成功，请登录」，而不是把登录失败当成注册失败
        if (loginErr && typeof loginErr === 'object') loginErr.registerSucceeded = true
        throw loginErr
      }
    }
    // 注册与登录都没带回 user 时才补一次 /me；失败不影响注册结果（仅缺昵称显示）
    if (!state.user && res && res.user) {
      state.user = res.user
      writeStorage(USER_KEY, JSON.stringify(res.user))
    }
    return res
  } finally {
    state.loading = false
  }
}

/**
 * 拉取当前用户（刷新页面后恢复登录态 / 账号页兜底）
 * 只做「静默恢复」：不抛异常、不弹提示。401 已被拦截器清登录态，其它错误保留 token 以便重试。
 * @returns {Promise<object|null>} 成功返回用户对象，失败返回 null
 */
async function fetchMe() {
  if (!state.token) {
    state.restored = true
    return null
  }
  state.loading = true
  try {
    const me = await appAuthApi.getMe()
    if (me && typeof me === 'object') {
      state.user = me
      writeStorage(USER_KEY, JSON.stringify(me))
    }
    return state.user
  } catch (err) {
    if (err && err.status === 401) {
      clearAuth()
      return null
    }
    // P6.26：非 401 失败（后端重启 / 网络抖动）不能只留 token —— 那会变成
    // 「界面显示未登录、接口却带着登录态」的鬼状态（分级筛选因此看起来没生效）。
    // 重试一次；仍拿不到用户就按「会话不可用」清掉 token，保证界面与接口口径一致。
    try {
      const me = await appAuthApi.getMe()
      if (me && typeof me === 'object') {
        state.user = me
        writeStorage(USER_KEY, JSON.stringify(me))
        return me
      }
    } catch (retryErr) {
      if (retryErr && retryErr.status === 401) clearAuth()
    }
    if (!state.user) clearAuth()
    return null
  } finally {
    state.loading = false
    state.restored = true
  }
}

/**
 * 退出登录：先调后端撤销会话（失败也继续清本地），保证按钮永远有效
 */
async function doLogout() {
  try {
    if (state.token) await appAuthApi.logout()
  } catch (err) {
    // 后端未就绪 / 网络异常时不影响本地退出
    console.warn('[qtools] 退出登录接口失败，仅清理本地登录态：', err && err.message)
  } finally {
    clearAuth()
    state.restored = true
    // P6.27：登出后整页刷新：索引/收藏/播放列表都是按账号算的，留在内存里会「登出了还看得见」
    reloadSoon()
  }
}

/** 修改昵称：成功后同步内存与缓存里的用户信息 */
async function updateProfile(nickname) {
  const me = await appAuthApi.updateProfile({ nickname })
  if (me && typeof me === 'object') {
    state.user = me
    writeStorage(USER_KEY, JSON.stringify(me))
  }
  return me
}

/** 修改密码：成功后其他设备会话被撤销，当前会话保留 */
async function changePassword(oldPassword, newPassword) {
  return appAuthApi.changePassword({ oldPassword, newPassword })
}

const auth = { state, doLogin, doRegister, fetchMe, doLogout, clearAuth, updateProfile, changePassword }

/** 组合式用法：useAppAuth() 返回同一个单例 */
export function useAppAuth() {
  return auth
}

export default auth

