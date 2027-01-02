# QTools 前台用户站（QTools-C）

> 「青兔工具箱」的用户访问站点：纯前端本地运算工具 + 站级账号，一个 Vite 工程打成一个 `dist/`。
> **媒体站（视频 / 图片 / 相册 / 人物 / 审核）不在本仓**，已迁到独立仓库 QMedia（Go + Vue，默认端口 `8094`）。
> **每日大赛网页（`/mrds`）已拆到独立仓库 QTools-Mrds-Client（`web/`）**，本仓只保留旧链接 `/tool/mrds*` 的整页重定向。

## 简介

QTools-C 是 QTools 项目里**面向普通用户**的前端站点，与若依管理后台（QTools-M）完全分离，由 nginx 直接托管构建产物（`tools/nginx` 的 `location /` root 指向本仓 `dist/`）。站点由两块组成：

1. **本地工具（Vue 页面）**——JSON 格式化、文本字数统计、随机密码生成、时间戳转换、Base64/URL 编解码、正则测试、Cron 解析、抖音去水印。**计算全在浏览器内完成，输入内容不上传服务器**：工具页向后端只发一次「某工具被访问过」的计数上报（仅工具 id，不含任何输入）。
2. **站级账号（Vue 页面）**——注册（开放注册）、登录、个人中心 `/me`。账号体系与若依后台**完全隔离**：独立 JWT（不同密钥 / issuer）、独立接口前缀 `/api/app/**`、独立 token 存储键 `app.token`。

其他特性：明暗主题跟随系统 `prefers-color-scheme` 并记住选择；全站中文；手机 / 平板 / 桌面多档响应式；全站唯一外壳 `layouts/AppShell.vue`（左侧可折叠导航 + 内容区）。

## 相关仓库

| 仓库 | 地址 | 说明 |
| --- | --- | --- |
| 后端 QTools | https://github.com/haha0614/QTools | Spring Boot 3.5.x + 若依 3.9.x，默认端口 `8080`：工具列表/埋点、每日大赛聚合、`/api/app/**` 站级账号、`/api/media/**` 媒体接口 |
| 前台用户站 QTools-C | https://github.com/haha0614/QTools-C | **本项目**：Vue 3 + Vite，80 端口的工具箱站点 |
| 每日大赛 QTools-Mrds-Client | https://github.com/haha0614/QTools-Mrds-Client | 每日大赛独立仓库：`web/` 网页前端 + Electron 桌面端 + Android WebView 壳 |
| 媒体站 QMedia | —— | Go 媒体服务（`qmedia.exe`，默认 `8094`）+ 自己的 Vue 前端（`web/dist` 内嵌进二进制），视频 / 图片 / 相册 / 人物 / 审核 / 设置全在这里 |
| 管理后台 QTools-M | https://github.com/haha0614/QTools-M | 若依 Vue3 前端，`/admin-ui/` 提供系统管理/监控等后台功能 |

## 功能与路由一览

### Vue 路由（`src/router/index.js`，全部懒加载，AppShell 的子路由）

| 路径 | 组件 | 标题（`meta.title`） | 说明 |
| --- | --- | --- | --- |
| `/` | `views/Home.vue` | `APP_INFO.name` | 首页：拉 `GET /api/toolInfo/list` 渲染卡片（分类 chips + 搜索 + 离线/在线分区）；「媒体站 →」按钮整页跳到 `http://<host>:8094/` |
| `/tools` | `views/ToolsPage.vue` | 全部工具 | 独立的全部工具页：筛选 / 分类 / 排序 / 搜索 |
| `/tool/json` | `views/tool/JsonFormat.vue` | JSON 格式化 | 格式化（2 空格）/ 压缩 / 校验 / 清空 / 复制；错误行内提示 |
| `/tool/text-count` | `views/tool/TextCount.vue` | 文本字数统计 | 字符 / 汉字 / 单词 / 行数；一键去空格换行 |
| `/tool/pwd-gen` | `views/tool/PwdGen.vue` | 随机密码生成 | 长度 4~64，四类字符开关，`crypto.getRandomValues` + 拒绝采样 |
| `/tool/timestamp` | `views/tool/TimestampTool.vue` | 时间戳转换 | Unix 时间戳与日期互转、时区偏移 |
| `/tool/codec` | `views/tool/CodecTool.vue` | Base64 / URL 编解码 | 文本与文件互转、HTML 实体 |
| `/tool/regex` | `views/tool/RegexTool.vue` | 正则测试 | 实时匹配高亮、捕获组、替换预览 |
| `/tool/cron` | `views/tool/CronTool.vue` | Cron 解析 | 5 字段 cron 推演下一次执行时间 |
| `/tool/watermark` | `views/tool/WatermarkTool.vue` | 抖音去水印 | 粘贴分享链接取无水印直链（后端请求） |
| `/tool/mrds` | —— | 每日大赛 | 旧入口：整页重定向到 `/mrds`（页面已拆到 QTools-Mrds-Client） |
| `/tool/mrds/post/:id` | —— | 条目详情 | 旧深链：整页重定向到 `/mrds/post/:id` |
| `/me` | `views/AccountPage.vue` | 个人中心 | 昵称/@用户名、角色 chip、注册与最近登录、退出登录 |
| `/login` | `views/auth/Login.vue` | 登录 | 用户名 + 密码；`?redirect=` 回跳；401/429 行内文案 |
| `/register` | `views/auth/Register.vue` | 注册 | 开放注册，注册后等站长审核 |
| `/account` | —— | —— | 重定向到 `/me`（旧书签不失效） |
| 其它任何路径 | —— | —— | 兜底 `{ path: '/:pathMatch(.*)*', redirect: '/' }` |

