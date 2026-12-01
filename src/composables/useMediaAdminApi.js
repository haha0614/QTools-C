/**
 * useMediaAdminApi.js —— 管理端（/api/media/admin/*）接口收口
 *
 * 只在 v2 管理后台（/v2/admin）里用。与站端 useMediaApi 共用 mediaAdminRequest：
 *   - 不解包 AjaxResult，列表按若依 TableDataInfo（rows/total）读取；
 *   - 已登录时带 Bearer，未登录带设备键（写接口都会 403，由页面显示无权限）。
 *
 * 契约来源：QTools-M/src/api/media.js（旧管理端）+ 后端 MediaAdmin*Controller。
 */
import { mediaAdminRequest } from './useMediaApi'

/* ------------------------------------------------------------------ 通用 */

/** 若依 TableDataInfo / 裸数组 / {list} 三种形态归一化成 { rows, total } */
export function normalizePage(res) {
  if (Array.isArray(res)) return { rows: res, total: res.length }
  const body = res && typeof res === 'object' && res.data && typeof res.data === 'object' ? res.data : res
  const list = (body && (body.rows || body.list || body.items || body.records)) || []
  const total = body && body.total != null ? body.total : list.length
  const n = Number(total)
  return { rows: Array.isArray(list) ? list : [], total: Number.isFinite(n) ? n : 0 }
}

/** 后端错误体统一是 { error } / { msg }，HTTP 状态在 error.status 或 error.response.status */
export function adminErrorText(err) {
  const body = (err && err.body) || (err && err.response && err.response.data)
  if (body && typeof body === 'object') return String(body.error || body.msg || '')
  if (typeof body === 'string' && body) return body.slice(0, 200)
  return (err && err.message) || ''
}

export function adminErrorStatus(err) {
  const st = (err && err.status) || (err && err.response && err.response.status)
  return Number(st) || 0
}

/* ------------------------------------------------------------------ 库根 */

/** GET /admin/roots → [{ id,name,path,kind,guestVisible,note,exists,readable,videoCount,albumCount,photoCount,isDefault }] */
export function listRoots() {
  return mediaAdminRequest({ url: '/roots' })
}

/** POST /admin/roots { name, path, kind, guestVisible, note } */
export function createRoot(data) {
  return mediaAdminRequest({ url: '/roots', method: 'post', data: data || {} })
}

/** PUT /admin/roots/{id} —— 局部更新（也用于切「未登录可见」） */
export function updateRoot(id, data) {
  return mediaAdminRequest({ url: '/roots/' + encodeURIComponent(id), method: 'put', data: data || {} })
}

/** DELETE /admin/roots/{id} —— 仍有引用时后端 400，message 带引用数 */
export function deleteRoot(id) {
  return mediaAdminRequest({ url: '/roots/' + encodeURIComponent(id), method: 'delete' })
}

/* -------------------------------------------------------- 分级可见性策略 */

/** GET /admin/rating-policy → { general, guidance, restricted, items:[{value,label,guestVisible}] } */
export function getRatingPolicy() {
  return mediaAdminRequest({ url: '/rating-policy' })
}

/** PUT /admin/rating-policy —— 只传要改的档位（true = 未登录可见） */
export function setRatingPolicy(payload) {
  return mediaAdminRequest({ url: '/rating-policy', method: 'put', data: payload || {} })
}

/* ------------------------------------------------------------------ 工作室 */

/** GET /admin/studios?q=&page=&size= → { rows, total } */
export function listStudios(params) {
  return mediaAdminRequest({ url: '/studios', params: params || {} })
}

/** POST /admin/studios { name, note? } */
export function createStudio(data) {
  return mediaAdminRequest({ url: '/studios', method: 'post', data: data || {} })
}

/** PUT /admin/studios/{id} { name?, note? } */
export function updateStudio(id, data) {
  return mediaAdminRequest({ url: '/studios/' + encodeURIComponent(id), method: 'put', data: data || {} })
}

/** DELETE /admin/studios/{id} —— 有引用时后端 4xx */
export function deleteStudio(id) {
  return mediaAdminRequest({ url: '/studios/' + encodeURIComponent(id), method: 'delete' })
}

/* ------------------------------------------------------------------ 人物 */

/** GET /admin/persons?q=&page=&size= → { rows: personNode[], total, page, size }（服务端分页） */
export function listPersons(params) {
  return mediaAdminRequest({ url: '/persons', params: params || {} })
}

/** POST /admin/persons { name, alias?, gender?, birthday?, note? }（重名 409） */
export function createPerson(data) {
  return mediaAdminRequest({ url: '/persons', method: 'post', data: data || {} })
}

/** PUT /admin/persons/{id} —— 字段出现即覆盖，显式 null 清空 */
export function updatePerson(id, data) {
  return mediaAdminRequest({ url: '/persons/' + encodeURIComponent(id), method: 'put', data: data || {} })
}

/** DELETE /admin/persons/{id} —— 仍被引用时 400，msg 带 videoCount / albumCount */
export function deletePerson(id) {
  return mediaAdminRequest({ url: '/persons/' + encodeURIComponent(id), method: 'delete' })
}

/* ------------------------------------------------------------------ 媒体库（视频 / 回收站） */

/**
 * GET /admin/videos?keyword=&rating=&noTag=&hidden=&pageNum=&pageSize=
 * → TableDataInfo { rows, total }（PageHelper 读 pageNum/pageSize）
 * row: { id,title,folder,relPath,size,dur,w,h,vcodec,browserOk,poster,hidden,
 *        contentRating,reviewState,mtime,missing,lastSeen,personText,studioText,tags:[{id,name,color}] }
 */
