/**
 * 内容聚合工具的用户归属键（owner_key）
 *
 * 约定与媒体站一致：匿名态用 localStorage['ms.owner'] 的 32 位设备键，
 * 请求时放在 X-Ms-Owner 头里。这里只做读取与首次生成，不碰账号态（u:<id> 由登录流程写入）。
 */
const KEY = 'ms.owner'

/** 稳定匿名设备键（与媒体站同一存储键，收藏/看过可跨模块共用一份身份） */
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
 * 个人中心（/me）与媒体站读的是同一个 owner_key，收藏/浏览记录才能真正合并。
 */
export function ownerHeaders() {
  const headers = { 'X-Ms-Owner': webOwnerKey() }
  const token = readToken()
  if (token) headers.Authorization = 'Bearer ' + token
  return headers
}
