<!--
  MrdsDetail.vue —— 内容聚合的详情体（P6.112）

  同一份组件用于两处：列表里的弹窗、以及 /tool/mrds/post/:id 深链页（standalone=true 时去掉外框）。
  布局（用户口径的「混合式」）：
    · 宽屏：左栏播放器 sticky（多视频用 ①②③ 切换），右栏文字 + 图片横向滚动行；
    · 窄屏：自动退化成单列（播放器 → 标题 → 文字/图片）。
  为什么不用源站那种「大图竖排」：一个视窗只能看一两张、滚动很长；横向行一次能看到 3–4 张。

  数据来自 GET /api/tool/web/post/{id}：{ title, category, tags[], publishedAt, url, blocks[], imageCount, videoCount }
  blocks 形如 [{type:'text',text},{type:'image',url},{type:'video',index}]，按源站顺序。
-->
<template>
  <div class="md" :class="{ 'md-standalone': standalone }">
    <div v-if="loading" class="md-state">加载中…</div>
    <div v-else-if="error" class="md-state md-err">{{ error }}</div>
    <template v-else-if="row">
      <div class="md-layout">
        <!-- 左：播放器 / 视频切换 -->
        <aside class="md-side" ref="sideRef">
          <!-- 多个视频时直接在左侧纵向排开，不用标签切换：
               切换会把"这一条到底有几段"藏起来，也不方便对照着看 -->
          <div v-if="videoCount > 0 && sideWidth > 0" class="md-player">
            <!-- 栏宽还没量到时先占位不渲染：此刻算出的尺寸都是猜的，
                 竖版会先撑成超大再缩回，表现为打开详情时闪一下 -->
            <div v-for="(url, i) in videoUrls" :key="i" class="md-vitem">
              <!-- 段号只在多段时出现，且放在播放器上方；原来压在画面里的底栏已去掉 -->
              <p v-if="videoUrls.length > 1" class="md-vseg">第 {{ i + 1 }} 段 / {{ videoUrls.length }}</p>
              <!-- 外框尺寸由 <video> 的自然比例决定，不再用 aspect-ratio 兜底 -->
              <div
                class="md-player-box"
                :class="{ 'md-hero-target': i === 0 }"
                :style="boxStyle(i)"
              >
                <Player
                  :source="playerSources[i]"
                  :cover="coverSrc"
                  :features="playerFeatures[i]"
                  radius="0"
                  @loadedmetadata="onMeta(i, $event)"
                  @loadeddata="showFirstFrame($event)"
                />
              </div>
              <!-- 字幕状态区：无 / 生成中 / 成功（不显示）/ 失败；成功时字幕直接进播放器齿轮 -->
              <div v-if="subViews[i]" class="md-sub">
                <template v-if="subViews[i].kind === 'idle'">
                  <button
                    type="button"
                    class="md-vbtn md-sub-btn"
                    :disabled="subViews[i].busy"
                    title="本机识别 + 翻译，约 20 分钟；生成完自动出现在播放器齿轮「字幕」里"
                    @click="buildSub(i)"
                  >
                    生成字幕
                  </button>
                  <span class="md-sub-hint">约 20 分钟 · 生成后出现在播放器齿轮「字幕」</span>
                </template>
                <template v-else-if="subViews[i].kind === 'running'">
                  <span class="md-sub-txt">字幕生成中 {{ subViews[i].progress }}%</span>
                  <span class="md-sub-bar"><i :style="{ width: subViews[i].progress + '%' }"></i></span>
                  <button type="button" class="md-vbtn md-sub-btn" disabled>生成中</button>
                </template>
                <template v-else-if="subViews[i].kind === 'warn'">
                  <span class="md-sub-txt md-sub-err">已生成，但{{ subViews[i].err }}</span>
                  <button type="button" class="md-vbtn md-sub-btn" :disabled="subViews[i].busy" @click="buildSub(i, true)">重新生成</button>
                </template>
                <template v-else>
                  <span class="md-sub-txt md-sub-err">生成失败：{{ subViews[i].err }}</span>
                  <button type="button" class="md-vbtn md-sub-btn" :disabled="subViews[i].busy" @click="buildSub(i)">重试</button>
                </template>
              </div>
            </div>
            <p v-if="playError" class="md-player-hint">{{ playError }}</p>
          </div>
          <div v-else-if="videoCount === 0" class="md-player md-novideo">本条没有视频（图文内容）</div>
          <div v-else class="md-player-wait" aria-hidden="true"></div>

          <div class="md-actions">
            <button
              type="button"
              class="md-btn md-btn-fav"
              :class="{ 'md-btn-on': isFav }"
              :disabled="!row.id || favBusy"
              @click="toggleFavHere"
            >
              {{ isFav ? '★ 已收藏' : '☆ 收藏' }}
            </button>
            <a v-if="row.url" class="md-btn" :href="row.url" target="_blank" rel="noreferrer">去源站看</a>
            <!-- 整帖下载：多段打 zip、单段直接下单文件（齿轮里的「下载这一段」已下线，后端只有整帖口径） -->
            <button type="button" class="md-btn" :disabled="downloadBusy" @click="openSaveDialog()">
              {{ downloadBusy ? '下载中 ' + downloadPercent + '%' : (videoCount > 1 ? '⬇ 批量下载（' + videoCount + ' 段）' : '⬇ 下载') }}
            </button>
          </div>
        </aside>

        <!-- 右：标题 + 标签 + 正文 -->
        <section class="md-main">
          <!-- standalone（整页）时标题/标签/日期已经在页面头部渲染，这里不再重复 -->
          <template v-if="!standalone">
            <h1 class="md-title md-hero-title" :title="row.title">{{ row.title }}</h1>
            <div v-if="allTags.length" class="md-tags">
              <span v-for="t in visibleTags" :key="t" class="md-tag">#{{ t }}</span>
              <button
                v-if="allTags.length > TAG_PREVIEW_LIMIT"
                type="button"
                class="md-tag-more"
                @click="tagsExpanded = !tagsExpanded"
              >
                {{ tagsExpanded ? '收起' : '+' + (allTags.length - TAG_PREVIEW_LIMIT) }}
              </button>
            </div>
            <p class="md-meta">{{ row.category }} · {{ row.publishedAt }} · 源站 id {{ row.sourceId }}</p>
          </template>

          <div class="md-content">
            <template v-for="(item, i) in layout" :key="i">
              <template v-if="item.type === 'text'">
                <p class="md-p" :class="{ 'md-clamp': isLongText(item.text) && !textExpanded[i] }">{{ item.text }}</p>
                <button
                  v-if="isLongText(item.text)"
                  type="button"
                  class="md-text-more"
                  @click="textExpanded[i] = !textExpanded[i]"
                >
                  {{ textExpanded[i] ? '收起' : '展开全文' }}
                </button>
              </template>
              <template v-else-if="item.type === 'images'">
                <div class="md-gallery-head">
                  <span class="md-gallery-title">图集 · {{ item.items.length }} 张</span>
                  <button
                    v-if="item.items.length > GALLERY_PREVIEW"
                    type="button"
                    class="md-text-more md-gallery-toggle"
                    @click="galleryExpanded = !galleryExpanded"
                  >
                    {{ galleryExpanded ? '收起' : '查看全部' }}
                  </button>
                </div>
                <div class="md-gallery" :class="{ 'is-preview': !galleryExpanded && item.items.length > GALLERY_PREVIEW }">
                  <a
                    v-for="(im, j) in (galleryExpanded ? item.items : item.items.slice(0, GALLERY_PREVIEW))"
                    :key="j"
                    class="md-gcell"
                    :href="im"
                    target="_blank"
                    rel="noreferrer"
                    @click.prevent="openLightbox(im)"
                  >
                    <img :src="im" alt="" loading="lazy" />
                    <button
                      type="button"
                      class="md-gdl"
                      title="保存这张图"
                      @click.stop.prevent="openImageSave(im)"
                    >
                      ⬇
                    </button>
                  </a>
                  <button
                    v-if="!galleryExpanded && item.items.length > GALLERY_PREVIEW"
                    type="button"
                    class="md-gmore"
                    title="查看全部图片"
                    @click="galleryExpanded = true"
                  >
                    <img :src="item.items[GALLERY_PREVIEW]" alt="" loading="lazy" />
                    <span class="md-gmore-mask">
                      <b>+{{ item.items.length - GALLERY_PREVIEW }}</b>
                      <em>查看全部 {{ item.items.length }} 张</em>
                    </span>
                  </button>
                </div>
              </template>
              <template v-else-if="item.type === 'link'">
                <button
                  v-if="item.postId"
                  type="button"
                  class="md-post-card"
                  :title="item.title || ('帖子 #' + item.postId)"
                  @click="openLinkedPost(item)"
                >
                  <span class="md-post-card-cover">
                    <img v-if="item.cover" :src="item.cover" alt="" loading="lazy" />
                    <span v-else class="md-post-card-nocover">无图</span>
                  </span>
                  <span class="md-post-card-body">
                    <span class="md-post-card-title">{{ item.title || ('帖子 #' + item.postId) }}</span>
                    <span class="md-post-card-meta">
                      <span v-if="item.videoCount > 0" class="md-post-card-play">▶ 可播放 · {{ item.videoCount }} 段</span>
                      <span v-else class="md-post-card-plain">图文</span>
                      <span class="md-post-card-sid">源站 #{{ item.sourceId }}</span>
                    </span>
                  </span>
                  <span class="md-post-card-go">查看 ›</span>
                </button>
                <a
                  v-else
                  class="md-post-card md-post-card-out"
                  :href="linkedHref(item)"
                  target="_blank"
                  rel="noreferrer"
                >
                  <span class="md-post-card-cover">
                    <img v-if="item.cover" :src="item.cover" alt="" loading="lazy" />
                    <span v-else class="md-post-card-nocover">源站</span>
                  </span>
                  <span class="md-post-card-body">
                    <span class="md-post-card-title">{{ item.title || item.text || ('源站帖子 #' + item.sourceId) }}</span>
                    <span class="md-post-card-meta">
                      <span class="md-post-card-plain">本站暂未收录 · 去源站打开</span>
                      <span class="md-post-card-sid">源站 #{{ item.sourceId }}</span>
                    </span>
                  </span>
                  <span class="md-post-card-go">源站 ›</span>
                </a>
              </template>
            </template>
            <p v-if="!layout.length" class="md-state">正在抓取这条的正文与图集，通常 5–10 秒…（索引条目）</p>
          </div>
        </section>
      </div>
    </template>

    <!-- 图片灯箱：左右切换 + 滚轮缩放 -->
    <div v-if="lb.open" class="md-lb" @click.self="closeLightbox" @wheel.self.prevent @touchmove.self.prevent>
      <button type="button" class="md-lb-close" title="关闭（Esc）" @click="closeLightbox">✕</button>
      <span class="md-lb-count">{{ lb.index + 1 }} / {{ lbImages.length }}</span>
      <button type="button" class="md-lb-nav prev" title="上一张（←）" :disabled="lbImages.length < 2" @click.stop="stepLightbox(-1)">‹</button>
      <img
        class="md-lb-img"
        :src="lbImages[lb.index]"
        :style="{ transform: 'translate(' + lb.dx + 'px,' + lb.dy + 'px) scale(' + lb.zoom + ')' }"
        :class="{ zoomed: lb.zoom > 1 }"
        alt=""
        @wheel.prevent="onLbWheel"
        @mousedown.prevent="startDrag"
      />
      <button type="button" class="md-lb-nav next" title="下一张（→）" :disabled="lbImages.length < 2" @click.stop="stepLightbox(1)">›</button>
      <div class="md-lb-tools">
        <button type="button" @click.stop="setZoom(lb.zoom - 0.25)">－</button>
        <span>{{ Math.round(lb.zoom * 100) }}%</span>
        <button type="button" @click.stop="setZoom(lb.zoom + 0.25)">＋</button>
        <button type="button" @click.stop="resetZoom">重置</button>
      </div>
    </div>

    <p v-if="toast" class="md-toast">{{ toast }}</p>

    <!-- 下载：未登录只给提示；图片可选「当前这张 / 全部（压缩包）」 -->
    <el-dialog v-model="saveDialog" :title="imageOnly ? '保存图片' : '下载'" width="420px" align-center draggable append-to-body>
      <div class="md-save">
        <template v-if="!loggedIn">
          <p class="md-save-msg">请先登录后再下载或保存</p>
        </template>
        <template v-else>
          <div v-if="imageOnly" class="md-save-form">
            <label>
              保存范围
              <el-radio-group v-model="imageScope" size="small">
                <el-radio-button label="single">当前这张</el-radio-button>
                <el-radio-button label="all">全部图片（压缩包）</el-radio-button>
              </el-radio-group>
            </label>
          </div>
          <p v-if="saveMsg" class="md-save-msg">{{ saveMsg }}</p>
        </template>
      </div>
      <template #footer>
        <button type="button" class="md-btn" @click="saveDialog = false">{{ loggedIn ? '取消' : '关闭' }}</button>
        <button v-if="loggedIn" type="button" class="md-btn md-btn-on" :disabled="saving" @click="saveToLocal()">
          {{ saving ? '处理中…' : '确定' }}
        </button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, reactive, ref, watch } from 'vue'
