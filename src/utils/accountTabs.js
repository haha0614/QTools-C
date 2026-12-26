/**
 * accountTabs.js —— 个人中心弹窗的 tab 名工具（纯函数，路由与组件共用）
 * 弹窗由 URL query ?account=<tab> 驱动（m05094 起个人中心由整页改为居中弹窗、保留 URL 参数）：
 *   profile（默认）/ messages / favorites / history / security
 * 旧值 points 统一落到 history；未知值回退 profile。
 */
export const ACCOUNT_TAB_KEYS = ['profile', 'messages', 'favorites', 'history', 'security']

export function normalizeAccountTab(raw) {
  const value = Array.isArray(raw) ? raw[0] : raw
  const key = typeof value === 'string' ? value : ''
  const normalized = key === 'points' ? 'history' : key
  return ACCOUNT_TAB_KEYS.includes(normalized) ? normalized : 'profile'
}