守卫与标题：`router.beforeEach` 在「有 token 且未恢复过」时静默调一次 `fetchMe()`；`router.afterEach` 用 `meta.title` 设置标题，缺省回退 `APP_INFO.name`；`scrollBehavior` 切路由回顶（`restore=1` 与 `window.__mrdsNoScroll` 例外）。

> **媒体站已不在本站**：`/media`、`/media/*`、`/v2`、`/v2/*`、`/v2/admin/*` 全部由兜底路由送回首页（2026-12-09 起）。后端 `tool_info` 里仍可能下发 `/media` 入口，`Home.vue` 与 `ToolsPage.vue` 都用 `isMediaRoute` 正则把它从列表里滤掉，避免卡片点进来又跳回首页。

### 静态页（`public/`，构建时原样进 `dist/`）

| 路径 | 说明 |
| --- | --- |
| `public/curation/` | 「隐秘在场」独立片单页（`index.html` / `candidates.html` / `edit.css` / `edit.js` / `full.html` / `themes.json` 等），由 `doc/curation/render.mjs` 生成，独立于 SPA；访客页不加载编辑资源，编辑需访问 `?edit=1` |
| `public/favicon.svg`、`public/apple-touch-icon.png` | 站点图标 |
| `public/ds-check.html` | 设计系统自检页 |

`public/media/` 的 10 个手写媒体站文件已于 2026-12-09 删除，构建后 `dist/` 只剩 `assets/` 与 `curation/`。

`public/curation/index.html` 与 `candidates.html` 由 `node QTools-C/doc/curation/render.mjs` 从 `doc/curation/data*.json` 生成，改完需同步到 `dist/curation/`。访客界面默认无编辑按钮/地址输入框，主题跟随每日大赛明暗令牌（浏览器跟随系统 + 手动三态记忆，Android 壳由原生主题推送驱动）；编辑模式在 URL 追加 `?edit=1` 后动态挂载 `edit.css` / `edit.js` 并注入「改 / 移出」按钮。`full.html` 仍由 `build-index.mjs` 生成并直接引用 `edit.css`。站内片单/候选页的「返回每日大赛」在从 `/mrds` 同窗口进入（有上一页历史）时优先 `history.back()` 复用原列表页，直接打开或新标签仍按 `/mrds` 链接跳转。

## 技术栈

| 依赖 | `package.json` 声明 | 用途 |
| --- | --- | --- |
| Vue | `^3.4.0` | 视图框架，全部 `<script setup>` |
| Vue Router | `^4.3.0` | 懒加载路由 + `scrollBehavior` |
| Vite | `^5.4.0` | 开发服务器与构建 |
| Element Plus | `^2.7.0` | UI 组件库（`main.js` 全量注册） |
| @element-plus/icons-vue | `^2.3.1` | 图标，`main.js` 全量注册 |
| axios | `^1.7.0` | HTTP（工具/埋点走 `utils/request.js`，账号走 `api/appAuth.js` 自带实例） |
| sass | `^1.77.0` | 样式预处理（`scss.api = 'modern'`） |

> **未安装** pinia / vuex —— 登录态与主题都用模块级 `reactive` 单例。播放器用 `hls.js`（`src/vendor/hls.min.js`，非 npm 依赖）。

## 目录结构