import Player from '@/components/player/Player.vue'
import { hlsSource } from '@/components/player/sources/hls'
import { subtitlesPlugin } from '@/components/player/plugins/subtitles'
import { subtitleStylePlugin } from '@/components/player/plugins/subtitleStyle'
import request from '@/utils/request'
import { fetchUserFlags, markSeen, toggleFav } from '@/utils/webUserItem'
import { ownerHeaders } from '@/utils/webOwner'
import { useRouter } from 'vue-router'


const emit = defineEmits(['loaded', 'open-post'])
const router = useRouter()

const props = defineProps({
  /** 本站主键（列表里的 row.id） */
  postId: { type: [Number, String], default: null },
  /** 已经是详情行时可直接传（省一次请求） */
  post: { type: Object, default: null },
  /** 独立页面模式：不加弹层内边距 */
  standalone: { type: Boolean, default: false }
})

const row = ref(props.post || null)
const loading = ref(false)
const error = ref('')
const playError = ref('')

/** 收藏态：详情页自己拉一次（深链直接进来时列表页没机会告诉我们） */
const isFav = ref(false)
const favBusy = ref(false)
/** 本地保存/批量下载进度 */
const downloadBusy = ref(false)
const downloadPercent = ref(0)

/* ---------- 详情排版状态（标签/正文折叠、图集预览） ---------- */
const TAG_PREVIEW_LIMIT = 8
const GALLERY_PREVIEW = 3
const tagsExpanded = ref(false)
const galleryExpanded = ref(false)
const textExpanded = reactive({})

