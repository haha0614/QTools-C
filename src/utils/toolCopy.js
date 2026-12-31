/**
 * 工具展示短文案（首页 / 全部工具页共用一套，避免两页各写一份）
 * 按路由覆盖后端 toolDesc（后端仍是长文案，不改库）；全文案见后台管理。
 * 宽度实测见 DESIGN.md §7：1280 四列时描述区约 213px，这些短文案全部单行不折行。
 */
export const TOOL_SHORT_DESC = {
  '/tool/json': 'JSON格式化、压缩、语法校验',
  '/tool/text-count': '统计汉字、字符、行数，可清除空格',
  '/tool/pwd-gen': '自定义长度，支持大小写数字符号',
  '/tool/timestamp': 'Unix 时间戳与日期双向转换',
  '/tool/codec': 'Base64、URL、HTML 实体互转',
  '/tool/regex': '实时匹配高亮、捕获组与替换预览',
  '/tool/cron': '看懂 5 字段 cron 与执行时间',
  '/tool/watermark': '粘贴抖音链接，取回无水印原片',
  '/tool/mrds': '去广告，按分类与标签浏览内容'
}

// 未收录的路由回落到后端 toolDesc
export function shortToolDesc(route, fallback) {
  return TOOL_SHORT_DESC[route] || fallback
}
