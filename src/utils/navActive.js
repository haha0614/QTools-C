/**
 * navActive.js —— 侧栏选中态的唯一判定（P4.3）
 *
 * 为什么单独成文件：AppShell.vue 里的 isActive 是一段纯计算，写在 SFC 的 <script setup> 里
 * 没法直接单测。抽出来后可以用 node 直跑断言。
 *
 * 规则：
 *   - item.action    **动作项**，永远不高亮（它 to 指向某个页面，但点它是触发动作而不是导航）；
 *   - '/'(首页)      只认路径恰为 '/'；
 *   - item.exact    只认路径恰为 item.to；
 *   - item.also     额外认这些前缀的子路径（如父项追加更细的子路径前缀）；
 *   - 其余默认「自身或子路径」匹配（/tools、/tool/mrds …）。
 * 全部判据都是「等于」或「前缀 + '/'」，因此 /tool/mrds 不会误吞 /tool/mrdsx。
 */
/** 路径归一化：去掉查询串 / hash / 结尾多余斜杠（/tools/ → /tools），根路径保持 '/' */
export function normalizeNavPath(path) {
  const raw = path == null ? '' : String(path)
  const cut = raw.split('#')[0].split('?')[0]
  const trimmed = cut.replace(/\/+$/, '')
  return trimmed === '' ? '/' : trimmed
}

/**
 * 单个侧栏项在当前路径下是否高亮。
 * @param {{to:string, exact?:boolean, also?:string[], action?:string}} item 侧栏项（to 必填）
 * @param {string} path 当前路径（通常传 route.path）
 */
export function isNavActive(item, path) {
  if (!item) return false
  // 动作项（item.action）不是「位置」，没有自己的路径：任何路径下都不高亮
  if (item.action) return false
  const cur = normalizeNavPath(path)
  const to = normalizeNavPath(item.to)
  if (!to) return false
  if (to === '/') return cur === '/'
  if (item.exact) return cur === to
  const bases = [to]
  if (Array.isArray(item.also)) {
    for (const extra of item.also) {
      const base = normalizeNavPath(extra)
      if (base && base !== '/') bases.push(base)
    }
  }
  for (const base of bases) {
    if (cur === base || cur.startsWith(base + '/')) return true
  }
  return false
}

/**
 * 当前路径下全部高亮的侧栏项（按传入顺序）。AppShell 的渲染只用 isNavActive；
 * 这个聚合函数是给「对照表」类自查/单测用的，避免测试自己拼一遍判定逻辑。
 */
export function activeNavTos(items, path) {
  return (Array.isArray(items) ? items : []).filter((it) => isNavActive(it, path)).map((it) => it.to)
}