function isLongText(text) {
  const s = String(text || '')
  return s.length > 140 || s.split('\n').length > 4
}

/**
 * 正文里的「关键词：…」与标题下的标签大量重复：把其中的标签提取出来并入标签行，
 * 正文不再重复展示这一行（额外的标签仍保留，不会丢信息）。
 */
const keywordTags = computed(() => {
  const out = []
  const seen = new Set()
  for (const b of ((row.value && row.value.blocks) || [])) {
    if (!b || b.type !== 'text' || !/^\s*关键词\s*[：:]/.test(String(b.text || ''))) continue
    const matches = String(b.text).match(/#[^\s#]+/g) || []
    for (const m of matches) {
      const t = m.slice(1).trim()
      if (t && !seen.has(t)) { seen.add(t); out.push(t) }
    }
  }
  return out
})

const allTags = computed(() => {
  const seen = new Set()
  const out = []
  const base = (row.value && row.value.tags) || []
  const extra = props.standalone ? [] : keywordTags.value
  for (const t of [...base, ...extra]) {
    const s = String(t || '').trim()
    if (s && !seen.has(s)) { seen.add(s); out.push(s) }
  }
  return out
})

const visibleTags = computed(() => (tagsExpanded.value ? allTags.value : allTags.value.slice(0, TAG_PREVIEW_LIMIT)))

/* ---------------- 保存（本地）与下载记录 ---------------- */
const saveDialog = ref(false)
const saving = ref(false)
let disposed = false
const saveMsg = ref('')

/* ---------- 图片灯箱 ---------- */
/** 全部图片（跨 block 拍平），供左右切换 */
const lbImages = computed(() => {
  const out = []
  for (const b of layout.value) {
    if (b && b.type === 'images' && Array.isArray(b.items)) out.push(...b.items)
  }
  return out
})

const lb = reactive({ open: false, index: 0, zoom: 1, dx: 0, dy: 0 })
let dragFrom = null

function openLightbox(url) {
  const i = lbImages.value.indexOf(url)
  lb.index = i >= 0 ? i : 0
  lb.zoom = 1
  lb.dx = 0
  lb.dy = 0
  lb.open = true
}

function closeLightbox() {
  lb.open = false
}

function stepLightbox(delta) {
  if (lbImages.value.length < 2) return
  const n = lbImages.value.length
  lb.index = (lb.index + delta + n) % n
  lb.zoom = 1
  lb.dx = 0
  lb.dy = 0
}

function setZoom(z) {
  lb.zoom = Math.min(6, Math.max(0.4, Number(z.toFixed(2))))
  if (lb.zoom <= 1) {
    lb.dx = 0
    lb.dy = 0
  }
}

function resetZoom() {
  lb.zoom = 1
  lb.dx = 0
  lb.dy = 0
}

/**
 * 滚轮缩放：以鼠标位置为锚点。
 *
 * 图片居中显示，变换是 translate(dx,dy) scale(z)，原点在中心。
 * 光标处的像素在缩放前后要保持贴在同一屏幕位置：
 *   d2 = (s - c) - (s - c - d1) * z2 / z1
 * 其中 s 是光标、c 是容器中心。
 */
function onLbWheel(e) {
  const step = e.deltaY > 0 ? -0.15 : 0.15
  const z1 = lb.zoom
  const z2 = Math.min(6, Math.max(0.4, Number((z1 + step).toFixed(2))))
  if (z2 === z1) return
  const cx = window.innerWidth / 2
  const cy = window.innerHeight / 2
  const sx = e.clientX - cx
  const sy = e.clientY - cy
  const ratio = z2 / z1
  lb.dx = sx - (sx - lb.dx) * ratio
  lb.dy = sy - (sy - lb.dy) * ratio
  lb.zoom = z2
  if (z2 <= 1) {
    lb.dx = 0
    lb.dy = 0
  }
}

/** 放大后可以按住拖动看图 */
function startDrag(e) {
  if (lb.zoom <= 1) return
  dragFrom = { x: e.clientX, y: e.clientY, dx: lb.dx, dy: lb.dy }
  const move = (ev) => {
    if (!dragFrom) return
    lb.dx = dragFrom.dx + (ev.clientX - dragFrom.x)
    lb.dy = dragFrom.dy + (ev.clientY - dragFrom.y)
  }
  const up = () => {
    dragFrom = null
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', up)
  }
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', up)
}

function onLbKey(e) {
  if (!lb.open) return
  if (e.key === 'Escape') closeLightbox()
  else if (e.key === 'ArrowLeft') stepLightbox(-1)
  else if (e.key === 'ArrowRight') stepLightbox(1)
}

/** 提交成功后的轻提示（弹窗已关闭，不能再依赖弹窗里的文字） */
const toast = ref('')
let toastTimer = 0

function notifySaved(text) {
  toast.value = text
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 2600)
}

const loggedIn = ref(false)

async function loadCapabilities() {
  try {
    const caps = unwrap(await request({
      url: '/tool/web/capabilities', method: 'get', silent: true,
      headers: ownerHeaders()
    })) || {}
    loggedIn.value = Boolean(caps.loggedIn)
  } catch (err) {
    loggedIn.value = false
  }
}

/** 单张图片的保存上下文：为空表示整条内容 */
const singleImage = ref('')
/** 从图片按钮进来时只显示图片相关选项 */
const imageOnly = computed(() => Boolean(singleImage.value))
/** 保存范围：single=当前这张 / all=全部图片 */
const imageScope = ref('all')

function openImageSave(url) {
  if (!loggedIn.value) {
    saveMsg.value = '请先登录后再下载或保存'
    saveDialog.value = true
    return
  }
  singleImage.value = url
  imageScope.value = 'single'
  saveDialog.value = true
}

/** 视频/整条：登录后直接交给浏览器下载；未登录才弹提示框 */
async function openSaveDialog() {
  singleImage.value = ''
  saveMsg.value = ''
  await loadCapabilities()
  if (!loggedIn.value) {
    // 未登录不允许保存任何内容；但要有可见反馈，不能点了没动静
    saveMsg.value = '请先登录后再下载或保存'
    saveDialog.value = true
    return
  }
  await saveToLocal()
}

/** 服务端把文件准备好（入队下载），完成后返回 true */
async function ensureServerFile(id) {
  await request({ url: '/tool/web/download', method: 'post', params: { postId: id }, silent: true })
  for (let i = 0; i < 400; i += 1) {
    // 最多等 ~10 分钟；离开页面就收手，别让等待继续跑
    if (disposed) return false
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, 2000))
    // eslint-disable-next-line no-await-in-loop
    const data = unwrap(await request({ url: '/tool/web/post/' + id, method: 'get', silent: true }))
    const state = String((data && data.downloadState) || '')
    saveMsg.value = state === 'running' ? '服务端准备中 ' + (data.downloadPercent || 0) + '%' : '服务端排队中…'
    if (state === 'done') return true
    if (state === 'error') {
      const raw = String((data && data.downloadError) || '服务端下载失败')
      // ffmpeg 的原始报错对用户没意义，多数情况是源站签名过期
      const friendly = raw.includes('ffmpeg') || raw.includes('Command failed')
        ? '视频下载失败（源站播放地址可能已过期），请点「去源站看」确认后重试'
        : raw
      throw new Error(friendly)
    }
  }
  throw new Error('等待超时')
}