```
QTools-C/
├── index.html                     # HTML 入口（lang=zh-CN；静态 <title> 仅首屏兜底）
├── package.json                   # 依赖与脚本 dev / build / preview
├── vite.config.js                 # @ 别名、5173 端口、/api 代理、sass modern、构建期规避项
├── .env.development               # VITE_API_BASE_URL=/api、VITE_PROXY_TARGET=http://localhost:8080
├── public/                        # 原样复制进 dist/（curation 策展台、favicon、ds-check）
├── README.md
└── src/
    ├── main.js                    # Element Plus + 图标全量注册、样式、initTheme()、document.title
    ├── App.vue                    # 根组件（<router-view />）
    ├── api/
    │   ├── appAuth.js             # 站级账号接口（自建 axios 实例，/app/auth/**）
    │   └── tool.js                # getToolList / addToolVisit / reportToolVisit
    ├── components/
    │   ├── AppShell 相关：AuthLoginDialog / AuthLoginForm / AuthRegisterForm / BackendBanner / BackendOfflinePage / BrandMark / ToolCard
    │   └── player/                # 账号/公共组件复用的播放器（Player.vue、plugins/*、sources/hls.js、usePlayerCore.js）
    ├── composables/               # useAppAuth / useAuthDialog / useBackendHealth / useTheme
    ├── layouts/
    │   ├── AppShell.vue           # 全站唯一外壳：左侧导航 + 内容区 + 账号区
    │   └── ToolLayout.vue         # 工具页统一骨架
    ├── router/index.js
    ├── styles/                    # index.scss（reset、.qt-container）、variables.scss（--qt-* 主题变量）
    ├── utils/                     # request / constants / navActive / serviceCatalog / backendStatus / webOwner / webUserItem / brandMark / scrollLock
    └── views/
        ├── Home.vue  ToolsPage.vue  AccountPage.vue
        ├── auth/                  # Login.vue  Register.vue  auth-card.scss
        └── tool/                  # JsonFormat / TextCount / PwdGen / TimestampTool / CodecTool / RegexTool / CronTool / WatermarkTool
```

## 快速开始

**前置条件**：Node.js 18+。后端可选——不启动也能用全部本地工具页，只影响首页卡片数据、埋点、每日大赛与账号。

```bash
npm install       # 安装依赖
npm run dev       # 开发服务器 http://localhost:5173
npm run build     # 生产构建，产物在 dist/
npm run preview   # 本地预览构建产物（Vite 默认 4173）
```

**如何逐页验证**

1. `http://localhost:5173/` —— 工具卡片；后端未启动时显示「工具加载失败」并回退内置兜底卡片。
2. `/tools` —— 全部工具页，分类 / 排序 / 搜索可用。
3. 任一 `/tool/*` —— 直接访问都能打开（纯前端路由）。
4. `/login`、`/register` —— 表单可渲染、可做前端校验；提交需要后端 `/api/app/auth/**`。
5. `/me` —— 未登录显示「未登录 / 普通用户 / 退出登录」态。
6. `/media`、`/v2/videos`、`/v2/admin/roots` —— 应全部重定向回 `/`（媒体站已迁 8094）。
7. 媒体站本身：`http://<host>:8094/`（QMedia）。

**生产构建与部署**

- 本仓产物 `dist/` 由 nginx（`E:/111/project/QTools/tools/nginx`）的 `location /` 直接托管；SPA 用 `createWebHistory()`，托管侧需把未命中的前端路由回退到 `index.html`。改 `dist/` 不需要 reload nginx（`index.html` 为 no-cache）。
- 媒体站是**另一个仓**（QMedia）：`web/dist` 由 `scripts/sync-web.mjs` 内嵌进 `qmedia.exe`，跑在 8094；**不要**再把 QMedia 的 dist 覆盖到本仓 `dist/`（2026-12-08 干过一次，80 端口直接变成媒体站首页，见 HANDOFF §37.97）。

## 登录态与接口约定

### 登录态：`src/composables/useAppAuth.js`（模块级 reactive 单例）

```js
const { state, doLogin, doRegister, fetchMe, doLogout, clearAuth } = useAppAuth()
// state = { token, user, loading, restored }
```

- `state.token` 唯一真源是 `localStorage['app.token']`，`state.user` 缓存于 `localStorage['app.user']`。
- `fetchMe()`：刷新后静默恢复登录态（不抛异常、不弹提示）；401 触发 `clearAuth()`，其它错误保留 token 以便重试。
- `doLogin` / `doRegister`：`state.loading` 用于按钮防重复提交。
- `doLogout()`：先调后端撤销会话，失败也只 `console.warn` 然后清本地。
- 401 由 api 层通过 `setUnauthorizedHandler(clearAuth)` 广播到单例（用钩子避免循环依赖）。
- 路由守卫：`beforeEach` 中只在「有 token 且 `state.restored` 为 false」时 `await fetchMe()`，即每次页面加载最多校验一次。
- 2026-12-09 起不再有「媒体编辑策略」联动：`reloadEditPolicy()` 与 `/media/edit-policy` 请求已随媒体站代码一起删除。

### 两套接口风格并存

