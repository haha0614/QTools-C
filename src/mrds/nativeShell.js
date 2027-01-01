/**
 * nativeShell.js —— 每日大赛原生壳（Electron / Android WebView）桥接
 *
 * 浏览器里所有方法都返回 false / 不执行任何动作；只有原生壳在 User-Agent 里
 * 追加了 QToolsMrdsApp 标识，或注入 window.QToolsMrdsNative 时才会生效。
 * 原生壳的「切换设备」入口走原生侧本地选择器，不影响浏览器普通访问。
 */
export function isNativeShell() {
  if (typeof window === 'undefined') return false
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || ''
  return /QToolsMrdsApp/i.test(ua) || Boolean(window.QToolsMrdsNative)
}

/**
 * 打开原生壳的设备选择器。
 * Electron 预加载脚本暴露 openServerPicker；Android WebView 注入同名 JS 接口。
 * 两者都没有时退回自定义 scheme（由原生 WebViewClient 拦截，不产生网络请求）。
 */
export function openServerPicker() {
  if (typeof window === 'undefined' || !isNativeShell()) return false
  try {
    if (window.QToolsMrdsNative && typeof window.QToolsMrdsNative.openServerPicker === 'function') {
      window.QToolsMrdsNative.openServerPicker()
      return true
    }
    window.location.href = 'mrds-shell://servers'
    return true
  } catch (err) {
    return false
  }
}