/** 方式一：保存到本地——走浏览器下载（服务端没有文件就先准备） */
async function saveToLocal() {
  const id = row.value && row.value.id
  if (!id || saving.value) return
  if (singleImage.value) {
    // 本地保存图片：单张直接下原图，全部则让服务端打 zip
    const href = imageScope.value === 'all' ? '/api/tool/web/images/zip/' + id : singleImage.value
    const a = document.createElement('a')
    a.href = href
    a.download = ''
    document.body.appendChild(a)
    a.click()
    a.remove()
    saveDialog.value = false
    return
  }
  saving.value = true
  saveMsg.value = ''
  let recId = null
  try {
    const rec = await request({
      url: '/tool/web/download-record', method: 'post', silent: true,
      data: { postId: id, mode: 'local' }
    })
    recId = (unwrap(rec) || {}).id
    if (!(await ensureServerFile(id))) return
    // 交给浏览器：用隐藏链接触发下载，不打断当前页面
    const a = document.createElement('a')
    // 多段 → zip 打包整帖；单段 → 单文件（后端 /local/{id} 只有整帖口径，没有段号参数）
    a.href = videoCount.value > 1 ? '/api/tool/web/local-zip/' + id : '/api/tool/web/local/' + id
    a.download = ''
    document.body.appendChild(a)
    a.click()
    a.remove()
    if (recId) {
      await request({ url: '/tool/web/download-record-update', method: 'post', silent: true, data: { id: recId, state: 'done', percent: 100 } })
    }
    saveDialog.value = false
    notifySaved('已交给浏览器下载')
  } catch (err) {
    if (recId) {
      await request({ url: '/tool/web/download-record-update', method: 'post', silent: true, data: { id: recId, state: 'error', error: String(err.message || err) } }).catch(() => {})
    }
    saveMsg.value = '失败：' + ((err && err.message) || err)
  } finally {
    saving.value = false
  }
}

/** 视频数：优先用详情返回的 videos 数组（多视频帖），老数据退回 videoCount */
const videoCount = computed(() => {
  const list = row.value && row.value.videos
  if (Array.isArray(list) && list.length) return list.length
  return Number(row.value && row.value.videoCount) || 0
})

/** 每段播放地址：逐条走 HLS 代理（i=序号），源站签名过期也不影响我们 */
const videoUrls = computed(() => {
  const id = row.value && row.value.id
  const n = videoCount.value
  if (!id || n < 1) return []
  return Array.from({ length: n }, (_, i) => '/api/tool/web/hls/' + id + '/playlist.m3u8?i=' + i)
})

/** 每段视频各自的宽高比（metadata 到达后才知道）。多段帖里各段画幅可能不同，
    共用一份比例会让第 2 段以后出现黑边 */
const videoRatios = ref({})

/** 库里存的每段宽高比（ffprobe 探测，形如 "720/1280"）；首帧就用它撑框，不靠 loadedmetadata */
function seedRatios(source) {
  let raw = source && source.videoRatios
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw) } catch (e) { raw = null }
  }
  if (!Array.isArray(raw)) return
  const next = {}
  raw.forEach((r, i) => { const s = String(r || '').trim(); if (/^\d+\/\d+$/.test(s)) next[i] = s.replace('/', ' / ') })
  if (Object.keys(next).length) videoRatios.value = { ...next, ...videoRatios.value }
}

watch(() => row.value && row.value.videoRatios, (v) => { if (v) seedRatios(row.value) }, { immediate: true })
watch([() => row.value && row.value.id, () => videoCount.value], async () => {
  await nextTick()
  attachSideObserver()
  const el = sideRef.value
  if (el && el.clientWidth > 0) sideWidth.value = Math.round(el.clientWidth)
})

/** 图集第一张的宽高比（后端从 p1.jpg 文件头读出来），没有就是空串 */
const imageRatio = computed(() => {
  const r = String((row.value && row.value.imageRatio) || '').trim()
  return /^\d+\/\d+$/.test(r) ? r.replace('/', ' / ') : ''
})

/** 尺寸来源优先级：库里 ffprobe 探到的 → 图集第一张 → 16:9 */
function ratioOf(i) {
  return videoRatios.value[i] || imageRatio.value || '16 / 9'
}

const sideRef = ref(null)
const sideWidth = ref(0)
let sideRO = null

/**
 * 栏宽观测（幂等）：详情数据回来前 .md-side 还不存在，
 * 所以 mounted / updated / row 变化时都要试一次 —— 否则 sideWidth 永远是 0，
 * 播放器会退回 CSS 的 width:100% 分支，竖版视频就不受 72vh 高度上限约束了。
 */
function attachSideObserver() {
  const el = sideRef.value
  if (!el || sideRO || typeof ResizeObserver === 'undefined') return
  sideRO = new ResizeObserver((entries) => {
    const w = entries && entries[0] ? Math.round(entries[0].contentRect.width) : 0  // contentRect 已是布局尺寸
    if (w > 0 && w !== sideWidth.value) sideWidth.value = w
  })
  sideRO.observe(el)
  // clientWidth 是布局宽度：弹窗展开时有 transform 缩放，
  // getBoundingClientRect 会返回缩放后的值（偏小），用它算尺寸就会先小后大。
  const w0 = Math.round(el.clientWidth)
  if (w0 > 0) sideWidth.value = w0
}

onMounted(() => { attachSideObserver() })
onUpdated(() => { attachSideObserver() })

onBeforeUnmount(() => { if (sideRO) { sideRO.disconnect(); sideRO = null } })

function ratioNums(i) {
  const m = String(ratioOf(i)).split('/')
  const w = Number((m[0] || '').trim())
  const h = Number((m[1] || '').trim())
  return w > 0 && h > 0 ? { w, h } : { w: 16, h: 9 }
}

/**
 * 每段的像素尺寸：宽度取 min(可用栏宽, 72vh × 比例)，高度按比例推出。
 * 不能用「width: fit-content」让内容定宽 —— 没有元数据时 <video> 的默认固有尺寸是 300×169，
 * 整块播放器就会先缩成一个极小方框（用户实际看到的就是这个）。
 */
function boxStyle(i) {
  const { w, h } = ratioNums(i)
  // 栏宽未知时不渲染播放器，这里只做兜底（理论到不了）
  if (!sideWidth.value) return { aspectRatio: w + ' / ' + h, width: '100%' }
  const maxH = Math.round((window.innerHeight || 800) * 0.72)
  const width = Math.min(sideWidth.value, Math.round(maxH * (w / h)))
  return { width: width + 'px', height: Math.round(width / (w / h)) + 'px' }
}

/** 外框宽度 = min(栏宽, 72vh × 宽高比)。
    必须给确定宽度：只给 max-width 的话，fit-content 与 width:100% 互相依赖会塌成 300×150 */