| 用途 | axios 实例 | 前缀 | 成功形态 | 失败形态 |
| --- | --- | --- | --- | --- |
| 工具列表、访问埋点、每日大赛 | `src/utils/request.js`（超时 10s） | `baseURL = VITE_API_BASE_URL \|\| '/api'` | 若依 `AjaxResult`：`{ code, msg, data }`，`code === 200` 由拦截器解包为 `data` | `code !== 200` 视为业务失败；非静默请求弹 `msg`，静默只 reject |
| 站级账号 | `src/api/appAuth.js` 自建实例（超时 15s） | `/api/app/auth/**`：`register` / `login` / `logout` / `me` | 后端直接返回业务对象（`{ token, expiresIn, user }`） | 4xx/5xx + `{ error }`，拦截器抛带 `status` 的 Error；401 广播清登录态 |

**后端不可用时的表现**（设计行为，不是 bug）：

- 首页 / 全部工具：提示「工具加载失败」并回退内置兜底卡片，页面始终可用。
- 本地工具页：完全不受影响；埋点 `reportToolVisit` 全程 `silent`，失败只留一条 `console.warn`。
- 每日大赛：列表与详情显示加载失败提示，不阻塞其它页面。
- 个人中心：有 token 但 `/me` 失败时显示加载失败，不清 token；401 才清并跳 `/login`。

## 构建注意事项

`vite.config.js` 有四处必须保留的配置，改之前先读这一节：

1. **构建期关闭 esbuild 与压缩（`command === 'build'` 时 `esbuild: false` + `build.minify: false`）**
   Windows + Node 24 下 esbuild 0.21 清理临时目录会报 `EPERM: Access is denied`，导致 `vite build` 在 rendering chunks 之后失败、`dist/` 无产物。**代价：产物未压缩**（主 JS chunk 约 2.8 MB，Element Plus 全量）。传输体积交给服务端 gzip（后端 `server.compression`；nginx 托管则开 `gzip`）。`dev` 不受影响。
2. **`server.watch.ignored`（`**/.*.tmpdir/**`、`**/*.tmp`、`**/node_modules/**`、`**/dist/**`）**
   否则 Windows 上临时目录会让 dev server 因 `EBUSY` 直接退出。
3. **`/api` 代理到 `VITE_PROXY_TARGET`（默认 `http://localhost:8080`）且不做 rewrite**
   接口本身带 `/api` 前缀。`css.preprocessorOptions.scss.api = 'modern'` 用于消除 Dart Sass 的 legacy API 告警。
4. **`index.html` 用 `<link rel="icon" href="data:,">`**
   避免 `/favicon.ico` 404（真实图标见 `public/favicon.svg`）。

## 自定义站点信息

站点名、副标题与版权只有一个来源：`src/utils/constants.js` 的 `APP_INFO`（`name` / `slogan` / `copyright`）。页头 Logo、页脚、关于本站弹窗、标签页标题都从它取值；`APP_INTRO` 也已用它拼好。

- `index.html` 的静态 `<title>` 只是首屏兜底，启动后被 `APP_INFO.name` 覆盖。
- 品牌色改 `src/styles/variables.scss` 的 `--qt-*` 全局变量，组件内一律 `var(--qt-*)`。
- 媒体站的外观与文案在 QMedia 仓，不在本仓。

## 常见问题

- **点工具卡片回到首页？** 后端 `tool_info` 里可能还有 `/media`、`/v2/*` 这类已迁走的路由。`Home.vue` / `ToolsPage.vue` 的 `isMediaRoute` 会滤掉它们；新增媒体类入口时保持同样口径，或直接把卡片指到 `http://<host>:8094/`。
- **`/media` 或 `/v2/...` 打开是首页？** 正常：媒体站已迁到 8094，兜底路由把旧地址送回首页。
- **`npm run dev` 报 `EBUSY`？** 见「构建注意事项」第 2 条；仍复现就把项目移出同步盘目录。
- **`vite build` 在 rendering chunks 之后报 `EPERM`？** 见第 1 条，别把 `esbuild: false` / `minify: false` 删掉。
- **构建产物偏大？** `build.minify: false` + Element Plus 全量引入。可做：按需引入组件与图标、路由级已天然分块。
- **`npm install` 打印依赖安装脚本未执行的 warning？** npm 11+ 默认不跑 install-scripts，退出码 0，不影响开发与构建。
- **5173 被占用？** 没有 `strictPort`，Vite 自动换下一个可用端口。

## 许可与致谢

- **许可**：MIT，见根目录 `LICENSE`（Copyright © 2026 haha0614）。
- **致谢**：[Vue](https://github.com/vuejs/core)、[Vite](https://github.com/vitejs/vite)、[Element Plus](https://github.com/element-plus/element-plus)、[hls.js](https://github.com/video-dev/hls.js) 与 [若依 RuoYi](https://github.com/yangzongzhuan/RuoYi-Vue)。