export function listAdminVideos(params) {
  return mediaAdminRequest({ url: '/videos', params: params || {} })
}

/** PUT /admin/video/{id}/rating { rating } */
export function updateVideoRating(id, rating) {
  return mediaAdminRequest({
    url: '/video/' + encodeURIComponent(id) + '/rating',
    method: 'put',
    data: { rating: rating }
  })
}

/** POST /admin/rating/batch { type:'video'|'album', ids:[...], rating } → { requested, matched, updated } */
export function batchRating(type, ids, rating) {
  return mediaAdminRequest({
    url: '/rating/batch',
    method: 'post',
    data: { type: type, ids: ids || [], rating: rating }
  })
}

/** DELETE /admin/{kind}/{id} —— 软删到回收站（不会真删） */
export function trashItem(kind, id) {
  return mediaAdminRequest({
    url: '/' + encodeURIComponent(kind) + '/' + encodeURIComponent(id),
    method: 'delete'
  })
}

/**
 * GET /admin/trash?kind=&keyword=&pageNum=&pageSize= → { rows, total }
 * row: { kind,id,name,originalRel,orphan,trashRel,bytes,deletedAt,isDir,thumbUrl }
 */
export function listTrash(params) {
  return mediaAdminRequest({ url: '/trash', params: params || {} })
}

/** GET /admin/trash/stats → { count, bytes, byKind:{video:{count,bytes},album:{...},photo:{...}} } */
export function trashStats() {
  return mediaAdminRequest({ url: '/trash/stats' })
}

/** POST /admin/trash/restore { kind, id, trashRel? } */
export function restoreTrash(data) {
  return mediaAdminRequest({ url: '/trash/restore', method: 'post', data: data || {} })
}

/* ------------------------------------------------------------------ 内容审核 */

/** GET /admin/review/summary → { album:{pending,approved,rejected}, video:{...} } */
export function reviewSummary() {
  return mediaAdminRequest({ url: '/review/summary' })
}

/**
 * GET /admin/review/list?type=album|video&state=pending|approved|rejected|all&keyword=&page=&size=
 * → { rows, total, page, size, type, state }（非 TableDataInfo，字段是 page/size 不是 pageNum/pageSize）
 * album row: { id,title,dir,count,bytes,cover,contentRating,reviewState,confirmed,mtime,persons,personIds,primaryPerson }
 * video row: { id,title,dir,bytes,poster,relPath,dur,w,h,contentRating,reviewState,mtime,persons... }
 */
export function reviewList(params) {
  return mediaAdminRequest({ url: '/review/list', params: params || {} })
}

/** POST /admin/review/state { type:'album'|'video', ids:[...], state:'approved'|'rejected'|'pending' } */
export function reviewSetState(type, ids, state) {
  return mediaAdminRequest({
    url: '/review/state',
    method: 'post',
    data: { type: type, ids: ids || [], state: state }
  })
}

/** POST /admin/review/inbound/approve { ids:[albumId...] } —— 通过并采纳（review_state=approved + confirmed=1） */
export function reviewInboundApprove(ids) {
  return mediaAdminRequest({
    url: '/review/inbound/approve',
    method: 'post',
    data: { ids: ids || [] }
  })
}

/* ------------------------------------------------- 视频编辑（标签/人物/工作室） */

/** GET /admin/tags → 裸数组 [{id,name,color,useCount,parentId,path}]（字典很小，一次全量取） */
export function listAdminTags() {
  return mediaAdminRequest({ url: '/tags' })
}

/** GET /admin/persons?page=&size=&q= → { rows:[{id,name,alias,...}], total, page, size } */
export function listAdminPersons(params) {
  return mediaAdminRequest({ url: '/persons', params: params || {} })
}

/** PUT /admin/video/{id}/meta { tagIds:[...] } —— 全量替换该视频的标签（[] = 清空） */
export function saveVideoTags(id, tagIds) {
  return mediaAdminRequest({
    url: '/video/' + encodeURIComponent(id) + '/meta',
    method: 'put',
    data: { tagIds: tagIds || [] }
  })
}

/** GET /admin/video/{id}/persons → [{id,name,alias,role}]（编辑弹层回填） */
export function getVideoPersons(id) {
  return mediaAdminRequest({ url: '/video/' + encodeURIComponent(id) + '/persons' })
}

/** PUT /admin/videos/{id}/persons { personIds:[...] }（[] = 解除全部，后端落「素人」占位） */
export function replaceVideoPersons(id, personIds) {
  return mediaAdminRequest({
    url: '/videos/' + encodeURIComponent(id) + '/persons',
    method: 'put',
    data: { personIds: personIds || [] }
  })
}

/** GET /admin/video/{id}/studios → [{id,name}]（编辑弹层回填，不含已隐藏工作室） */
export function getVideoStudios(id) {
  return mediaAdminRequest({ url: '/video/' + encodeURIComponent(id) + '/studios' })
}

/** PUT /admin/videos/{id}/studios { studioIds:[...] }（[] = 解除全部） */
export function replaceVideoStudios(id, studioIds) {
  return mediaAdminRequest({
    url: '/videos/' + encodeURIComponent(id) + '/studios',
    method: 'put',
    data: { studioIds: studioIds || [] }
  })
}

/** GET /admin/video/{id}/meta → { rating, tags:[{id,name,color}], markers:[...] }（编辑弹层回填标签用） */
export function getVideoMeta(id) {
  return mediaAdminRequest({ url: '/video/' + encodeURIComponent(id) + '/meta' })
}