function widthOf(i) {
  const m = String(ratioOf(i)).split('/')
  const w = Number((m[0] || '').trim())
  const h = Number((m[1] || '').trim())
  return w && h ? 'min(100%, calc(72vh * ' + (w / h).toFixed(4) + '))' : '100%'
}

function onMeta(i, e) {
  const v = e && e.target
  if (v && v.videoWidth && v.videoHeight) {
    videoRatios.value = { ...videoRatios.value, [i]: v.videoWidth + ' / ' + v.videoHeight }
  }
}

/* ---------- 双语字幕：能力注入（T9 配合）+ 生成入口（T10） ---------- */

/**
 * 每段一个**稳定的**能力对象：hlsSource 是引用保存 opts.capabilities
 * （sources/hls.js:16、:84），所以之后往 subtitles 里 splice 会直接触发插件 watch，
 * 不需要换 source 对象，也就不会重载流（交接文档 §12.1：禁止用 :key 重建播放器）。
 * 用普通对象当索引表（不是 reactive），免得字幕变化把 playerSources 整个重算。
 */
let subCapsMap = {}
function capsFor(i) {
  if (!subCapsMap[i]) subCapsMap[i] = reactive({ subtitles: [] })
  return subCapsMap[i]
}

/** 每段字幕的接口状态 { status, progress, err, src }；缺键 = 没有记录（按 status 0 显示） */
const subState = reactive({})
/** 每段"已发出 build 请求"标记，防连点 */
const subBusy = reactive({})
/** 每段的轮询定时器 { [i]: id }；连续失败计数 { [i]: n } */
const subTimers = {}
const subFails = {}

/** 状态区四态：成功返回 null（不占位），其余给渲染用的轻量对象 */
const subViews = computed(() =>
  videoUrls.value.map((_, i) => {
    const s = subState[i] || {}
    const st = Number(s.status) || 0
    // 成功但带 err（部分行没翻译成 / 翻译未配置）：仍然给提示，否则用户以为中文是播放器坏了
    if (st === 2) return String(s.err || '') ? { kind: 'warn', err: String(s.err), busy: !!subBusy[i] } : null
    if (st === 1) return { kind: 'running', progress: Math.max(0, Math.min(100, Number(s.progress) || 0)) }
    if (st === 3) return { kind: 'failed', err: String(s.err || '未知错误'), busy: !!subBusy[i] }
    return { kind: 'idle', busy: !!subBusy[i] }
  })
)

/** 接口响应 → 本地状态 + 播放器能力；字幕成功时才把 VTT 推进 caps.subtitles */
function applySub(i, s) {
  if (!s || typeof s !== 'object') return
  const status = Number(s.status) || 0
  subState[i] = {
    status,
    progress: Number(s.progress) || 0,
    err: String(s.err || ''),
    src: String(s.src || '')
  }
  // 只有成功才动字幕轨；失败 / 重新生成时保留已有轨道（旧版还能看，比突然没字幕强，
  // 换帖的清理交给 resetSubs 换新的能力对象，这里不动播放器）
  if (status !== 2 || !s.src) return
  const arr = capsFor(i).subtitles
  const src = String(s.src)
  // 同一个 src 不重复 push：否则每次刷新状态都会重建一次 <track>
  if (!arr.length || arr[0].src !== src) {
    arr.splice(0, arr.length, { src, label: '日本語 + 中文', lang: 'ja', default: true })
  }
}

function stopSubPoll(i) {
  const t = subTimers[i]
  if (t) {
    clearInterval(t)
    delete subTimers[i]
  }
}
function stopAllSubPolls() {
  Object.keys(subTimers).forEach((k) => stopSubPoll(Number(k)))
}

/** 轮询单拍：只读状态，失败仅累计计数，绝不碰 source / 字幕轨 */
async function pollSub(i) {
  const id = row.value && row.value.id
  if (!id) {
    stopSubPoll(i)
    return
  }
  try {
    const r = unwrap(await request({ url: '/tool/web/subtitle/' + id + '?seg=' + i, method: 'get', silent: true }))
    if (!row.value || row.value.id !== id) return // 期间切了帖子：这一拍作废
    subFails[i] = 0
    applySub(i, r)
    if (Number(r && r.status) !== 1) stopSubPoll(i)
  } catch (e) {
    if (!row.value || row.value.id !== id) return
    subFails[i] = (subFails[i] || 0) + 1
    // 连续 20 拍（约 1 分钟）拿不到状态就停：不无限打接口，也不动播放
    if (subFails[i] >= 20) {
      stopSubPoll(i)
      const cur = subState[i] || {}
      subState[i] = {
        status: 3,
        progress: Number(cur.progress) || 0,
        err: '字幕状态查询失败，请刷新页面再看',
        src: ''
      }
    }
  }
}

function startSubPoll(i) {
  if (subTimers[i]) return
  subFails[i] = 0
  subTimers[i] = setInterval(() => { void pollSub(i) }, 3000)
}

/** 进页面 / 切帖子时按段拉一次状态 */
async function loadSub(i) {
  const id = row.value && row.value.id
  if (!id) return
  try {
    const r = unwrap(await request({ url: '/tool/web/subtitle/' + id + '?seg=' + i, method: 'get', silent: true }))
    if (!row.value || row.value.id !== id) return
    applySub(i, r)
    if (Number(r && r.status) === 1) startSubPoll(i)
  } catch (e) {
    /* 接口未就绪 / 断网：保持"没有记录"这一态，播放不受影响 */
  }
}

/** 点「生成双语字幕」/「重试」 */
async function buildSub(i, force) {
  const id = row.value && row.value.id
  if (!id || subBusy[i]) return
  subBusy[i] = true
  try {
    const q = '/build?seg=' + i + (force ? '&force=1' : '')
    const r = unwrap(await request({ url: '/tool/web/subtitle/' + id + q, method: 'post', silent: true }))
    if (!row.value || row.value.id !== id) return
    applySub(i, r)
    if (Number(r && r.status) === 1) startSubPoll(i)
    else stopSubPoll(i)
  } catch (e) {
    // 失败只落本地状态：source 与字幕轨都不动，播放照旧
    subState[i] = { status: 3, progress: 0, err: '请求失败，请稍后再试', src: '' }
  } finally {
    subBusy[i] = false
  }
}

/** 卸载或换帖时清干净：定时器、能力对象、状态一起重置 */
function resetSubs() {
  stopAllSubPolls()
  subCapsMap = {}
  Object.keys(subState).forEach((k) => delete subState[k])
  Object.keys(subBusy).forEach((k) => delete subBusy[k])
  Object.keys(subFails).forEach((k) => delete subFails[k])
}

watch([() => row.value && row.value.id, () => videoUrls.value.length], ([id]) => {
  resetSubs()
  if (!id) return
  for (let i = 0; i < videoUrls.value.length; i++) void loadSub(i)
}, { immediate: true })

/** 播放源：逐段走 HLS 代理清单；capabilities 传稳定引用，字幕后到时不重建播放器 */
const playerSources = computed(() =>
  videoUrls.value.map((u, i) => hlsSource(u, { capabilities: capsFor(i) }))
)

/** 缓冲期间显示的封面：卡片封面 → 图集第一张（都没有就显示黑底） */
const coverSrc = computed(() => {
  const c = String((row.value && row.value.cover) || '')
  if (c) return c
  const sid = row.value && row.value.sourceId
  return sid ? '/web/' + sid + '/p1.jpg' : ''
})

