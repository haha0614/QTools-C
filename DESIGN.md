# QTools 前端设计规范（v2 · 2026-12-29）

> 适用范围：用户站 `QTools-C`（Vue 3 + Element Plus）。管理后台 `QTools-M`（若依）暂不纳入。
> 本文是改版预览 `doc/design-preview/home-redesign.html` 与 `doc/design-preview/mrds-redesign.html` 的设计依据。**2026-12-29 已把 v2 第一轮并入现网 `QTools-C`**：令牌（`src/styles/variables.scss`）、真 SemiBold 补丁（`public/misans-semibold-600.css` + `index.html`）、侧栏（`src/layouts/AppShell.vue`）、首页（`src/views/Home.vue`）、Element Plus 主色/语义色/圆角映射；每日大赛页面本身未改版（只修日历选中色 `MrdsCalendar.vue`），其改版仍是预览。接入清单与遗留见 §11「现网接入」。
> 参考来源：VoltAgent/awesome-design-md（Loom 主基调 / Pinterest 版式 / Linear 暗色表面）+ Ant Design 的 Token 分层与主题算法方法论。只借方法与数值思路，不复制任何品牌资产、字体或规范原文。
> v2 变更：配色由钴蓝改为 **C 纯中性 × 黑白强调**（2026-12-29 选定）；状态样式改中性层级；新增「每日大赛」页面规范。

## 1. 设计原则

1. **产品优先**：第一屏先给能用的东西（搜索、工具入口），不做营销长页（Loom 的 product-first）。
2. **本地优先**：离线能力是卖点，「数据不上传」用 success 状态点表达。
3. **一套令牌**：颜色、圆角、间距、阴影全部走 `--qt-*`；亮/暗成对定义，由 `html.dark` 切换（沿用现网机制）。
4. **近乎单色**：界面只用中性灰阶；强调靠明度反差（黑/白），主色即前景色。彩色只留给语义状态（成功/警告/错误/收藏）和内容本身（封面）。
5. **内容优先的卡片**：图标贴片 + 标题 + 两行描述 + 状态行的结构，16px 圆角卡片（Pinterest + Loom）；列表页封面是第一主角，控件退到发丝线级别。

## 2. Token 分层（Ant Design 方法：Seed → Map → Alias）

页面只允许使用 **Alias** 层；改主题只改 Seed / 算法，不逐页改值。

### 2.1 Seed Tokens（种子）

| Seed | 值 | 说明 |
| :--- | :--- | :--- |
| `colorBrand` | 亮 `#111111` / 暗 `#f5f5f5` | 单色强调：主按钮、选中反色、焦点环（纯中性，无彩色品牌色） |
| `colorSuccess` | `#1a7a55` | 离线/成功 |
| `colorWarning` | `#9a5b13` | 提醒 |
| `colorDanger` | `#c53d38` | 错误 |
| `colorStar` | 亮 `#96651a` / 暗 `#f0b45e` | 收藏星标（唯一允许的暖色点缀） |
| `radiusBase` | `12px` | 控件/图标贴片；卡片用 `lg = 16px` |
| `spaceUnit` | `4px` | 间距基数，8px 为主节奏 |

**派生算法（等价于 Ant Design 的 default / dark 算法）：**

- 主色 hover：亮色向黑到 `#000000`；暗色向白到 `#ffffff`。
- 主色浅底 `--qt-primary-soft`：亮色 `#ededed`；暗色 `rgba(255,255,255,0.10)`（叠加在卡片上）。
- 暗色主题：主色提亮为 `#f5f5f5`，`--qt-on-primary` 由白翻转为深墨 `#0a0a0a`（主色上的文字色随算法翻转）。
- 中性表面：暗色 5 级阶梯（画布 `#090909` → 卡片 `#111111` → 内嵌 `#191919` → 浮层 `#222222`），靠 1px hairline 分隔，不堆重阴影。

### 2.2 Alias Tokens（亮 / 暗成对）

| Token | 亮色 | 暗色 | 用途 |
| :--- | :--- | :--- | :--- |
| `--qt-bg-page` | `#f6f6f6` | `#090909` | 画布 / 侧栏 |
| `--qt-bg-card` | `#ffffff` | `#111111` | 卡片 surface-1 |
| `--qt-bg-subtle` | `#efefef` | `#191919` | 内嵌块 / 搜索外壳 surface-2 |
| `--qt-bg-elevated` | `#ffffff` | `#222222` | 浮层 / toast / 侧栏选中 surface-3 |
| `--qt-bg-hover` | `#f2f2f2` | `#1e1e1e` | 悬停 |
| `--qt-bg-card-hover` | `#ffffff` | `#161616` | 卡片悬停 |
| `--qt-border` | `#e4e4e4` | `#242424` | hairline 描边 |
| `--qt-border-strong` | `#cccccc` | `#3a3a3a` | 输入框 / 卡片 hover 边 |
| `--qt-text-primary` | `#111111` | `#f5f5f5` | 标题 / 正文 |
| `--qt-text-secondary` | `#555555` | `#a0a0a0` | 说明文字 |
| `--qt-text-tertiary` | `#6e6e6e` | `#828282` | 弱提示 / 占位符 |
| `--qt-primary` | `#111111` | `#f5f5f5` | 强调：主按钮底 / 链接 / 图标 / 焦点 |
| `--qt-primary-hover` | `#000000` | `#ffffff` | 主色悬停 |
| `--qt-primary-soft` | `#ededed` | `rgba(255,255,255,0.10)` | 图标贴片 / 序号块 |
| `--qt-on-primary` | `#ffffff` | `#0a0a0a` | 主色底上的文字 |
| `--qt-success` | `#1a7a55` | `#4cc38a` | 离线可用状态 |
| `--qt-success-soft` | `#e6f3ec` | `rgba(76,195,138,0.14)` | 状态点光晕 |
| `--qt-warning` | `#9a5b13` | `#e6a23c` | 提醒 |
| `--qt-danger` | `#c53d38` | `#f77f79` | 错误 |
| `--qt-star` | `#96651a` | `#f0b45e` | 收藏星标 |
| `--qt-focus` | `rgba(17,17,17,0.25)` | `rgba(255,255,255,0.28)` | 3px 焦点环 |
| `--qt-shadow-card` | `0 1px 2px rgba(0,0,0,.05)` | `0 1px 2px rgba(0,0,0,.4)` | 卡片静息 |
| `--qt-shadow-card-hover` | `0 10px 28px rgba(0,0,0,.09)` | `0 12px 30px rgba(0,0,0,.5)` | 卡片悬停 |
| `--qt-shadow-pop` | `0 12px 32px rgba(0,0,0,.14)` | `0 16px 40px rgba(0,0,0,.6)` | 浮层 / toast |

