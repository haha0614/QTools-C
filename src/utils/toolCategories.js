/**
 * toolCategories.js —— 工具分类的唯一口径（2027-01-01 侧栏分类子项）
 *
 * 首页 / 全部工具页的分类 chips、侧栏「全部工具」下的分类子项、可见工具清单都要用同一套 key / 文案 / 归一规则。
 * 后端 tool_info.category 可能给 video（每日大赛）或缺省（去水印旧数据为 NULL），统一在这里归到 6 个标准分类之一。
 */

/** 标准分类（顺序即侧栏 / chips 的展示顺序） */
export const TOOL_CATEGORIES = Object.freeze([
  { key: 'text', label: '文本' },
  { key: 'encode', label: '编码' },
  { key: 'generate', label: '生成' },
  { key: 'security', label: '安全' },
  { key: 'dev', label: '开发' },
  { key: 'media', label: '媒体' }
])

/** 后端分类别名 → 标准 key（每日大赛后端给的是 video，归到 媒体） */
export const CATEGORY_ALIAS = Object.freeze({ video: 'media' })

/** 后端旧数据没有分类字段时按工具 id 兜底映射（id 与 QTools/sql/qtools/tool_init.sql 对齐） */
export const CATEGORY_BY_ID = Object.freeze({
  1: 'text',
  2: 'text',
  3: 'security',
  5: 'encode',
  6: 'encode',
  7: 'dev',
  8: 'dev',
  9: 'media',
  10: 'media'
})

/** 是否标准分类 key */
export function isKnownCategory(key) {
  return TOOL_CATEGORIES.some((c) => c.key === key)
}

/** 分类文案（未知 key 原样返回） */
export function categoryLabel(key) {
  const hit = TOOL_CATEGORIES.find((c) => c.key === key)
  return hit ? hit.label : (key || '')
}

/**
 * 解析单个工具（后端原始条目或前端归一化条目）的标准分类 key
 * 优先用后端 category（含别名转换），否则按 id 兜底，最后归 other
 * @param {{id?:number, category?:string|null}} item
 * @returns {string}
 */
export function resolveToolCategory(item) {
  if (!item || typeof item !== 'object') return 'other'
  const raw = item.category
  if (raw) return CATEGORY_ALIAS[raw] || raw
  const byId = CATEGORY_BY_ID[item.id]
  if (byId) return byId
  return 'other'
}

/**
 * 从一批工具里挑出「有工具的分类」，按 TOOL_CATEGORIES 顺序返回
 * @param {Array<{category?:string}>} items 已解析过 category 的条目
 * @returns {Array<{key:string,label:string}>}
 */
export function categoriesOfTools(items) {
  const present = new Set((Array.isArray(items) ? items : []).map((item) => item && item.category).filter(Boolean))
  return TOOL_CATEGORIES.filter((c) => present.has(c.key))
}
