/**
 * HLS 源适配器 —— 把 hls.js 与"清单失效要重签"的处理收在一处。
 *
 * 契约：
 *   { kind, url, capabilities, attach(videoEl) -> cleanup }
 * capabilities 用来做能力协商：quality 插件只有在 qualities 非空时才会挂载。
 */
/**
 * 给 hls.js 的原始 XHR 补上登录态：hls.js 不经过 axios 拦截器，
 * 请求 /api/tool/web/hls/* 时不会自带 Authorization；工具设为「登录可见/指定用户」后
 * 后端 @RequiresTool 会把这些请求当匿名拒掉（403 need_login），前端还误报成「源站地址已过期」重试 9 次。
 * 只对同源请求加头，避免把 token 带给第三方地址。
 */
function applyAuthHeader(xhr, url) {
  try {
    if (typeof localStorage === 'undefined' || typeof location === 'undefined') return
    const target = new URL(url, location.href)
    if (target.origin !== location.origin) return
    const token = localStorage.getItem('app.token')
    if (!token) return
    // hls.js 1.5 在调用 xhrSetup 时还没 open（readyState=0），未 open 的 XHR 不能 setRequestHeader；
    // 先自己 open，hls.js 的 openAndSendXhr 看到 readyState=1 会跳过 open 直接设它自己的头并 send。
    if (xhr.readyState === 0) xhr.open('GET', url, true)
    xhr.setRequestHeader('Authorization', 'Bearer ' + token)
  } catch (e) { /* 非浏览器环境或非法 URL，忽略 */ }
}

function responseTextOf(data) {
  try {
    const raw = data && data.response && data.response.data
    if (!raw) return ''
    if (typeof raw === 'string') return raw
    if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
      return new TextDecoder('utf-8').decode(raw)
    }
  } catch (e) { /* 忽略 */ }
  return ''
}

export function hlsSource(url, opts = {}) {
  const maxRetry = Number(opts.maxRetry ?? 9)
  const retryDelay = Number(opts.retryDelay ?? 2000)
  const onRetry = opts.onRetry
  return {
    kind: 'hls',
    url,
    /** 能力由调用方给（画质/雪碧图/标记/字幕），没有就是空对象 —— 插件据此决定挂不挂 */
    capabilities: opts.capabilities || { qualities: [] },
    async attach(videoEl, api) {
      // hls.min.js 是 UMD：ESM 里没有 export，只会把构造函数挂到 window.Hls
      await import('@/vendor/hls.min.js')
      const Hls = typeof window !== 'undefined' ? window.Hls : null
      if (!Hls || !Hls.isSupported()) {
        // Safari 等原生支持 HLS 的浏览器直接交给 video 元素
        if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
          videoEl.src = url
          return () => { videoEl.removeAttribute('src'); videoEl.load() }
        }
        api.fail('当前浏览器不支持 HLS 播放')
        return () => {}
      }
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        manifestLoadingMaxRetry: 1,
        // 每个清单/分片/密钥请求都会走这里，token 每次现读，重新登录后无需重建播放器
        xhrSetup(xhr, reqUrl) { applyAuthHeader(xhr, reqUrl) }
      })
      let retries = 0
      let disposed = false
      const timer = { id: 0 }
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data || !data.fatal || disposed) return
        // 后端明确回 503 source_unreachable = 源站域名失效/连不上，重签也要先打开同一个域名。
        // 这种失败重试多少次都是白等（原先 9 次约 55 秒），直接给用户结论。
        const status = data.response && data.response.code
        if (status === 503) {
          api.fail('源站暂时无法访问，地址可能已更换；站点每 30 分钟自动同步新地址，稍后再试')
          return
        }
        // 工具权限拒绝（403）：need_login / no_permission 等，重试也不会变，直接按后端 reason 给准确提示
        if (status === 403) {
          let msg = ''
          let reason = ''
          try {
            const body = JSON.parse(responseTextOf(data) || '{}')
            reason = body && body.reason ? String(body.reason) : ''
            msg = body && body.msg ? String(body.msg) : ''
          } catch (e) { /* 非 JSON 响应 */ }
          if (reason === 'need_login') api.fail('登录状态已失效，请重新登录后再播放')
          else if (reason === 'no_permission') api.fail('当前账号没有该工具的使用权限')
          else api.fail(msg || '没有权限访问该播放地址')
          return
        }
        // 后端回 410 segment_gone = 重签证明源站这一帖只有 K 段，而我们要的是第 N(>=K) 段：
        // 第 N 段源站已经删了，重试只会拿到同一个结论，直接给用户说法。
        if (status === 410) {
          api.fail('这一段源站已下架，没有可播的地址（同帖其它段不受影响）')
          return
        }
        const isNetwork = Hls.ErrorTypes && data.type === Hls.ErrorTypes.NETWORK_ERROR
        if (isNetwork && retries < maxRetry) {
          retries += 1
          api.retrying({ attempt: retries, max: maxRetry })
          if (onRetry) { try { onRetry(retries) } catch (e) { /* 忽略 */ } }
          // 清单级失败必须 loadSource 重拉；startLoad 只重试媒体加载
          // 退避 2/2/3/4/6 秒：固定间隔会让"第 2 次就成功"的情况白等
          // 后端重签实测 8~30 秒（见 WebPlayController.resignAsync 的排队），
          // 原来 5 次 / 17 秒窗口经常不够 → 拉长到 9 次 / 约 55 秒
          const DELAYS = [2000, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 12000]
          const delay = DELAYS[Math.min(retries - 1, DELAYS.length - 1)] || retryDelay
          timer.id = setTimeout(() => {
            if (disposed) return
            try { hls.loadSource(url) } catch (e) { /* 已销毁 */ }
          }, delay)
          return
        }
        api.fail(data.details || data.type || '播放失败')
      })
      hls.loadSource(url)
      hls.attachMedia(videoEl)
      return () => {
        disposed = true
        if (timer.id) clearTimeout(timer.id)
        try { hls.destroy() } catch (e) { /* 已销毁 */ }
      }
    }
  }
}

/** 普通直链（mp4 等）：不需要额外库，直接喂 <video> */
export function fileSource(url, opts = {}) {
  return {
    kind: 'file',
    url,
    capabilities: opts.capabilities || {},
    attach(videoEl, api) {
      videoEl.src = url
      const onErr = () => api.fail('视频加载失败')
      videoEl.addEventListener('error', onErr)
      return () => {
        videoEl.removeEventListener('error', onErr)
        videoEl.removeAttribute('src')
        try { videoEl.load() } catch (e) { /* 忽略 */ }
      }
    }
  }
}