**对比度实测（WCAG 2.2，正文阈值 4.5:1）：**

- 亮色：正文/卡片 `18.88`、正文/画布 `17.47`、次要/卡片 `7.46`、三级/卡片 `5.10`、主色/卡片 `18.88`、白字/主色 `18.88`、主色/浅底 `16.13`、成功/画布 `4.91`、警告/画布 `5.01`、错误/卡片 `5.12`、星标/卡片 `5.03`。
- 暗色：正文/卡片 `17.32`、次要/卡片 `7.22`、三级/卡片 `4.91`、主色/卡片 `17.32`、深字/主色 `18.16`、主色/浅底 `13.34`、成功/卡片 `8.52`、警告/卡片 `8.63`、错误/卡片 `7.43`、星标/卡片 `10.25`。
- 反色胶囊（选中 chip）：亮色 `#111` 底 + `#f6f6f6` 字 `17.47`；暗色 `#f5f5f5` 底 + `#090909` 字 `18.26`。全部达标。
- 三级色仅用于 12px 级别非关键提示；在 v2 中亮暗均 ≥4.5，但仍不用于正文。

## 3. 字体与字号（中文化，不对齐英文营销字号）

- 正文/界面：**MiSans** 400 + 真 600（沿用现网 CDN 分包加载）+ 系统字体回落。
- 品牌展示：**得意黑 SmileySans 子集**（仅「青兔工具箱」5 字），只用于侧栏 wordmark 与首页标题。
- 不引入 Charlie / Linear Display / Mona Sans 等专有英文字体。

### 3.1 600 字重必须加载真 SemiBold（2026-12-29 查出，预览与现网均已修）

- **症状**：标题、卡片名、强调文字发糊、笔画蹿粗、占宽偏大——不是配色的问题，是浏览器把 MiSans Regular 做了**合成假粗（faux bold）**。
- **根因**：bootcdn `misans-webfont/4.3.1` 的 `misans-semibold/result.css` 把 188 条 @font-face 的 `font-family` 写成 `"MiSans Semibold"`（`font-weight:400`），而全站 CSS 只引用字族 `"MiSans"`（来自 regular/result.css，只有 400）。浏览器找不到 `MiSans` 的 600 文件，于是拿 400 合成粗体。网络面板可证：修复前 semibold 的 woff2 请求数为 0。
- **修法**：把 semibold CSS 的 188 条改写为 `font-family:"MiSans"` + `font-weight:600` + 绝对 woff2 URL，作为本地补丁样式在 regular 之后加载。预览里的落地文件是 `QTools-C/doc/design-preview/misans-semibold-600.css`（157 KB，含来源注释）；验证：加载后 `misans-semibold/*.woff2` 网络请求 34 个（每日大赛预览）/ 15 个（首页预览），画面对比见 `font-before-*.png` / `font-after-*.png`。
- **现网已修（2026-12-29）**：`QTools-C/index.html` 的 semibold CDN `<link>` 已换成 `/misans-semibold-600.css`，文件在 `QTools-C/public/misans-semibold-600.css`（由预览文件复制，157 KB，188 条 @font-face 均改写为 `font-family:"MiSans"` + `font-weight:600` + 绝对 woff2 URL）；`src/styles/variables.scss` 的 `--qt-font-sans` 保持 `"MiSans"` 不动，`src/` 里 44 处 `font-weight:600` 因此全部拿到真 SemiBold。验证：dev 首页/每日大赛网络面板出现 `misans-semibold/*.woff2` 200 请求，画面对比见 `font-before-*.png` / `font-after-*.png`。regular 与 woff2 分包仍走 bootcdn，完全本地自托管是后续可选项（顺带去掉运行时 CDN 依赖）。
- **不要做**：用 `font-synthesis: none` 一禁了之（会把 600 降级成 400，层级全塌）；借 `-webkit-text-stroke` 或 `text-shadow` 描粗（仍是假粗，且发糊）。

| 角色 | 字号 / 行高 | 字重 | 字体 |
| :--- | :--- | :--- | :--- |
| Hero 标题 | 46 / 1.1 | 400 | SmileySans |
| 页面标题 H1 | 28 / 1.25 | 600 | MiSans |
| 区块标题 H2 | 20 / 1.35 | 600 | MiSans |
| 卡片标题 | 15.5 / 1.4 | 600 | MiSans |
| 正文 | 14 / 1.6 | 400 | MiSans |
| 辅助说明 | 12.5 / 1.6 | 400 | MiSans |
| 标签 / 计数 | 12 / 1.4 | 500–600 | MiSans（500 无独立字重，按 400 渲染；强调用 600） |

规则：标题不加字距（Hero 展示可加 1px）；正文不加 letter-spacing；计数与序号用 `font-variant-numeric: tabular-nums`。

## 4. 间距 · 圆角 · 阴影 · 动效

- **间距**：4 / 8 / 12 / 16 / 24 / 32 / 40 / 48。卡片内边距 18–20，区块间距 24–28，页面左右 32（移动端 16）。
- **圆角**：`xs 4 · sm 8 · md 12 · lg 16 · xl 20 · pill 999`。卡片 16，图标贴片 12，按钮/输入框/搜索框 12，hero 20。
- **描边**：默认 1px `--qt-border`；hover 与输入框用 `--qt-border-strong`；不用粗边框做强调。选中态用 `inset 0 0 0 1px` 细环或反色块，不用彩色描边。
- **阴影**：见 Alias 表；暗色主要靠表面阶梯 + hairline，不堆重阴影。
- **动效**：`160ms cubic-bezier(.2,.8,.2,1)`；卡片 hover 上移 2px；焦点环 `box-shadow: 0 0 0 3px var(--qt-focus)`。

## 5. 布局

