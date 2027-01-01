/**
 * 内容聚合工具的用户归属键（owner_key）
 *
 * 约定：匿名态用 localStorage['ms.owner'] 的 32 位设备键（历史兼容键名，保持不变），
 * 请求时放在 X-Ms-Owner 头里。这里只做读取与首次生成，不碰账号态（u:<id> 由登录流程写入）。
 */
const KEY = 'ms.owner'

/** 32 位十六进制设备键（收藏/看过共用一份身份） */
export function webOwnerKey() {
  try {
    const existing = window.localStorage.getItem(KEY)
    if (existing && /^[A-Za-z0-9._-]{4,64}$/.test(existing)) return existing
    const key = newOwnerKey()
    window.localStorage.setItem(KEY, key)
    return key
  } catch (err) {
    // 隐私模式 / 禁用存储：退化成会话内键，至少本次可用
    return 'anon' + Math.random().toString(16).slice(2, 10)
  }
}

/**
 * 生成一个设备键：后端 WebOwnerResolver 只认 [A-Za-z0-9._-]{4,64}，三种写法都落在里面。
 * 优先 randomUUID（现成的标准实现，别自己造随机数），退化到 16 字节十六进制，
 * 最后退到时间戳 + 随机（http 非 localhost 时 crypto 不可用，这条兜底仍能保证身份稳定）。
 */
function newOwnerKey() {
  const c = window.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = new Uint8Array(16)
    c.getRandomValues(bytes)
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  }
  return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}

/** 站级登录 token（与 api/appAuth.js 同一个 localStorage 键；每日大赛的收藏/已看请求要带上它） */
const TOKEN_KEY = 'app.token'

function readToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || ''
  } catch (err) {
    return ''
  }
}

/**
 * 统一带上身份头：设备键始终发（登出后要能回到设备态），
 * 已登录时再加 Authorization —— 后端据此把数据算到 u:<userId> 名下，
 * 个人中心（/me）读的是同一个 owner_key，收藏/浏览记录才能真正合并。
 */
export function ownerHeaders() {
  const headers = { 'X-Ms-Owner': webOwnerKey() }
  const token = readToken()
  if (token) headers.Authorization = 'Bearer ' + token
  return headers
}

/** 当前是否是账号态（带了登录 token）：已浏览这类账号级数据只在登录时走服务端，匿名走 localStorage 兜底 */
export function hasAccountToken() {
  return Boolean(readToken())
}

/**
 * 只带登录态的请求头（有 token 才有 Authorization，没有就是空对象）。
 * 用途：公开接口也想按账号算（2027-01-01 工具可见权限：/toolInfo/list、/toolInfo/check 带 token
 * 后端才能返回非公开工具）；不带 X-Ms-Owner，设备键没必要发给公开接口。
 */
export function authHeaders() {
  const token = readToken()
  return token ? { Authorization: 'Bearer ' + token } : {}
}
