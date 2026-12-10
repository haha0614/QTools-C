/**
 * 每日大赛列表快照（写入在 MrdsTool.vue，读取在 MrdsTool.vue 与 router 的 scrollBehavior）。
 * 抽出来是因为路由要判断"这次返回列表页会不会自己恢复位置"，两边必须用同一个 key 和新鲜度。
 */
export const MRDS_LIST_STATE_KEY = 'ms.mrds.listState'
export const MRDS_LIST_STATE_TTL = 30 * 60 * 1000

/** 有没有"能用来恢复"的快照：有 page 且没过期 */
export function hasFreshMrdsListState() {
  try {
    const raw = window.sessionStorage.getItem(MRDS_LIST_STATE_KEY)
    if (!raw) return false
    const state = JSON.parse(raw)
    if (!state || Number(state.page) < 1) return false
    return Date.now() - (Number(state.at) || 0) < MRDS_LIST_STATE_TTL
  } catch (err) {
    return false
  }
}