/** 每段视频挂哪些插件：以后画质/雪碧图/标记也在这里按需加 */
const playerFeatures = computed(() =>
  videoUrls.value.map(() => [
    // 字幕插件总是挂：空列表时齿轮里给「本条还没有字幕」，生成完由 caps 的 watch 补齐
    subtitlesPlugin(),
    subtitleStylePlugin()
  ])
)

function unwrap(body) {
  if (body && typeof body === 'object' && typeof body.code === 'number') return body.data
  return body
}

async function load() {
  // 从合集卡片跳到另一条帖子时，上一条的抓取轮询必须停掉，否则它会把旧数据写回来
  if (detailPollTimer) {
    clearInterval(detailPollTimer)
    detailPollTimer = null
  }
  if (props.post) {
    row.value = props.post
    emit('loaded', props.post)
    return
  }
  if (props.postId == null) return
  loading.value = true
  error.value = ''
  row.value = null
  try {
    const data = unwrap(await request({ url: '/tool/web/post/' + props.postId, method: 'get', silent: true }))
    row.value = data && data.title ? data : null
    if (!row.value) {
      error.value = '条目不存在'
    } else {
      // 页面头部（标题/标签/日期）要用这份数据
      emit('loaded', row.value)
      downloadPercent.value = Number(row.value.downloadPercent || 0)
      ensureDetail()
      syncUserState(props.postId)
    }
  } catch (err) {
    error.value = '详情加载失败：' + ((err && err.message) || '请求失败')
  } finally {
    loading.value = false
  }
}

/**
 * 详情按需抓取：归档索引条目只有标题/日期，正文要靠浏览器渲染源站页面才拿得到。
 * 这里在打开详情时把 id 丢进 sidecar 的 P0 队列（插队头），然后轮询到内容出现为止。
 */
let detailPollTimer = null

async function ensureDetail() {
  const id = row.value && row.value.id
  if (!id) return
  const blocks = Array.isArray(row.value.blocks) ? row.value.blocks : []
  const hasText = blocks.some((b) => b && (b.type === 'text' || b.type === 'link'))
  const hasImages = blocks.some((b) => b && b.type === 'image')
  // 后台补齐只抓文字不抓图：文字有、图没有时也要补抓一次，否则这条永远看不到图
  const needImages = !hasImages && Number(row.value.imageCount) > 0
  if ((hasText && !needImages) || hasImages) return
  try {
    await request({ url: '/tool/web/prefetch', method: 'post', data: { ids: [id], priority: 'open' }, silent: true })
  } catch (err) {
    return
  }
  if (detailPollTimer) clearInterval(detailPollTimer)
  let rounds = 0
  detailPollTimer = setInterval(async () => {
    rounds += 1
    if (rounds > 12) {
      clearInterval(detailPollTimer)
      detailPollTimer = null
      return
    }
    try {
      const data = unwrap(await request({ url: '/tool/web/post/' + id, method: 'get', silent: true }))
      const has = data && Array.isArray(data.blocks) && data.blocks.length > 0
      if (has) {
        row.value = data
        clearInterval(detailPollTimer)
        detailPollTimer = null
        // 列表卡片还是占位块/待抓角标，必须让父组件就地更新那一行
        emit('loaded', data)
      }
    } catch (err) {
      /* 抓取中查询失败不做处理，下次轮询再试 */
    }
  }, 4000)
}

/**
 * 播放：源站是签名 HLS + AES-128，跨域 + 签名双重限制，浏览器不能直连。
 * 走本站代理 /api/tool/web/hls/{id}/playlist.m3u8（后端把分片/密钥也代理掉），前端交给 hls.js。
 */
/** 收藏按钮：切一下、落库、失败回滚 */
async function toggleFavHere() {
  const id = row.value && row.value.id
  if (!id || favBusy.value) return
  favBusy.value = true
  const next = !isFav.value
  isFav.value = next
  try {
    await toggleFav(id, next)
  } catch (err) {
    isFav.value = !next
  } finally {
    favBusy.value = false
  }
}

/** 打开详情即记"看过"（深链页也要记） */
async function syncUserState(id) {
  if (!id) return
  markSeen(id).catch(() => {})
  try {
    const data = unwrap(await fetchUserFlags()) || {}
    isFav.value = (data.fav || []).map(Number).includes(Number(id))
  } catch (err) {
    isFav.value = false
  }
}

/**
 * 首帧预览：源站播放器显示的是"视频第一帧"，我们之前用的是卡片封面（可能是三连图）。
 * 现在去掉 poster，让浏览器自己渲染第一帧；个别情况下会停在黑帧，
 * 这里在拿到首个数据帧后把时间点归零并重绘一次。
 */
function showFirstFrame(e) {
  const v = e && e.target
  if (!v || v.dataset.frameShown === '1') return
  v.dataset.frameShown = '1'
  try {
    // 不再强行把进度拨回 0：HLS 起播位置本来就可能不是 0，
    // 这一拨会让画面从 A 场景瞬间跳到 B 场景（用户看到的就是「闪了三帧」）。
    // 黑帧问题已经由封面层（Player 的 cover）遮住，这里只请求一次绘制。
    v.requestVideoFrameCallback && v.requestVideoFrameCallback(() => {})
  } catch (err) {
    /* 不影响播放，忽略 */
  }
}




onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('keydown', onLbKey)
  stopAllSubPolls()
  if (detailPollTimer) {
    clearInterval(detailPollTimer)
    detailPollTimer = null
  }
})

/**
 * 正文排版：严格按 blocks 顺序（源站顺序）输出文字、连续图片组成的图集、合集条目链接卡片。
 * 连续图片才并成一个瀑布流块；出现文字/链接就断开图集，后面的图片另起一块。
 * 源站的图多是 800×1200 的竖版整屏截图，不裁切 —— 靠 CSS 自适应。
 */
