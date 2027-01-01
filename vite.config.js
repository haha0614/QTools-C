/**
 * Vite 构建配置
 * 用途：注册 Vue 插件、配置 @ 别名、开发服务器端口与 /api 代理。
 */
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * 开发 / 预览服务器：/mrds 与 /mrds/** 改写到 mrds.html（生产由 nginx 做同样的静态路由）。
 * 浏览器地址栏保持 /mrds 不变，Vue Router 才会按 /mrds 匹配独立页面路由。
 */
function mrdsDevRewrite() {
  const rewrite = (req) => {
    const url = req && req.url ? req.url : ''
    if (!/^\/mrds(?:\/|\?|$)/.test(url)) return
    const queryIndex = url.indexOf('?')
    req.url = '/mrds.html' + (queryIndex >= 0 ? url.slice(queryIndex) : '')
  }
  return {
    name: 'mrds-dev-rewrite',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        rewrite(req)
        next()
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, _res, next) => {
        rewrite(req)
        next()
      })
    }
  }
}

export default defineConfig(({ command, mode }) => {
  // 读取 .env / .env.development 等环境变量（第三个参数为空串表示加载全部前缀）
  const env = loadEnv(mode, process.cwd(), '')

  // 后端服务地址，未配置时回退到本地 8080
  const proxyTarget = env.VITE_PROXY_TARGET || 'http://localhost:8080'

  // Windows + Node 24 下 esbuild 0.21 在构建结束清理临时目录会 EPERM
  // （`remove <TEMP>\esbuild-xxx: Access is denied`），导致 vite build 在 rendering chunks 后失败、dist 无产物。
  // 规避：仅构建时关闭 vite 的 esbuild 转译与压缩（产物未压缩，自托管可接受）；dev 不受影响。
  const esbuildWorkaround = command === 'build'
    ? { esbuild: false, build: { minify: false } }
    : {}

  return {
    ...esbuildWorkaround,
    plugins: [vue(), mrdsDevRewrite()],

    build: {
      ...(esbuildWorkaround.build || {}),
      rollupOptions: {
        input: {
          index: fileURLToPath(new URL('./index.html', import.meta.url)),
          mrds: fileURLToPath(new URL('./mrds.html', import.meta.url))
        }
      }
    },

    resolve: {
      // @ 指向 src 目录，供全项目使用绝对导入
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    },

    css: {
      preprocessorOptions: {
        scss: {
          // 使用 Sass 现代化 JS API（Vite 5.4+ 支持），消除 Dart Sass 的
          // "legacy-js-api is deprecated" 弃用告警（该 API 将在 Dart Sass 2.0 移除）。
          // 注意：'modern-compiler' 需要额外安装 sass-embedded 包；本项目只装了 sass，
          // 因此用 'modern'（同为现代化 API，只是走 sass 包自身的实现）。
          api: 'modern'
        }
      }
    },

    server: {
      port: 5173,
      // 忽略编辑器/工具写文件时产生的临时目录，否则 Windows 上会 EBUSY 崩溃（Node 24 + vite 5/6 实测，会直接杀掉 dev server）
      watch: {
        ignored: ['**/.*.tmpdir/**', '**/*.tmp', '**/node_modules/**', '**/dist/**']
      },
      proxy: {
        // 后端接口本身即 /api/xxx，因此不做 rewrite
        '/api': {
          target: proxyTarget,
          changeOrigin: true
        },
        // 抓取素材（封面/视频/字幕）线上由 nginx 的 /web/ 提供；dev 下也走它，
        // 否则 devtools/player-lab 取片、取 <track> 会跨源（字幕轨跨源必须 CORS）。
        '/web': {
          target: env.VITE_WEB_TARGET || 'http://localhost',
          changeOrigin: true
        }
      }
    }
  }
})