- **外壳**：左侧栏 208px（折叠 64px），右缘 1px hairline；内容区 `.shell` padding `24px clamp(20px, 2.2vw, 40px) 52px`，最大宽度 **1480px**（2026-12-29 第二轮布局优化，由 1232 加宽；1920 视口下可用内容宽 1400px）。滚动条占位保持 `stable`。
- **断点**：≥1024 侧栏常驻；<1024 侧栏收为 64px 图标栏；<720 隐藏侧栏改为顶部栏，hero/卡片单列。
- **首页结构**：Hero（标题 + 右搜索）→ 工具索引（标题 + 计数、分类 chips、单一工具网格，在线工具排前）→ 页脚预览说明。
- **首页 2026-12-29 精简（两轮按用户批注，预览已生效）**：
  - 第一轮：侧栏「工具」小标、Hero eyebrow 胶囊「本地优先 · 免注册即用」、Hero 导语、整条三步步骤带、搜索面板「试试」标签、分组右侧说明（「纯浏览器运算…」/「需要后端支持…」）、工具卡状态徽标（离线 · 数据不上传 / 在线服务）。
  - 第二轮：Hero 三枚特性胶囊（纯本地运算 / 免注册即用 / 数据不上传）、离线/在线分组标题与分组本身、工具卡右下角分类名、搜索面板「7 个离线可用」与页脚「所有工具都在浏览器本地运行」声明。
  - 原则：首屏只留「标题 + 搜索 + 工具卡」。**界面不再区分离线/在线**，也不展示分类名；离线归属只保留在数据层（`offline` 字段，供后台统计与以后恢复分组），单一网格排序 = 在线工具在前（抖音去水印、每日大赛），离线工具随后，组内保持原顺序。
- **每日大赛（内容列表页）**：页头（标题 + 统计 + 搜索 + 隐秘在场）→ 吸顶控制台（分类轨单行横滚 + 类型/方向/时间一行 + 「更多筛选」可折叠面板 + 已选条件行）→ 编辑精选横滚带（可收起，筛选时隐藏）→ 最新内容（列表头含视图切换：大卡/网格/海报/列表/紧凑）→ 加载更多。

## 6. 组件规范

- **按钮**：高 36（sm 32 / lg 44），圆角 12；主按钮 `--qt-primary` 底 + `--qt-on-primary` 字，无渐变、无阴影；次按钮透明底 + hairline；强调按钮（如「隐秘在场」）用实心主色，同屏只出现一个。
- **搜索框**：高 46，圆角 12，卡片底 + `--qt-border-strong` 边；focus 主色边 + 3px 焦点环；左 18px 放大镜；右侧 `kbd /` 快捷键提示。Hero 内搜索面板宽 300–440（`minmax(300px, 440px)`），宽屏不随 Hero 拉伸。
- **胶囊 chip / pill**：高 30–32，圆角 999；默认卡片底 + hairline；选中 = 反色（`--qt-text-primary` 底 + `--qt-bg-page` 字，计数降到 0.62 不透明度）。→ 不再使用彩色软底 + 彩色字。
- **分段控件（seg / 视图切换）**：外壳 `--qt-bg-subtle` + hairline，圆角 10–12；选中项 = `--qt-bg-subtle` 或 `--qt-bg-elevated` 底 + 1px 内环 `--qt-border-strong` + 主文字 600 字重（中性）。
- **侧栏导航**：选中项 = `--qt-bg-elevated` 底 + 1px 内环 `--qt-border` + 主文字 600；图标用 `--qt-primary`（黑白）；不再用彩色软底整行。
- **工具卡（v3 紧凑两行，首页与 /tools 的 ToolCard 同一套）**：`--qt-bg-card` 底，1px hairline，圆角 16，内边距 14 16，不设最小高度，内容垂直居中（`justify-content:center`，同行被拉高时上下均分余量）。第一行 `.card-head`（flex，gap 10，垂直居中）：36px 图标贴片（10 圆角、`--qt-primary-soft` 底、20px 主色线性图标）→ 标题 15/600（允许换行，`text-wrap: balance` 均衡各行）→ 28px 星标按钮（贴右，`margin-right:-4px`）；第二行描述 12.5/1.55 `margin-top:8`，占整卡宽度，**强制单行**（`white-space:nowrap` + 省略号兜底），工具描述文案控制在 ≤ 16 个全角字符以内（约 200px，245px 卡片描述区 213px）。卡片高 93px（单行标题）/ 98px（标题两行，Base64 卡）。**无底行**（不显示状态徽标与分类名）。hover 上移 2px + 边框变强 + 阴影。网格 `auto-fill minmax(240px, 1fr)`，gap 12，距索引头 16（1280 视口 4 列 × 245、1920 视口 5 列 × 270）。 描述**不要用 `text-wrap: balance`**——它会把第一行截短去凑均衡，肉眼像『没到边就换行』。
- **内容卡（每日大赛）**：封面 16:10（海报 2:3、大卡 16:9），圆角 16，1px hairline；右上玻璃圆形收藏钮（始终可见，已收藏填 `--qt-star`）；左上「看过」玻璃胶囊；右下 ▶ 玻璃圆点；标题 13.5/600 两行截断；标签 3 个单行；底行左 = 日期，右 = 分类名。卡片 hover 上移 2px + 阴影。
- **图标**：统一线性 SVG，24 网格，stroke 1.8，`currentColor`。

## 7. 改版对照（Before → After）