const layout = computed(() => {
  const blocks = (row.value && row.value.blocks) || []
  const out = []
  let gallery = null
  let lastImg = ''
  for (const b of blocks) {
    if (!b || !b.type) continue
    if (b.type === 'image' && b.url) {
      if (!gallery) {
        gallery = { type: 'images', items: [] }
        out.push(gallery)
      }
      gallery.items.push(b.url)
      lastImg = b.url
      continue
    }
    gallery = null
    if (b.type === 'text' && b.text) {
      // 弹窗里把「关键词：…」并入标签行；独立页头部标签由父组件渲染，仍保留原文
      if (!props.standalone && /^\s*关键词\s*[：:]/.test(String(b.text)) && /#[^\s#]+/.test(String(b.text))) continue
      out.push({ type: 'text', text: b.text })
      continue
    }
    if (b.type === 'link' && b.sourceId) {
      out.push({
        type: 'link',
        postId: b.postId == null ? null : Number(b.postId),
        sourceId: String(b.sourceId),
        title: b.title || '',
        cover: b.cover || lastImg || '',
        videoCount: Number(b.videoCount || 0),
        imageCount: Number(b.imageCount || 0),
        href: b.url || b.href || '',
        text: b.text || ''
      })
    }
  }
  // 合集条目的序号（第 N / 总数 条）：给「返回合集」按钮旁的定位提示用
  const links = out.filter((x) => x.type === 'link')
  links.forEach((x, i) => { x.seq = i + 1; x.total = links.length })
  return out
})

/** 合集帖里的详情帖卡片：本站有的就地打开（弹窗里压栈退层 / 整页压一条路由带上来源）；没有则去源站 */
function openLinkedPost(item) {
  const id = item && Number(item.postId)
  if (!id) return
  if (props.standalone) {
    if (String(props.postId) === String(id)) return
    // ?from= 让目标页刷新后也能回到合集；n/total 用于「第 N / 总数 条」提示
    const query = {}
    if (props.postId != null) query.from = String(props.postId)
    if (item.seq) query.n = String(item.seq)
    if (item.total) query.total = String(item.total)
    router.push({ path: '/tool/mrds/post/' + encodeURIComponent(String(id)), query })
    return
  }
  emit('open-post', { id, title: item.title || '', index: item.seq || 0, total: item.total || 0 })
}

/** 库里没收录的目标帖：把 /archives/N/ 相对路径拼成源站绝对地址 */
function linkedHref(item) {
  const href = String((item && item.href) || '')
  const base = String((row.value && row.value.url) || '') || (typeof location !== 'undefined' ? location.href : '')
  try {
    return new URL(href, base).toString()
  } catch (err) {
    return href
  }
}

watch(() => row.value && row.value.id, () => {
  tagsExpanded.value = false
  galleryExpanded.value = false
  Object.keys(textExpanded).forEach((k) => delete textExpanded[k])
})

onMounted(() => {
  loadCapabilities()
  window.addEventListener('keydown', onLbKey)
  load()
})
watch(() => [props.postId, props.post], load)
</script>

<style lang="scss" scoped>
.md { color: var(--el-text-color-primary); }
.md-state { padding: 24px 0; color: var(--el-text-color-secondary); }
.md-err { color: var(--el-color-danger); }

.md-layout { display: flex; gap: 20px; align-items: flex-start; }
.md-side { flex: 0 0 clamp(380px, 40%, 660px); position: sticky; top: 12px; display: flex; flex-direction: column; align-items: center; }
/* 左栏是 flex 列：不加 flex: none，多个播放器会被压缩到刚好塞满，永远不出滚动条 */
.md-side > * { width: 100%; flex: 0 0 auto; }
.md-main { flex: 1 1 auto; min-width: 0; }

.md-player {
  /* 不能再写 width: fit-content：没有元数据时 <video> 默认 300×169，
     整块会先缩成极小方框（实测就是这个原因）。宽度由 boxStyle 按比例算成像素。 */
  width: 100%;
  background: transparent;
}
.md-player.md-novideo { width: 100%; }
.md-player-wait { height: 120px; }
 .md-player-box { position: relative; max-width: 100%; margin: 0 auto; line-height: 0;
  border-radius: 20px; overflow: hidden;
  background: radial-gradient(120% 120% at 30% 20%, #1d2430, #0b0e13);
  /* 尺寸变化（兜底比例 → 真实比例）时平滑过渡，不硬切 */
  transition: width .32s cubic-bezier(.22, .61, .36, 1), height .32s cubic-bezier(.22, .61, .36, 1); }
.md-vseg { margin: 0 0 6px; font-size: 12px; color: var(--el-text-color-secondary); }
/* 字幕状态区：在播放器下面，不盖画面；配色沿用页面按钮/次要文字 */
.md-sub { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 6px 2px 0; font-size: 12px; color: var(--el-text-color-secondary); }
.md-sub-btn { font-size: 12px; }
.md-sub-btn:disabled { opacity: .6; cursor: default; }
.md-sub-hint { font-size: 11.5px; color: var(--el-text-color-placeholder); }
.md-sub-txt { white-space: nowrap; }
.md-sub-err { color: var(--el-color-danger); }
.md-sub-bar { flex: 0 0 96px; height: 4px; border-radius: 999px; background: var(--el-fill-color); overflow: hidden; }
.md-sub-bar i { display: block; height: 100%; border-radius: 999px; background: var(--el-color-primary); transition: width .3s ease; }
/* 圆角/裁切只在最外层 .md-player 上做一次：内层再设不同半径，
     两层之间的近黑底色就会从四角露出来（实测四个黑角） */
.md-vitem { width: 100%; border-radius: 0; overflow: visible; background: transparent; }
.md-vitem + .md-vitem { margin-top: 12px; }
/* 每段的下载按钮放在播放器下方信息条里：不盖画面、不挡控制栏 */
.md-vbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 10px; font-size: 12px; color: rgba(255,255,255,.72); }
.md-vbar-label { white-space: nowrap; }
.md-vdl { padding: 3px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,.28); background: rgba(255,255,255,.06); color: #fff; font-size: 12px; line-height: 1.5; cursor: pointer; }
.md-vdl:hover { background: rgba(255,255,255,.16); border-color: #fff; }
.md-video { width: 100%; height: 100%; display: block; object-fit: contain; background: #000; }
.md-player-body { aspect-ratio: 16 / 9; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; color: #9aa4b2; font-size: 12.5px; text-align: center; padding: 0 16px; }
.md-play { width: 56px; height: 56px; border-radius: 50%; border: 1px solid rgba(255,255,255,.28); display: flex; align-items: center; justify-content: center; color: #e8ecf2; font-size: 18px; }
.md-player-hint { line-height: 1.5; }
.md-novideo { aspect-ratio: 16 / 9; display: flex; align-items: center; justify-content: center; color: var(--el-text-color-secondary); font-size: 13px; border: 1px dashed var(--el-border-color); background: transparent; }

.md-player-box + .md-player-box { margin-top: 10px; }
.md-vbtn { padding: 3px 10px; border-radius: 999px; border: 1px solid var(--el-border-color); background: transparent; color: var(--el-text-color-regular); font-size: 12px; cursor: pointer; }
.md-vbtn.on { border-color: var(--el-color-primary); color: var(--el-color-primary); }

.md-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 10px; }
.md-btn { padding: 6px 14px; border-radius: 8px; border: 1px solid var(--el-border-color); background: transparent; color: var(--el-text-color-regular); font-size: 13px; cursor: pointer; text-decoration: none; }
.md-actions .md-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; }
.md-btn:disabled { opacity: .6; cursor: default; }
.md-btn-on { color: #ffd479; border-color: rgba(255,212,121,.6); }

.md-title { margin: 0 0 8px; font-size: 22px; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.md-tags { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.md-tag { font-size: 11.5px; padding: 2px 9px; border-radius: 999px; background: var(--el-fill-color-light); color: var(--el-text-color-regular); }
.md-tag-more { padding: 2px 9px; border-radius: 999px; border: 1px dashed var(--el-border-color); background: transparent; color: var(--el-text-color-secondary); font-size: 11.5px; line-height: 1.5; cursor: pointer; }
.md-tag-more:hover { color: var(--el-color-primary); border-color: var(--el-color-primary); }
.md-meta { margin: 8px 0 0; font-size: 12px; color: var(--el-text-color-secondary); }

.md-content { margin-top: 16px; }
.md-p { margin: 0 0 12px; line-height: 1.85; font-size: 14px; white-space: pre-wrap; word-break: break-word; }
.md-p.md-clamp { display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; margin-bottom: 6px; }
.md-text-more { display: inline-block; margin: 0 0 12px; padding: 0; border: 0; background: transparent; color: var(--el-color-primary); font-size: 12.5px; cursor: pointer; }
.md-text-more:hover { text-decoration: underline; }
.md-gallery-toggle { margin: 0; }

/* 图片墙：多列瀑布流，保持原始比例不裁切（源站图多为 800×1200 竖版） */
.md-gcell { position: relative; }
.md-gdl { position: absolute; right: 6px; bottom: 6px; width: 28px; height: 28px; display: none; place-items: center; border-radius: 50%; border: 1px solid rgba(255,255,255,.35); background: rgba(0,0,0,.62); color: #fff; font-size: 13px; cursor: pointer; }
.md-gcell:hover .md-gdl { display: grid; }
@media (hover: none), (max-width: 768px) { .md-gdl { display: grid; } }
/* ---------- 图片灯箱 ---------- */
.md-lb { position: fixed; inset: 0; z-index: 5000; display: grid; place-items: center; background: rgba(0,0,0,.88); backdrop-filter: blur(2px); }
.md-lb-img { max-width: 90vw; max-height: 88vh; object-fit: contain; transition: transform .12s ease; user-select: none; cursor: zoom-in; }
.md-lb-img.zoomed { cursor: grab; transition: none; }
.md-lb-close { position: absolute; right: 18px; top: 16px; width: 36px; height: 36px; border-radius: 50%; border: 1px solid rgba(255,255,255,.3); background: rgba(0,0,0,.5); color: #fff; font-size: 15px; cursor: pointer; }
.md-lb-count { position: absolute; left: 20px; top: 22px; color: rgba(255,255,255,.85); font-size: 13px; }
.md-lb-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 46px; height: 74px; border: 0; border-radius: 8px; background: rgba(0,0,0,.42); color: #fff; font-size: 30px; line-height: 1; cursor: pointer; }
.md-lb-nav.prev { left: 14px; }
.md-lb-nav.next { right: 14px; }
.md-lb-nav:disabled { opacity: .25; cursor: default; }
.md-lb-tools { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); display: flex; gap: 8px; align-items: center; padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,.55); color: #fff; font-size: 12.5px; }
.md-lb-tools button { border: 1px solid rgba(255,255,255,.28); background: transparent; color: #fff; border-radius: 8px; padding: 2px 10px; cursor: pointer; font-size: 12.5px; }
.md-toast { position: fixed; left: 50%; top: 18px; transform: translateX(-50%); z-index: 4000; margin: 0; padding: 8px 16px; border-radius: 999px; background: rgba(20,22,26,.9); color: #fff; font-size: 12.5px; border: 1px solid var(--el-border-color); }
.md-save { display: flex; flex-direction: column; gap: 10px; }
.md-save-form { display: flex; flex-direction: column; gap: 8px; padding: 4px 2px; }
.md-save-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
.md-save-msg { margin: 0; font-size: 12.5px; color: var(--el-color-primary); }
.md-gallery {
  /* 用 grid 而不是 CSS columns：columns 是"先填满一列再换下一列"（纵向顺序），
     grid 才是"从左到右、再换行"（横向顺序），和源站以及人的阅读习惯一致 */
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 8px;
  padding: 0 0 12px;
  align-items: start;
}
.md-gallery.is-preview { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.md-gallery-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 4px 0 8px; }
.md-gallery-title { font-size: 12.5px; font-weight: 600; color: var(--el-text-color-secondary); }
.md-gmore { position: relative; align-self: stretch; display: block; min-height: 110px; margin: 0 0 8px; padding: 0; border: 0; border-radius: 10px; overflow: hidden; background: #1b2027; cursor: pointer; line-height: 0; }
.md-gmore img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.md-gmore-mask { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; background: rgba(6,8,12,.58); color: #fff; font-size: 12px; }
.md-gmore-mask b { font-size: 20px; line-height: 1.1; }
.md-gmore-mask em { font-style: normal; font-size: 11.5px; color: rgba(255,255,255,.86); }
.md-gmore:hover .md-gmore-mask { background: rgba(6,8,12,.42); }
.md-gcell { display: block; break-inside: avoid; margin: 0 0 8px; border-radius: 10px; overflow: hidden; background: #1b2027; line-height: 0; }
.md-gcell img { width: 100%; height: auto; display: block; transition: transform .18s ease; }
.md-gcell:hover img { transform: scale(1.02); }

/* ---------- 合集帖里的详情帖卡片 ---------- */
.md-post-card { display: flex; align-items: center; gap: 10px; width: 100%; margin: 0 0 10px; padding: 8px 10px; border: 1px solid var(--el-border-color-light); border-radius: 10px; background: var(--el-fill-color-lighter); color: var(--el-text-color-primary); font: inherit; text-align: left; cursor: pointer; }
button.md-post-card:hover, a.md-post-card:hover { border-color: var(--el-color-primary); }
.md-post-card-out { text-decoration: none; }
.md-post-card-cover { flex: 0 0 64px; height: 84px; border-radius: 6px; overflow: hidden; background: var(--el-fill-color); display: grid; place-items: center; }
.md-post-card-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.md-post-card-nocover { font-size: 11.5px; color: var(--el-text-color-secondary); }
.md-post-card-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.md-post-card-title { font-size: 13.5px; font-weight: 600; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
.md-post-card-meta { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; font-size: 11.5px; color: var(--el-text-color-secondary); }
.md-post-card-play { color: var(--el-color-primary); font-weight: 600; }
.md-post-card-plain { color: var(--el-text-color-secondary); }
.md-post-card-go { flex: none; font-size: 12px; color: var(--el-color-primary); }

@media (max-width: 1100px) {
  /* 移动端顺序：标题/标签/日期 → 视频 → 正文与图集。
     之前视频块整体排在前面，多段视频时会先滚两三千像素才看到标题，很怪。 */
  .md-layout { flex-direction: column; }
  .md-main { display: contents; }
  .md-title { order: 1; }
  .md-tags { order: 2; }
  .md-meta { order: 3; }
  .md-side { order: 4; }
  .md-content { order: 5; }
  .md-side { position: static; flex: 1 1 auto; width: 100%; }
}

/* ---------- 移动端 ---------- */
@media (max-width: 768px) {
  .md { padding: 0 2px; }
  .md-layout { gap: 12px; }

  /* 竖屏下播放器占满宽度，高度自适应，别让 16:9 压得太小 */
  .md-player-box { max-height: none; border-radius: 10px; }

  .md-title { font-size: 18px; line-height: 1.42; margin: 10px 0 8px; }

  .md-tags { gap: 5px; }
  .md-tags .md-tag { font-size: 11.5px; padding: 2px 8px; }

  .md-meta { font-size: 12px; flex-wrap: wrap; gap: 6px; }

  .md-actions { gap: 6px; }
  .md-actions .md-btn { flex: 1 1 auto; justify-content: center; font-size: 12.5px; padding: 7px 10px; }

  .md-p { font-size: 14px; line-height: 1.72; }

  /* 图集：手机上两列瀑布，比 5 列挤成一条好得多 */
  .md-gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .md-gallery.is-preview { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .md-gcell { margin-bottom: 6px; }

  /* 视频切换器横向可滑，不换行 */
  
}
</style>
