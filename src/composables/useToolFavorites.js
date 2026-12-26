/**
 * useToolFavorites.js —— 工具收藏（全站单例）
 *
 * 用途：首页 / 全部工具页的卡片星标，与个人中心「收藏 → 收藏的工具」共用一套状态。
 * 数据：GET /api/tool/web/tool-favorites（登录 Bearer 或 X-Ms-Owner 设备键，由 request.js 自动带身份头）。
 *      工具数量很少，一次 size=100 取全量；不做分页。
 * 写：POST /api/tool/web/tool-favorite?toolId=&on=1|0；返回 { ok, fav } 写回本地集合并返回新状态。
 * 失败：星标加载失败不阻断工具页（只 console.warn），点击失败弹一次错误提示并保持原状态。
 */
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { getToolFavorites, toggleToolFavorite } from '@/api/tool'

// ---------- 模块级单例状态 ----------
const favoriteIds = ref([])
const loaded = ref(false)
const loading = ref(false)
const pendingId = ref(null)
let ready = false

function toolIdOf(tool) {
  if (tool === null || tool === undefined) return NaN
  if (typeof tool === 'object') return Number(tool.id !== undefined ? tool.id : tool.toolId)
  return Number(tool)
}

function isFavorite(toolId) {
  const id = Number(toolId)
  return Number.isFinite(id) && favoriteIds.value.includes(id)
}

async function loadToolFavorites(force = false) {
  if (loading.value) return
  if (ready && !force) return
  loading.value = true
  try {
    const res = (await getToolFavorites(1, 100, true)) || {}
    const rows = Array.isArray(res.rows) ? res.rows : []
    favoriteIds.value = rows.map((row) => toolIdOf(row)).filter((id) => Number.isFinite(id))
    loaded.value = true
    ready = true
  } catch (err) {
    // 星标不是主内容：加载失败保持上次状态，不让工具页报错
    console.warn('[useToolFavorites] 加载工具收藏失败：', err)
  } finally {
    loading.value = false
  }
}

async function setFavorite(toolOrId, next) {
  const toolId = toolIdOf(toolOrId)
  if (!Number.isFinite(toolId) || pendingId.value !== null) return null
  pendingId.value = toolId
  try {
    const res = (await toggleToolFavorite(toolId, next, true)) || {}
    if (!res.ok) {
      ElMessage.error(res.error || '操作失败，请稍后重试')
      return null
    }
    const fav = res.fav !== false
    if (fav) {
      if (!favoriteIds.value.includes(toolId)) favoriteIds.value = favoriteIds.value.concat(toolId)
    } else {
      favoriteIds.value = favoriteIds.value.filter((id) => id !== toolId)
    }
    loaded.value = true
    ready = true
    return fav
  } catch (err) {
    ElMessage.error((err && err.message) || '操作失败，请稍后重试')
    return null
  } finally {
    pendingId.value = null
  }
}

/** 切换收藏状态，返回新状态（true 已收藏 / false 已取消 / null 失败） */
function toggleFavorite(toolOrId) {
  const toolId = toolIdOf(toolOrId)
  if (!Number.isFinite(toolId)) return null
  return setFavorite(toolId, !isFavorite(toolId))
}

/** 明确取消收藏（个人中心「收藏的工具」用：不依赖本地集合是否已加载） */
function unfavorite(toolOrId) {
  const toolId = toolIdOf(toolOrId)
  if (!Number.isFinite(toolId)) return null
  return setFavorite(toolId, false)
}

export function useToolFavorites() {
  return {
    favoriteIds,
    loaded,
    loading,
    pendingId,
    loadToolFavorites,
    isFavorite,
    toggleFavorite,
    unfavorite
  }
}