| 位置 | 改版前 | 改版后（依据） |
| :--- | :--- | :--- |
| 首页 Hero | 居中营销大卡（高 233px），主按钮滚到索引 | 左标题（得意黑）+ 右搜索的两栏圆角卡；2026-12-29 依次去掉 eyebrow 胶囊、导语、三枚特性胶囊 |
| 首页三步说明 | 三张独立描边卡 | v2 初稿改为一条三列步骤带；**2026-12-29 按批注整条移除**，不做步骤说明 |
| 首页搜索与筛选 | 全宽搜索 + 第二行 chips + 分组标题 | 搜索进 Hero 右侧（去掉「试试」与「7 个离线可用」）；工具区顶部「标题 + 数量」与 chips 同行；分组取消，单一网格，在线工具排前 |
| 首页工具卡 | 横线分割、图标小、信息密度低 | 图标贴片 + 标题 + 两行描述；hover 上移（Pinterest 内容优先 + Loom 圆角）；状态徽标与分类名均已移除 |
| 首页工具卡布局（v3） | v2 竖排卡：最小高 150、内边距 18，图标与星标占一整行，描述下方约 29px 空白，宽屏右侧空白更大；1920 视口 4 列 × 338 留 1 个空位 | 紧凑两行卡：高 150→93（描述 1 行）/111（2 行），图标 44→36，描述移到第二行占整卡宽（213px@1280 四列），标题可换行不截断；列宽下限 276→240、gap 16→12、网格上距 20→16；1280 视口 4 列 × 245、1920 视口 5 列 × 270（卡片更窄、列数更多） |
| 首页工具卡描述换行修复（v3.1） | 窄卡（245/270px）下 22 字描述需 275px 放不下：每日大赛 / 时间戳转换 / Base64 / Cron 折成两行且断词（「互 / 转」），同行单行卡片被拉高后上下空出 19px | 描述改为强制单行 + 省略号兜底；6 条超长描述的预览文案缩短（抖音去水印→「粘贴抖音链接，取回无水印原片」、每日大赛→「去广告，按分类与标签浏览内容」、随机密码生成→「自定义长度，支持大小写数字符号」、时间戳转换→「Unix 时间戳与日期双向转换」、Base64→「Base64、URL、HTML 实体互转」、Cron→「看懂 5 字段 cron 与执行时间」）；规范：工具描述 ≤16 全角字符。实测 1280：4 列 × 245，卡高 93（第二行 Base64 标题两行 98），9 条描述全部单行 19px 高；1920：5 列 × 274，全部 94 高、标题全部单行 |
| 换行位置偏早的根因（补充，同日实测） | 用户 1920 截图质疑「明显没到边就换行」 | 真因是 `text-wrap: balance`：为均衡两行主动把第一行截短（每日大赛首行只用了约 137px 就断）。实测原文案宽度（12.5px MiSans regular）：每日大赛 275.0、Base64 279.9、Cron 244.1、时间戳 241.4、抖音 225.0、随机密码 212.5、文本字数 200.0、正则 187.5、JSON 170.1；1920 五列卡描述区 242px、1280 四列 213px。前两条超 33–38px 必折，Cron/时间戳只超 0.6–2px 为临界；其余也确实都更长 | 规范补充：描述不再用 `text-wrap: balance`（只在允许两行时用）；要么保持单行 + 文案 ≤16 全角字（现值），要么卡片加到 ≥312px（1280 三列 / 1920 四列）才放得下 280px 的原文案 |
| 首页内容宽度与布局 | 内容区最大 1232px（1920 视口下内容 1168px、卡片 4 列各 281px） | 最大 1480px（1920 视口下内容 1400px、卡片 4 列各 338px，宽约 +20%）；shell 水平 padding 20–40px 自适应；Hero 内边距 34/36→26/30、搜索面板封顶 440px（1920 下不再被拉宽）；工具区上边距 28→24、网格 gap 14→16、列宽下限 260→276、卡片最小高 156→150 |
| 暗色表面 | 画布 `#141414` / 卡片 `#1d1e1f` 两级 | 中性 5 级阶梯 `#090909 → #111111 → #191919 → #222222` + hairline（Linear） |
| 主色 | `#409eff`（Element Plus 蓝） | 单色强调 `#111111`（暗色翻转 `#f5f5f5`）；无彩色品牌色，彩色只留语义 |
| 每日大赛筛选 | 分类 3 行 + 类型/段数/方向/时间/收藏/记录 2 行 + 标签 1 行 + 精选带占首屏 | 控制台 2 行（分类单行横滚 + 类型/方向/时间）+ 「更多筛选」折叠面板（段数/我的/标签/提示）+ 已选条件行；精选带收窄为 132px 横滚 |
| 每日大赛视图切换 | 页头右侧 5 个按钮 | 移到「最新内容」列表头右侧，与内容就近 |
| 每日大赛卡片 | 240px 网格，控件常驻灰底 | 220px 4 列网格，玻璃收藏/看过/播放浮层，统一 16 圆角与令牌 |

## 8. Element Plus 映射（2026-12-29 第一轮接入主色 + 语义色 + 圆角；2026-12-31 收口 bg/text/border/阴影）

- `--el-color-primary: var(--qt-primary)` 及其 `light-3/5/7/8/9`、`dark-2` 派生值（v2 下为灰阶派生）。
- `--el-bg-color` / `--el-bg-color-page` / `--el-fill-color-blank` → 画布 / 卡片 / 内嵌。
- `--el-text-color-primary` / `secondary` / `placeholder`、`--el-border-color`、`--el-border-radius-base: var(--qt-radius-md)`。
- 推荐用 SCSS `@forward 'element-plus/theme-chalk/src/common/var.scss' with (...)` 一次注入种子，等价于 AntD 的 Seed → Map 生成；禁止在页面里逐个覆盖组件内部类名。
- 保留现网 `--qt-*` 的 9 个基础色名（`--qt-bg-page`、`--qt-bg-card`、`--qt-bg-hover`、`--qt-text-primary`、`--qt-text-secondary`、`--qt-border`、`--qt-primary`、`--qt-shadow`、`--qt-danger`），新值以别名/新增方式接入，避免一次全量替换。
- 注意：现网 `--qt-primary` 用于链接/选中文字色；换为 `#111111` / `#f5f5f5` 后视觉仍成立（黑白强调），但 Element Plus 默认「主按钮蓝 + 链接蓝」会一并变黑白——这是 v2 的预期效果。
- **已落地（`src/styles/variables.scss`，`:root` 与 `html.dark` 成对写）**：`--el-color-primary: var(--qt-primary)`；`light-3`/`dark-2` → `--qt-primary-hover`；`light-5`/`light-7` → `--qt-border-strong`；`light-8` → `--qt-border`；`light-9` → `--qt-primary-soft`；success/warning/danger → `--qt-success/warning/danger`；`--el-border-radius-base: var(--qt-radius-md)`、`small: var(--qt-radius-sm)`、`round: 20px`；`html.dark` 额外 `--el-color-white: var(--qt-on-primary)`（EP 暗色 css-vars 不重定义它，主按钮文字/开关滑块靠它）。
- **随之必须手改的一处**：`src/views/tool/mrds/MrdsCalendar.vue` 选中日期格原 `color:#fff` → `var(--qt-on-primary)`（暗色主色是近白，白字会消失）。其它页面如还有写死 `#fff` 放在主色底上的地方，接入页面时逐一换令牌。
- **bg/text/border 已收口（2026-12-31）**：`--el-bg-color` / `--el-bg-color-page` / `--el-bg-color-overlay`、`--el-fill-color*`（含 light/lighter/extra-light/dark/darker/blank）、`--el-text-color` 全家、`--el-border-color*` 全家、`--el-box-shadow*` 全部改指 `--qt-*` 别名，`:root` 与 `html.dark` 各声明一遍（EP `dark/css-vars.css` 用 `html.dark` 选择器、优先级高于 `:root`，只写 `:root` 会被盖回 EP 默认暗色）。实测亮色 `--el-bg-color=#fff / --el-text-color-regular=#111 / --el-border-color=#ccc`，暗色 `#111 / #f5f5f5 / #3a3a3a`，见文末「收尾与 Element Plus 映射（2026-12-31）」。未映射的只剩 `--el-mask-color*`（抽屉/弹窗遮罩，EP 默认半透明遮罩，可接受）。

