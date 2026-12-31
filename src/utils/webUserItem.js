import request from '@/utils/request'
import { ownerHeaders } from '@/utils/webOwner'

/** 收藏 / 看过 的 id 列表 */
export function fetchUserFlags() {
  return request({ url: '/tool/web/user-flags', method: 'get', silent: true, headers: ownerHeaders() })
}

/** 切换收藏 */
export function toggleFav(postId, on) {
  return request({ url: '/tool/web/fav', method: 'post', silent: true, headers: ownerHeaders(), params: { postId, on: on ? 1 : 0 } })
}

/** 我的收藏 / 浏览记录（kind: fav | seen） */
export function fetchUserItems(kind, page = 1, size = 24, params = {}) {
  return request({ url: '/tool/web/user-items', method: 'get', silent: true, headers: ownerHeaders(), params: { ...params, kind, page, size } })
}

/** 标记看过 */
export function markSeen(postId) {
  return request({ url: '/tool/web/seen', method: 'post', silent: true, headers: ownerHeaders(), params: { postId } })
}

/** 已浏览（停留）状态：传入帖子 id 列表，返回其中已记为已浏览的那些（与 seen 互不影响） */
export function fetchViewedIds(ids) {
  return request({ url: '/tool/web/viewed-ids', method: 'get', silent: true, headers: ownerHeaders(), params: { ids: ids.join(',') } })
}

/** 批量上报已浏览（帖子在视口内累计停留达到阈值） */
export function markViewed(ids) {
  return request({ url: '/tool/web/viewed', method: 'post', silent: true, headers: ownerHeaders(), data: { ids } })
}