## 9. Do / Don't

**Do**：颜色只用 alias token；亮/暗同时给出；强调靠明度反差，同屏实心强调控件 ≤1；中文正文 ≥14px；卡片与控件走同一圆角刻度；线性图标 1.8px stroke；彩色只用于语义（成功/警告/错误/收藏）与内容封面。

**Don't**：引入 antd 或第二套组件库；整段复制任何 DESIGN.md 原文/字体；照搬 90px 英文展示字号；暗色用纯黑 `#000` 或灰色蒙层；给每张卡片不同彩色渐变；用营销页 hero 包围工具列表；用彩色软底整片铺选中态/图标贴片（v1 被否的原因）。

## 10. 配色方案记录

已在预览里做过 4 套切换对比（`doc/design-preview/option-*.png`，1280×800，暗/亮各一张）：

| 方案 | 主基调 | 结论 |
| :--- | :--- | :--- |
| 原方案 · 亮蓝 | 冷蓝黑底 + `#6ea8ff` + 蓝色软底铺满选中态 | 否：Element Plus 后台感重，多色竞争 |
| A 石墨 × 靛蓝 | `#0a0a0c` 底 + `#7f88ff` | 否：仍带彩度 |
| B 暖墨 × 铜金 | `#100f0e` 底 + `#d9a76e` | 否：暖色与冷色封面偶尔打架，品牌偏「咖啡馆」 |
| **C 纯中性 × 黑白（选定）** | `#090909` 底 + `#f5f5f5` 强调，零彩度 | **采用为 v2 正式令牌**：最克制、封面内容颜色不再被 UI 抢 |

预览文件 `mrds-redesign.html` 保留侧栏底部色点，可实时切回 A/B/原方案对照；首页预览只保留选定方案。

## 11. 落点与参考

- 预览文件：`doc/design-preview/home-redesign.html`（首页，独立文件，数据取自本地 `/api/toolInfo/list` 的 9 个工具）、`doc/design-preview/mrds-redesign.html`（每日大赛，独立文件，数据为 2026-12-29 本地快照样例 24 条 + 精选 12 条）。
- 截图对照（1280×800）：`before-home-dark.png` / `after-home-dark.png` / `after-home-light.png`、`before-mrds-dark.png` / `after-mrds-dark.png` / `after-mrds-light.png`；配色候选 `option-a-graphite-{dark,light}.png`、`option-b-warm-{dark,light}.png`、`option-c-mono-{dark,light}.png`。
- 依据：[awesome-design-md](https://github.com/VoltAgent/awesome-design-md)（Loom / Pinterest / Linear）· [Ant Design 定制主题（Seed/Map/Alias、default/dark/compact 算法）](https://ant.design/docs/react/customize-theme-cn) · [Ant Design 6.0 发布说明](https://ant.design/components/changelog-cn)。
- 版权提醒：awesome-design-md 仓库根为 MIT，但每份 DESIGN.md front matter 标注 `getdesign.md License` 与 `analyzedBy`，只能当参考，不整份复制。
### 现网接入（2026-12-29 第一轮，QTools-C）

- **令牌**：`src/styles/variables.scss` 整写 v2（亮/暗 alias + 圆角/阴影/间距 + EP 主色/语义色/圆角映射；保留原有基础色名）。
- **字体**：新增 `public/misans-semibold-600.css`；`index.html` 的 semibold `<link>` 指向本地补丁、`meta theme-color` → `#f6f6f6`；`src/composables/useTheme.js` 的 `THEME_COLOR_LIGHT/DARK` → `#f6f6f6` / `#090909`。
- **侧栏**：`src/layouts/AppShell.vue` 改为 `bg-page` 底 208px、品牌贴片（32 方块 + BrandMark 20px）、去掉「工具」分组小标、选中态 elevated + inset 1px 环 + 主色图标（去掉左侧 3px 竖条）、折叠 64px。
- **首页**：`src/views/Home.vue` 按预览 v3.1 重写——Hero（得意黑标题 + 右搜索面板 / 快捷搜索）+ 工具索引（标题计数 + 分类 chips + 单一网格）；去掉三步带、特性胶囊、导语、离线/在线分组、卡片徽标与分类角标；在线工具排前（抖音去水印、每日大赛）；`video` 分类归入「媒体」；短描述抽到 `src/utils/toolCopy.js`（`TOOL_SHORT_DESC` / `shortToolDesc`，首页与全部工具页共用；未改后端库）；保留 API 加载/骨架/错误提示/空态/收藏星标/后端离线锁定、`/` 聚焦与 Esc 清空。
- **每日大赛**：只改 `MrdsCalendar.vue` 选中格配色（`#fff` → `--qt-on-primary`）；页面整体改版仍只是 `doc/design-preview/mrds-redesign.html` 预览。
- **回归抽查（dev，1280×800，暗/亮）**：首页、全部工具 `/tools`、`/tool/json`、`/tool/timestamp`、`/tool/mrds`（含日历选中格）在新令牌下可读；EP 主按钮亮色黑底白字、暗色白底深字；EP 表单/表格仍是默认灰蓝底但层级正常。未登录时收藏接口返回 403 并提示错误（既有鉴权行为）。
- **截图（1280×800）**：`before-integrate-home-{dark,light}.png`（现网旧版）、`after-integrate-home-{dark,light}.png`、`after-integrate-home-collapsed.png`、`after-integrate-mrds-{dark,light}.png`。
- **未做**：未提交 git、未部署 `dist`（现网 127.0.0.1:80 仍是旧构建）、未改后端工具描述文案（库里仍是长文案，页面用短文案覆盖）、EP bg/text 系列未映射、每日大赛页面未接入改版。

### 全部工具页对齐首页（2026-12-29 第二轮，QTools-C）

- **为什么**：第一轮只改了首页，`/tools` 仍是旧结构（sticky 筛选条 + 离线/在线两个分区 + 卡片绿点徽标与底行），同站两个列表页长得不一样。
- **共用短描述**：新增 `src/utils/toolCopy.js`（`TOOL_SHORT_DESC` 9 条 + `shortToolDesc(route, fallback)`）；`Home.vue` 改为 import，不再本地维护 `SHORT_DESC`。
- **`src/components/ToolCard.vue`**（仅 `/tools` 使用）：重写为与首页同一套 v3 卡片——`.card-head`（36px 图标贴片 10 圆角 + 标题 15/600 可换行）→ 单行描述 12.5px（`white-space:nowrap` + 省略号）；星标按钮 `.star` 绝对定位右上（28×28，`top:18 right:12`），已收藏 `--qt-star` 填充；去掉「离线 · 数据不上传」徽标（`toolBadgeText` 不再用于界面），只保留后端离线时的锁定态（`is-locked` 灰化 + `title` = 后端服务暂不可用）与 `data-offline` 属性。
- **`src/views/ToolsPage.vue`**：
  - 容器与首页一致：`max-width: 1400px` 居中、`padding-top:8 / bottom:36`。
  - 去掉 sticky 筛选条与「筛选」开关：第一行 = 标题「全部工具」20/600 + 计数 12.5px tertiary（`9 个工具` / 筛选时 `2 / 9 个工具`）｜右侧 = 排序 select + 搜索框（高 36，圆角 12，`--qt-border-strong` 边，focus 主色边 + 3px 焦点环；placeholder「搜索工具名称或用途…」）。
  - 第二行 = 分类 chips（与首页同款：高 32、圆角 999、选中反色胶囊），窄屏自动换行；去掉旧「选中=浅底+主色字」与左侧 3px 指示。
  - 去掉 `splitToolsBySection` 的离线/在线两分区与分区标题；单一网格 `repeat(auto-fill, minmax(240px,1fr))` gap 12，`ToolCard` 渲染。
  - 排序：`SORT_OPTIONS` = 默认排序（与首页一致：在线工具排前，同组按 sort 升序）/ 最近添加（id 降序，原行为）/ 名称（`zh-Hans-CN` 拼音）。
  - 分类：补上 `video → media` 别名与 `CATEGORY_BY_ID[10] = 'media'`；`FALLBACK_TOOLS` 补 id 10 每日大赛并换短描述。描述统一走 `shortToolDesc`（搜索仍匹配 名称 / 描述 / 路由）。
  - 空态：与首页同款虚线框文案「没有找到匹配的工具，换个关键词，或切回「全部」分类。」+「清除筛选」按钮（保留原重置能力）。
  - 快捷键与首页一致：`/` 聚焦搜索框（非输入态）、`Esc` 清空并失焦（监听挂在 `document`，卸载时移除）。
  - 保留：API 加载 + 兜底数据、4 张骨架、加载失败 `el-alert`、后端离线锁定、收藏星标、`external`/静态路由整页跳转。
- **验证（dev localhost:5173，1280×800）**：默认顺序 = 抖音去水印、每日大赛、JSON格式化工具、文本字数统计、随机密码生成、时间戳转换、Base64 / URL 编解码、正则测试、Cron 表达式解析；「媒体」→ 2 个（抖音去水印、每日大赛）；「生成」→ 0 个 + 空态 + 点「清除筛选」恢复 9 个；排序「最近添加」= id 降序、「名称」= 拼音序（抖音去水印→每日大赛→时间戳→随机密码→文本字数→正则→Base64→Cron→JSON）；搜索「正则」→ 1 个；`/` 聚焦、`Esc` 恢复 9 个；点 JSON 卡进入 `/tool/json`；首页回归 9 张卡与短描述不变；`vite build` 通过（6.55s）。控制台无报错。
- **截图（1280×800）**：`doc/design-preview/before-align-tools-{dark,light}.png`（第一轮后的旧 `/tools`）、`after-align-tools-{dark,light}.png`。
- **遗留**：页面排序/筛选状态不写进地址栏（旧行为）；后端 `toolDesc` 长文案未改（全部工具页现用短文案覆盖）；`serviceCatalog.js` 的 `splitToolsBySection` / `toolBadgeText` 已无人调用（保留，供后台/后续页面复用）。
- **后续建议**：① 每日大赛按预览改版 ② EP bg/text 映射 ③ 其余页面逐个过一遍 ④ 提交并部署。

### 每日大赛改版接入（2026-12-29 第三轮，QTools-C）

- **预览同步删减（m01138）**：`doc/design-preview/mrds-redesign.html` 删去面包屑、页头副标题、编辑精选副标「源站首页推荐 · 预览载入 12 条」、最新内容副标「显示 24 条 · 共 63,434 条」4 处（CSS 与计数脚本一并清掉，浏览器无报错）。
- **`src/layouts/ToolLayout.vue`**：新增可选 prop `hideCrumbs`（默认 false，`v-if` 控制 `nav.tl-crumbs`）与 `#titleExtra` 插槽（h1 之后、`#headActions` 之前）；其它工具页零影响。
- **`src/views/tool/MrdsTool.vue`**：
  - 页头：`ToolLayout` `max-width="1232px"`、`hide-crumbs`；`#titleExtra` 显示统计「63,446 条 · 今日 62」（`facets.total` + `facets.dates` 里今天那一项，没有则只显示条数）；`#headActions` 改成 `.head-tools`：搜索框（`.search-box`，高 38，`--qt-border-strong` 边，focus 主色边 + 3px 焦点环，右侧 `kbd /`，placeholder「搜索标题 / 标签 / 分类…」）+ 实心主色「隐秘在场 ↗」按钮；视图切换从页头移到列表头。
  - 控制台 `.deck`（sticky `top:12px`）：分类轨 `.cat-rail` 单行横滚（全部 + `facets.categories`，千分位计数，选中反色胶囊，右侧渐隐遮罩）；一行筛选：类型（全部/视频/图文）、方向（全部/横屏/竖屏 + 千分位计数）、时间（全部时间/按日/按月/选择日期，原 `MrdsCalendar` el-popover 原样保留）、右侧「更多筛选」按钮（角标 = 段数 + 我的 + 标签已选数，chevron 随 aria-expanded 旋转）；折叠面板 `.deck-extra` 默认收起：段数（不限/≥1/≥2/≥3）、我的（★ 收藏 `favIds.size` / 浏览记录 `seenIds.size` / 未看）、标签（`hotTags` 前 8 + 搜索全部标签（`tagTotalDisplay`）+ 清空已选）、已有日期提示；已选条件摘要 `.active-row`（类型/方向/时间/段数/我的/#标签/分类/搜索，每个带 × 单独移除 + 清除全部）。
  - 保留原有提示条（facetsError、lastSeen、dateJumped、lastAnchor、anchorRestored、pageStart>1 加载更新的）与标签抽屉（el-drawer）、无限滚动/加载更多、下载记录浮窗/对话框、详情弹层 `MrdsDetail` 全部不动。
  - 编辑精选：`MagicStick` 图标 + 标题 + 右侧文字链「查看全部 N 条 / 收起」，132px 3:4 横滚卡 + 右侧渐隐；置顶推荐同款 band 头 + 200px 16:9 横滚卡；两处副标题文案已删。
  - 最新内容：h2 20/600 + 右侧分段视图切换（大卡/网格/海报/列表/紧凑，选中 elevated + shadow）；去掉计数副标；网格 `minmax(220px,1fr)` gap 14，海报 2:3，大卡 16:9；卡片 = 16:10 封面 + 右上玻璃星标（30px，已收藏 `--qt-star`）+ 左上「看过」/「待抓」+ 右下玻璃播放点（`row.hasVideo`）+ 标题 2 行 + 标签单行渐隐 + 底行日期/分类；列表视图 112px 缩略图行（右侧日期 + 星标）；紧凑视图 40px 行（序号/标题/标签/日期/星标）。
  - 空态：虚线框 + 标题（收藏为空「还没有收藏」/ 浏览记录为空「还没有浏览记录」/ 其它「没有找到匹配的内容」）+ 说明（`emptyHint`）。
  - 新增脚本块：`searchInput`、`fmtCount`、`orientNum`、`todayCount`、`headStatText`、`moreFilterCount`、`activeChips`、`clearChip`、`clearAllFilters`、`emptyTitle`、`onSearchKey`（`/` 聚焦）、`onSearchEsc`（Esc 清空并失焦，仅焦点在搜索框时）；`onMounted` / `onBeforeUnmount` 增删 keydown 监听；新增图标 import（Search/Operation/ArrowDown/MagicStick/Star/StarFilled）。
  - DOM 钩子保持：`data-post-id`、`.mr-title`、`.mr-cover`（网格卡 `class="mr-cover cover"`）、`.mr-hit` 样式补齐；旧 CSS 块保留未删，新样式作为「改版 v2」覆盖追加在 `</style>` 前，全部走 `--qt-*` 令牌，并显式清掉原生按钮边框/背景（`.fav`/`.play-dot`/`.link-btn`/`.views button`/`.af-chip button`/`.af-clear`）与 `type=search` 原生清除叉。
- **验证（dev localhost:5173，1280×800）**：默认「全部」63,446 条 · 今日 62；分类轨 21 项单行横滚；编辑精选 10 条 + 查看全部 24 条；置顶 2 条；网格 4 列。分类「反差泄密」→ 选中反色、出现「分类 反差泄密 × / 清除全部」、精选与置顶隐藏。更多筛选展开/收起、日期弹层（MrdsCalendar）、标签抽屉、列表视图、紧凑视图、网格视图、点卡片打开详情弹层 + Esc 关闭均正常。「zzzz无结果」→ 空态「没有找到匹配的内容 / 没有匹配的条目」+「搜索 zzzz无结果 ×」。`vite build` 通过（6.00s）。控制台仅既有未登录 403（toolVisit/add、refresh?quick=1），无新增报错。预览文件删 4 处后无报错、无残留文案。
- **截图（1280×800）**：`doc/design-preview/after-integrate-mrds-{dark,light}.png`（本轮现网 dev）；预览对照仍是 `before-mrds-dark.png` / `after-mrds-{dark,light}.png`。
- **遗留**：旧样式块未删（大多已成死样式，后续可清）；EP 的 bg/text 系列仍未映射（标签抽屉、MrdsDetail 内部、下载记录等沿用 EP 默认色）；未提交 git、未部署 `dist`。第一轮条目里「每日大赛页面未接入改版」已由本轮完成。

### 收尾与 Element Plus 映射（2026-12-31）

- **重建 dist**：第三轮 `MrdsTool.vue` 11:38:49 的最后一改晚于 11:36:34 的构建；12-31 重跑 `vite build`（6.69s）入口 `index-DumhunmL.js`，补 EP 映射后再构建（7.18s）入口 **`index-Cr2BTkIj.js`**；现网 80 直接托管 `QTools-C/dist`，已实测返回新入口（200）。
- **EP 背景/文字/描边/阴影映射**（`src/styles/variables.scss`，`:root` 与 `html.dark` 成对声明）：
  - `--el-bg-color`→`--qt-bg-card`、`--el-bg-color-page`→`--qt-bg-page`、`--el-bg-color-overlay`→`--qt-bg-elevated`；
  - `--el-fill-color` / `-light` / `-lighter` / `-extra-light`→`--qt-bg-subtle`，`--el-fill-color-dark` / `-darker`→`--qt-bg-hover`，`--el-fill-color-blank`→`--qt-bg-card`；
  - `--el-text-color` / `-primary` / `-regular`→`--qt-text-primary`，`-secondary`→`--qt-text-secondary`，`-placeholder` / `-disabled`→`--qt-text-tertiary`；
  - `--el-border-color` / `-dark` / `-darker` / `-hover`→`--qt-border-strong`，`-light` / `-lighter` / `-extra-light`→`--qt-border`；
  - `--el-box-shadow` / `-light` / `-dark`→`--qt-shadow-pop`，`-lighter`→`--qt-shadow-card`。
  - 为什么必须写两遍：`element-plus/theme-chalk/dark/css-vars.css` 用 `html.dark` 选择器定义默认暗色值，优先级高于 `:root`；只在 `:root` 写会被盖回 EP 默认暗色。
  - 未映射：`--el-mask-color*`（遮罩，保持 EP 默认）。
- **验证（Playwright + 本机 Chrome，127.0.0.1:80 生产构建）**：
  - 变量解析：亮色 `--el-bg-color rgb(255,255,255)` / `--el-text-color-regular rgb(17,17,17)` / `--el-border-color rgb(204,204,204)`；暗色 `rgb(17,17,17)` / `rgb(245,245,245)` / `rgb(58,58,58)`；6 个页面×2 主题一致。
  - 逐页巡检 12 页 × 亮/暗（`/tools`、8 个工具页、`/tool/mrds/post/2766412`、`/login`、`/register`、`/?account=profile`）：**0 pageerror、0 console error、0 横向溢出、0 处 EP 默认蓝灰/旧色残留**（遍历 body 前 3000 个元素的三项颜色比对 banned 列表）。
  - 移动 390×844 × 亮/暗 6 页（`/`、`/tools`、`/tool/mrds`、`/tool/mrds/post/2766412`、`/login`、`/?account=profile`）：**overflowX=0、0 报错**；截图目检首页/每日大赛/登录/个人中心访客卡正常。
  - 桌面 1280×800 截图目检：首页、每日大赛（亮/暗）、Cron、登录、去水印、个人中心访客弹窗（暗）正常；详见 HANDOFF §69。
- **仍然遗留**：`MrdsTool.vue` 旧样式块未删（死样式）；后端 `toolDesc` 长文案未改（页面仍用 `toolCopy.js` 短文案覆盖）；字体 regular/woff2 分包仍走 bootcdn（semibold 已本地化）；`/tools` 排序/筛选状态不写地址栏（旧行为）。
- **2026-12-31 追加 · 每日大赛内容区拉满**：用户要求「每日大赛页面的内容区宽度拉满」——`MrdsTool.vue` 的 `ToolLayout` `max-width="1232px"` → `max-width="none"`（铺满 AppShell 内容区）。实测：1920 视口内容宽 1617（x 248→1865，原 1232 / x 440.5→1672.5），卡片网格 6 列 × 257.8、末列 right=1865 贴齐；1280 不变（1000.7 / 4 列 × 239.7）；390×844 宽 343 / 2 列；overflowX 无溢出、0 报错。此刻三套宽度并存（首页/全部工具 1400，每日大赛/分栏工具页铺满，阅读型工具 880），统一容器留给「栅格对齐」专项。
- **2026-12-31 追加 · 浏览位置提示改悬浮 + 已浏览进度竖线**：
  - 「上次看到」「上次浏览停在」两条提示从文档流内 `.mr-resume`（虚线横条）改为 **fixed 悬浮栈** `.mr-float-stack`（内容区左下角，left = rail + 20px、bottom 20px、最大宽 460px；`--qt-bg-elevated` + 1px `--qt-border` + `--qt-shadow-pop`；容器 pointer-events:none、条目 auto；≤1023.98px 时 left/right 12px bottom 12px）。出现/消失不再撑动下方内容（实测 `.mr-featured` top 有/无提示都 = 207）。其它 `.mr-resume`（facetsError / dateJumped / anchorRestored / mr-newer）仍在文档流里。
  - **2027-01-01 调整（加长 + 统一格式）**：两条提示宽度上限 460px → **680px**（`.mr-float-stack` 定宽 `min(680px, 100vw − rail − 40px)`、`align-items:stretch`、`.mr-float-item` `width:100%` → 两条**同宽**；≤1023.98px 仍左右各 12px 铺满）。文案统一成同一句式：`上次看到（{多久前}）：{标题}` / `上次浏览（{多久前}）：{标题}`（原「上次浏览停在 X：」去掉「停在」、补括号）；「多久前」两条共用 `agoText()`（<1 分钟或无时间戳 = 「刚刚」，原 anchorAgo 的「刚才」废弃）；按钮文案统一 `回到那条`（原第二条是「回去」）；文本 span 加 `:title` 悬停可看全标题；标题文本由单行省略改为**最多两行**（`-webkit-line-clamp:2` + `overflow-wrap:anywhere`）——窄屏本来就顶满屏宽，靠第二行把可见标题加长。
  - 「已浏览进度竖线」`.mr-scrollline`：内容区右侧 **fixed** 竖线（right 16px、垂直居中、高 44vh、宽 3px、圆角 999、底色 `--qt-border-strong`）；内层 `.mr-scrollline__fill` 用 `--qt-success` 绿色从顶向下填充。语义 = **视口底边扫过的比例**：`pct = min(scrollHeight, scrollY + innerHeight) / scrollHeight`，所以「浏览过（滚过）的位置」绿色、下方没滚到的是灰色；页面不可滚（scrollHeight − innerHeight ≤ 24）时 `v-show` 隐藏。监听 scroll / resize + ResizeObserver(document.body) 用 rAF 节流，卸载时清理。实测 1920×1080：初载 fill 53.1%（1080/2033）、滚到 scrollY=900 后 97.4%；颜色 rgb(26,122,85) / rgb(204,204,204)（亮色 token）。z-index 50，pointer-events none。


- **2026-12-31 再追加 · 已浏览竖线终版（帖子级停留 + 按行着色）**：上一版固定 44vh 的 `.mr-scrollline`（按滚动进度填色）被用户否决并已删除，换成 `.mr-readline`：
  - 竖线挂在「最新内容」列表容器 `.mr-listwrap`（position:relative）右侧 `right:-16px`（≤767.98px 时 -9px），`top/height` 按第一行顶到最后一行底算 → 与当前已加载列表等高、随无限加载延长；宽 3px、`--qt-border-strong` 灰底、`--qt-success` 绿色段（绝对定位按行贴）。不占布局、不拦点击。
  - 状态按**帖子**记（`viewedIds`，与「看过 seen」互不影响、卡片不显示任何角标）：IntersectionObserver 判露出 ≥80% 算在视口；250ms tick 累计可见时间；单帖阈值 = clamp(0.5s × 视口内帖子数 N, 1.5s, 12s)（N=6→3s，N=18→9s）；累计达标 → 记「已浏览」。详情弹窗打开 / 页面隐藏不计时。
  - 着色按「行」：当前布局同一行（卡片顶部差 ≤4px）已浏览帖子数 > 该行总数的一半 → 绿，否则灰（2/6 灰、3/6 灰、4/6 绿、6/6 绿）。切视图（网格/海报/大卡/列表/紧凑）、窗口缩放、加载更多都按帖子集合重新分组现算。
  - 持久化：登录（localStorage 有 `app.token`）→ 后端 `POST /api/tool/web/viewed {ids}` 批量上报（900ms 防抖，500/批），`GET /api/tool/web/viewed-ids?ids=…` 在每次 rows 变化时反查当前已加载帖子的状态；存在 `tool_web_user_item` 的 `kind='viewed'`（复用唯一键，账号级，刷新/重启/换设备都在）。未登录 → `localStorage['ms.mrds.viewed']` 兜底（上限 20000）。实测：匿名 1920×1080 初载 N=6 → 阈值 3000ms、约 3.8s 首行 6 条全标、行段 top0 h291.5 贴合；刷新后 `segs=1` 立即恢复；预置 2/6+3/6+4/6+6/6 → 仅后两行绿（2 段）；切紧凑 24 行 → 15 条已浏览 = 15 段；登录态（u:24 临时 token）首标 6 条、`viewedLocal=null`、服务端 viewed-ids 返回 6 条、刷新后 segs=1 从服务端恢复、`seen-tag`=0、DB `u:24 viewed 6`（测完已清）；390×844 overflowX=-15、线 x365→368 在视口内。
