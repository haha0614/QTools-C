<!--
  PersonDetailPage.vue —— 媒体库 v2 · 人物详情（原型）
  骨架与视频详情/图片查看一致：顶部 MediaShell + 面包屑/标题 + 左内容（视频/相册 tabs）+ 右 348px 信息面板。
  数据：GET /api/media/person/{id}、GET /api/media/person/{id}/videos|albums?page=&size=。
  本版只读浏览 + 头像编辑（换头像 / 恢复自动）；合并、改名、改备注仍在旧站。
-->
<template>
  <div class="media-scope person-detail">
    <div class="pd-topbar">
      <a class="back-link" href="/v2/persons?restore=1" @click.prevent="goBack">‹ 人物</a>
      <span class="crumb-sep">/</span>
      <span class="crumb-cur">{{ person ? person.name : '…' }}</span>
      <span class="tb-spacer" />
      <a class="top-btn" :href="oldHref" target="_blank" rel="noopener">在旧版打开</a>
      <button class="top-btn" type="button" @click="copyLink">复制链接</button>
    </div>

    <div v-if="loading" class="pd-state">正在读取人物资料…</div>
    <div v-else-if="notFound" class="pd-state">
      <p>找不到这位人物。<span v-if="errText" class="pd-err">（{{ errText }}）</span></p>
      <button class="state-btn" type="button" @click="goBack">回到人物列表</button>
    </div>

    <template v-else-if="person">
      <header class="pd-head section-card" :class="{ 'is-bg-editing': bgEditing }">
        <div
          ref="heroRef"
          class="pd-hero"
          :tabindex="bgEditing ? 0 : -1"
          :title="bgEditing ? '拖动调整位置，方向键微调（Shift 加速）' : ''"
          @pointerdown="onHeroDown"
          @keydown="onHeroKey"
        >
          <img
            v-if="avatarSrc"
            class="pd-hero-img"
            :src="bgSrc"
            :alt="person.name"
            :style="heroImgStyle"
            draggable="false"
            @load="onHeroImgLoad"
          />
          <span v-else class="pd-hero-fallback" :style="{ background: toneOf(person.name) }" />
          <span class="pd-hero-mask" />
          <div v-if="canWrite && avatarSrc" class="pd-hero-tools" @pointerdown.stop>
            <template v-if="!bgEditing">
              <button class="hero-btn" type="button" @click="startBgEdit">调整背景</button>
            </template>
            <template v-else>
              <span class="hero-label">缩放</span>
              <input v-model.number="bgScale" class="hero-range" type="range" min="0.5" max="3" step="0.01" />
              <span class="hero-val">{{ Math.round(bgScale * 100) }}%</span>
              <button class="hero-btn hero-btn--primary" type="button" :disabled="bgSaving" @click="saveBg">
                {{ bgSaving ? '保存中…' : '保存' }}
              </button>
              <button class="hero-btn" type="button" :disabled="bgSaving" @click="cancelBg">取消</button>
              <button v-if="hasCustomBg" class="hero-btn" type="button" :disabled="bgSaving" @click="resetBg">
                恢复自动
              </button>
            </template>
          </div>
        </div>
        <div class="pd-head-inner">
          <span class="pd-avatar" :class="{ 'is-editable': canWrite }" title="更换头像" @click="openAvatar">
            <img v-if="avatarSrc" :src="avatarSrc" :alt="person.name" />
            <span v-else class="pd-initial" :style="{ background: toneOf(person.name) }">{{ initialOf(person.name) }}</span>
            <span v-if="canWrite" class="pd-avatar-edit">换</span>
          </span>
          <div class="pd-head-main">
            <h1 class="pd-title">{{ person.name }}</h1>
            <p v-if="person.alias" class="pd-alias">{{ person.alias }}</p>
            <p class="pd-counts">
              <span>{{ person.videoCount || 0 }} 视频</span>
              <span class="dot">·</span>
              <span>{{ person.albumCount || 0 }} 相册</span>
              <span class="dot">·</span>
              <span>{{ person.photoCount || 0 }} 照片</span>
            </p>
            <p v-if="person.note" class="pd-note-line">{{ person.note }}</p>
          </div>
        </div>
      </header>

      <div class="pd-body">
        <section class="pd-main">
          <div class="pd-tabs">
            <button class="pd-tab" :class="{ 'is-active': tab === 'videos' }" type="button" @click="tab = 'videos'">
              视频 <span class="tab-n">{{ person.videoCount || 0 }}</span>
            </button>
            <button class="pd-tab" :class="{ 'is-active': tab === 'albums' }" type="button" @click="tab = 'albums'">
              相册 <span class="tab-n">{{ person.albumCount || 0 }}</span>
            </button>
          </div>

          <div v-if="tab === 'videos'" class="pd-pane">
            <div v-if="videoLoading && !videos.length" class="pd-state">正在读取视频…</div>
            <div v-else-if="videoErr" class="pd-state">
              <p>视频加载失败：{{ videoErr }}</p>
              <button class="state-btn" type="button" @click="loadVideos(true)">重试</button>
            </div>
            <div v-else-if="!videos.length" class="pd-state">这位人物名下还没有视频。</div>
            <template v-else>
              <div class="video-grid">
                <VideoCard
                  v-for="v in videos"
                  :key="v.id"
                  :video="v"
                  :studios="v.studios || []"
                  :tags="v.tags || []"
                  :persons="v.persons || []"
                  :actors="v.actors || []"
                  @open="openVideo"
                  @person="onCardPerson"
                />
              </div>
              <div v-if="videos.length < videoTotal" class="pd-more">
                <button class="state-btn" type="button" :disabled="videoLoading" @click="loadVideos(false)">
                  {{ videoLoading ? '加载中…' : `加载更多（${videos.length} / ${videoTotal}）` }}
                </button>
              </div>
            </template>
          </div>

          <div v-else class="pd-pane">
            <div v-if="albumLoading && !albums.length" class="pd-state">正在读取相册…</div>
            <div v-else-if="albumErr" class="pd-state">
              <p>相册加载失败：{{ albumErr }}</p>
              <button class="state-btn" type="button" @click="loadAlbums(true)">重试</button>
            </div>
            <div v-else-if="!albums.length" class="pd-state">这位人物名下还没有相册。</div>
            <template v-else>
              <div class="album-grid">
                <button v-for="a in albums" :key="a.id" class="album-card" type="button" :title="a.title" @click="openAlbum(a)">
                  <span class="ac-cover">
                    <img v-if="!coverBroken.has(a.id)" :src="coverUrl(a)" :alt="a.title" loading="lazy" @error="coverBroken.add(a.id)" />
                    <span v-else class="ac-fallback" :style="{ background: toneOf(a.title) }">{{ initialOf(a.title) }}</span>
                    <span class="ac-badge">{{ a.count }} 张</span>
                  </span>
                  <span class="ac-body">
                    <span class="ac-title">{{ a.title }}</span>
                    <span class="ac-meta">{{ a.dir || a.person || '未归类' }}</span>
                  </span>
                </button>
              </div>
              <div v-if="albums.length < albumTotal" class="pd-more">
                <button class="state-btn" type="button" :disabled="albumLoading" @click="loadAlbums(false)">
                  {{ albumLoading ? '加载中…' : `加载更多（${albums.length} / ${albumTotal}）` }}
                </button>
              </div>
            </template>
          </div>
        </section>

        <aside class="pd-side">
          <div class="panel-card">
            <div class="panel-head"><span>资料</span><span class="panel-hint">只读</span></div>
            <dl class="meta-grid">
              <div><dt>别名</dt><dd>{{ person.alias || '—' }}</dd></div>
              <div><dt>使用次数</dt><dd>{{ person.useCount || 0 }}</dd></div>
              <div><dt>性别</dt><dd>{{ person.gender || '—' }}</dd></div>
              <div><dt>生日</dt><dd>{{ person.birthday || '—' }}</dd></div>
            </dl>
          </div>

          <div class="panel-card">
            <div class="panel-head"><span>统计</span></div>
            <dl class="meta-grid">
              <div><dt>视频</dt><dd>{{ person.videoCount || 0 }}</dd></div>
              <div><dt>相册</dt><dd>{{ person.albumCount || 0 }}</dd></div>
              <div><dt>照片</dt><dd>{{ person.photoCount || 0 }}</dd></div>
              <div><dt>封面来源</dt><dd>{{ person.coverVideoId ? '视频帧' : avatarSrc ? '头像' : '占位' }}</dd></div>
            </dl>
          </div>

          <div class="panel-card">
            <div class="panel-head"><span>简介</span><span class="panel-hint">{{ person.note ? '' : '空' }}</span></div>
            <p v-if="person.note" class="pd-note">{{ person.note }}</p>
            <p v-else class="pd-empty">还没有简介。</p>
          </div>

          <div class="panel-card">
            <div class="panel-head"><span>操作</span></div>
            <div class="side-actions">
              <button v-if="canWrite" class="act-btn act-btn--wide" type="button" @click="openAvatar">换头像</button>
              <button
                v-if="canWrite"
                class="act-btn act-btn--wide"
                type="button"
                :disabled="!person.avatarKind"
                @click="clearAvatar"
              >
                恢复自动头像
              </button>
              <a class="act-btn act-btn--wide" :href="oldHref" target="_blank" rel="noopener">在旧版打开</a>
              <button class="act-btn act-btn--wide" type="button" @click="copyLink">复制链接</button>
            </div>
          </div>
        </aside>
      </div>
    </template>

    <PersonAvatarDialog
      :open="avatarOpen"
      :person="{ id: PERSON_ID, name: person ? person.name : '' }"
      :current="avatarCurrent"
      :busy="avatarBusy"
      @close="avatarOpen = false"
      @save="saveAvatar"
      @clear="clearAvatar"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import VideoCard from '../video/VideoCard.vue'
import PersonAvatarDialog from '../PersonAvatarDialog.vue'
import { clearPersonAvatar, clearPersonBg, setPersonAvatar, setPersonBg } from '../video/personApi'
import { serverAdjustOf } from '../personBgAdjust'
import { cropCenter, originalSrc, parseCrop } from '../personBgImage'
import {
  getEditPolicy,
  getIndex,
  getPerson,
  listPersonAlbums,
  listPersonVideos,
  thumbUrlFromRel
} from '@/composables/useMediaApi'

const route = useRoute()
const router = useRouter()

const PERSON_ID = computed(() => String(route.params.id || ''))
const PAGE_SIZE = 24

const loading = ref(true)
const notFound = ref(false)
const errText = ref('')
const person = ref(null)

const tab = ref('videos')

const videos = ref([])
const videoTotal = ref(0)
const videoPage = ref(0)
const videoLoading = ref(false)
const videoErr = ref('')

const albums = ref([])
const albumTotal = ref(0)
const albumPage = ref(0)
const albumLoading = ref(false)
const albumErr = ref('')
const coverBroken = reactive(new Set())

const oldHref = computed(() => '/media/person/' + encodeURIComponent(PERSON_ID.value))

// 头像编辑：复用旧站的 PersonAvatarDialog，写接口与人物墙一致
const canWrite = ref(false)
const avatarOpen = ref(false)
const avatarBusy = ref(false)
const avatarCurrent = computed(() => ({
  kind: (person.value && person.value.avatarKind) || '',
  ref: (person.value && person.value.avatarRef) || ''
}))

function openAvatar() {
  if (!canWrite.value) return
  avatarOpen.value = true
}
function errOf(e) {
  return (e && (e.message || e.statusText)) || '网络异常'
}
async function saveAvatar(payload) {
  if (avatarBusy.value) return
  avatarBusy.value = true
  try {
    const res = await setPersonAvatar(PERSON_ID.value, payload && payload.kind, payload && payload.ref)
    if (res && res.id) person.value = res
    avatarOpen.value = false
    ElMessage.success('头像已更新')
  } catch (e) {
    ElMessage.error('头像保存失败：' + errOf(e))
  } finally {
    avatarBusy.value = false
  }
}
async function clearAvatar() {
  if (avatarBusy.value) return
  avatarBusy.value = true
  try {
    const res = await clearPersonAvatar(PERSON_ID.value)
    if (res && res.id) person.value = res
    avatarOpen.value = false
    ElMessage.success('已恢复自动头像')
  } catch (e) {
    ElMessage.error('恢复失败：' + errOf(e))
  } finally {
    avatarBusy.value = false
  }
}
/* ---- 背景构图（hero）：服务端 bgScale/bgDx/bgDy，dx/dy 是 hero 宽高比例 ---- */
const heroRef = ref(null)
const heroW = ref(0)
const heroH = ref(0)
const natW = ref(0)
const natH = ref(0)
const bgScale = ref(1)
const bgDx = ref(0)
const bgDy = ref(0)
const bgEditing = ref(false)
const bgSaving = ref(false)
let heroObserver = null
let heroDrag = null

const hasCustomBg = computed(() => !!(person.value && serverAdjustOf(person.value)))
/** 背景用「原图」（去掉 crop= 的头像裁剪），否则小头像铺满 hero 会糊成大脸 */
const bgSrc = computed(() => originalSrc((person.value && person.value.avatarUrl) || ''))
const bgCropCenter = computed(() => {
  const p = person.value
  if (!p || p.avatarKind !== 'photo') return { x: 0.5, y: 0.5 }
  return cropCenter(parseCrop(p.avatarRef))
})

const heroImgStyle = computed(() => {
  const W = heroW.value
  const H = heroH.value
  const nw = natW.value
  const nh = natH.value
  if (!W || !H || !nw || !nh) return {}
  const bleed = 48
  const scale = Math.max(W / nw, H / nh) * bgScale.value
  const w = nw * scale + bleed
  const h = nh * scale + bleed
  const c = bgCropCenter.value
  const x = W / 2 - w * c.x + bgDx.value * W
  const y = H / 2 - h * c.y + bgDy.value * H
  return { width: w + 'px', height: h + 'px', transform: `translate(${x}px, ${y}px)` }
})

function syncBgFromPerson() {
  const a = person.value && serverAdjustOf(person.value)
  bgScale.value = a ? a.scale : 1
  bgDx.value = a ? a.dx : 0
  bgDy.value = a ? a.dy : 0
  bgEditing.value = false
}
function measureHero() {
  const el = heroRef.value
  if (!el) return
  if (el.scrollLeft) el.scrollLeft = 0
  if (el.scrollTop) el.scrollTop = 0
  heroW.value = el.clientWidth || 0
  heroH.value = el.clientHeight || 0
}
function setupHeroObserver() {
  const el = heroRef.value
  if (!el) return
  measureHero()
  if (!heroObserver && typeof ResizeObserver !== 'undefined') {
    heroObserver = new ResizeObserver(() => measureHero())
    heroObserver.observe(el)
  }
}
function onHeroImgLoad(e) {
  const img = e && e.target
  if (!img) return
  natW.value = img.naturalWidth || 0
  natH.value = img.naturalHeight || 0
}
function startBgEdit() {
  if (!canWrite.value) return
  syncBgFromPerson()
  bgEditing.value = true
}
function cancelBg() {
  bgEditing.value = false
  syncBgFromPerson()
}
async function saveBg() {
  if (bgSaving.value) return
  bgSaving.value = true
  try {
    const res = await setPersonBg(PERSON_ID.value, {
      scale: Number(bgScale.value.toFixed(3)),
      dx: Number(bgDx.value.toFixed(4)),
      dy: Number(bgDy.value.toFixed(4))
    })
    if (res && res.id) person.value = res
    bgEditing.value = false
    ElMessage.success('背景构图已保存')
  } catch (e) {
    ElMessage.error('背景保存失败：' + errOf(e))
  } finally {
    bgSaving.value = false
  }
}
async function resetBg() {
  if (bgSaving.value) return
  bgSaving.value = true
  try {
    const res = await clearPersonBg(PERSON_ID.value)
    if (res && res.id) person.value = res
    syncBgFromPerson()
    ElMessage.success('已恢复自动背景')
  } catch (e) {
    ElMessage.error('恢复失败：' + errOf(e))
  } finally {
    bgSaving.value = false
  }
}
function onHeroDown(e) {
  if (!bgEditing.value || bgSaving.value) return
  const el = heroRef.value
  if (!el) return
  heroDrag = {
    x: e.clientX,
    y: e.clientY,
    dx: bgDx.value,
    dy: bgDy.value,
    w: el.clientWidth || 1,
    h: el.clientHeight || 1
  }
  try {
    el.focus({ preventScroll: true })
  } catch (err) {
    /* 老浏览器没有 focus 选项，忽略 */
  }
  window.addEventListener('pointermove', onHeroMove)
  window.addEventListener('pointerup', onHeroUp)
}
function onHeroMove(e) {
  if (!heroDrag) return
  const nx = heroDrag.dx + (e.clientX - heroDrag.x) / heroDrag.w
  const ny = heroDrag.dy + (e.clientY - heroDrag.y) / heroDrag.h
  bgDx.value = Math.max(-2, Math.min(2, Number(nx.toFixed(4))))
  bgDy.value = Math.max(-2, Math.min(2, Number(ny.toFixed(4))))
}
function onHeroUp() {
  heroDrag = null
  window.removeEventListener('pointermove', onHeroMove)
  window.removeEventListener('pointerup', onHeroUp)
}
function onHeroKey(e) {
  if (!bgEditing.value) return
  const step = e.shiftKey ? 0.05 : 0.01
  const clamp = (v) => Math.max(-2, Math.min(2, Number(v.toFixed(4))))
  if (e.key === 'ArrowLeft') bgDx.value = clamp(bgDx.value - step)
  else if (e.key === 'ArrowRight') bgDx.value = clamp(bgDx.value + step)
  else if (e.key === 'ArrowUp') bgDy.value = clamp(bgDy.value - step)
  else if (e.key === 'ArrowDown') bgDy.value = clamp(bgDy.value + step)
  else return
  e.preventDefault()
}

async function loadPolicy() {
  try {
    const p = await getEditPolicy({ silent: true })
    canWrite.value = !!(p && p.canWrite)
  } catch (e) {
    canWrite.value = false
  }
}

// 人物视频接口只返回文件字段，人物/工作室/标签从索引补齐（索引未覆盖的条目退回本人物）
const videoMeta = ref(new Map())
async function loadIndexMeta() {
  try {
    const idx = await getIndex({ silent: true })
    const map = new Map()
    for (const v of (idx && idx.videos) || []) map.set(String(v.id), v)
    videoMeta.value = map
  } catch (e) {
    videoMeta.value = new Map()
  }
}
function enrichVideo(row) {
  const m = videoMeta.value.get(String(row.id))
  return {
    ...row,
    persons: (m && m.persons) || (person.value ? [{ id: person.value.id, name: person.value.name }] : []),
    studios: (m && m.studios) || [],
    tags: (m && m.tags) || [],
    actors: (m && m.actors) || []
  }
}

function initialOf(name) {
  const s = String(name || '').trim()
  return s ? Array.from(s)[0].toUpperCase() : '?'
}
function toneOf(name) {
  let h = 0
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) % 360
  return `linear-gradient(135deg, hsl(${h} 36% 34%), hsl(${(h + 40) % 360} 40% 24%))`
}
const avatarSrc = computed(() => (person.value && person.value.avatarUrl) || '')

function normalizePage(res) {
  if (!res) return { rows: [], total: 0 }
  const rows = Array.isArray(res.rows) ? res.rows : Array.isArray(res.list) ? res.list : []
  const total = Number(res.total)
  return { rows, total: Number.isFinite(total) ? total : rows.length }
}
function sizeText(bytes) {
  const n = Number(bytes) || 0
  if (!n) return '—'
  if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB'
  if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB'
  if (n >= 1024) return Math.round(n / 1024) + ' KB'
  return n + ' B'
}
function coverUrl(a) {
  return a && a.cover ? thumbUrlFromRel(a.cover) : ''
}

async function loadPerson() {
  loading.value = true
  notFound.value = false
  errText.value = ''
  try {
    person.value = await getPerson(PERSON_ID.value, { silent: false })
    if (!person.value || !person.value.id) notFound.value = true
    syncBgFromPerson()
    nextTick(setupHeroObserver)
  } catch (e) {
    notFound.value = true
    errText.value = (e && (e.message || e.statusText)) || '网络异常'
  } finally {
    loading.value = false
  }
}

async function loadVideos(reset) {
  if (reset) {
    videos.value = []
    videoTotal.value = 0
    videoPage.value = 0
    videoErr.value = ''
  }
  videoLoading.value = true
  try {
    const res = await listPersonVideos(PERSON_ID.value, { page: videoPage.value + 1, size: PAGE_SIZE }, { silent: true })
    const page = normalizePage(res)
    videos.value = videos.value.concat(page.rows.map(enrichVideo))
    videoTotal.value = page.total
    videoPage.value += 1
  } catch (e) {
    videoErr.value = (e && (e.message || e.statusText)) || '网络异常'
  } finally {
    videoLoading.value = false
  }
}

async function loadAlbums(reset) {
  if (reset) {
    albums.value = []
    albumTotal.value = 0
    albumPage.value = 0
    albumErr.value = ''
  }
  albumLoading.value = true
  try {
    const res = await listPersonAlbums(PERSON_ID.value, { page: albumPage.value + 1, size: PAGE_SIZE }, { silent: true })
    const page = normalizePage(res)
    albums.value = albums.value.concat(page.rows)
    albumTotal.value = page.total
    albumPage.value += 1
  } catch (e) {
    albumErr.value = (e && (e.message || e.statusText)) || '网络异常'
  } finally {
    albumLoading.value = false
  }
}

function openVideo(video) {
  router.push('/v2/videos/' + video.id)
}
function onCardPerson(personId) {
  router.push('/v2/persons/' + personId)
}
function openAlbum(a) {
  router.push('/v2/photos/' + a.id)
}
function goBack() {
  router.push('/v2/persons?restore=1')
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(location.href)
  } catch (e) {
    /* 忽略无剪贴板权限 */
  }
}

watch(PERSON_ID, async (id) => {
  if (!id) return
  avatarOpen.value = false
  videos.value = []
  albums.value = []
  videoPage.value = 0
  albumPage.value = 0
  await loadPerson()
  await loadVideos(true)
})

// 相册按需加载：点开 tab 才请求，避免详情页首屏多打一次分页接口
watch(tab, (v) => {
  if (v === 'albums' && !albums.value.length && !albumLoading.value) loadAlbums(true)
})

onMounted(async () => {
  await Promise.all([loadPerson(), loadIndexMeta(), loadPolicy()])
  await loadVideos(true)
})

onBeforeUnmount(() => {
  if (heroObserver) {
    heroObserver.disconnect()
    heroObserver = null
  }
  onHeroUp()
})
</script>

<style scoped lang="scss">

.person-detail {
  width: 100%;
  height: 100%;
  overflow-y: auto;
  padding: 0 var(--m-space-4) var(--m-space-6);
  max-width: var(--m-layout-max);
  margin: 0 auto;
  box-sizing: border-box;
}

.pd-topbar {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  padding: var(--m-space-3) 0 var(--m-space-3);
  font-size: 12.5px;
}
.back-link {
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-md);
  color: var(--fg);
  text-decoration: none;
  background: var(--bg-2);
}
.back-link:hover {
  border-color: var(--accent);
}
.crumb-sep {
  color: var(--fg-dim);
}
.crumb-cur {
  color: var(--fg-dim);
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tb-spacer {
  flex: 1;
}
.top-btn {
  height: 28px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  font-size: 12px;
  cursor: pointer;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
}

.section-card {
  border: 1px solid var(--line);
  border-radius: var(--m-radius-md);
  background: var(--bg-2);
  padding: var(--m-space-3) var(--m-space-4);
}
.pd-head {
  position: relative;
  display: block;
  min-height: 208px;
  margin-bottom: var(--m-space-3);
  padding: var(--m-space-4);
  overflow: clip;
  isolation: isolate;
}
.pd-hero {
  position: absolute;
  inset: 0;
  overflow: clip;
  background: var(--bg-3);
  touch-action: none;
}
.pd-head.is-bg-editing .pd-hero {
  cursor: grab;
}
.pd-head.is-bg-editing .pd-hero:active {
  cursor: grabbing;
}
.pd-hero-img {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  object-fit: cover;
  transform-origin: 0 0;
  filter: blur(14px) saturate(1.08) brightness(0.92);
  pointer-events: none;
  user-select: none;
  will-change: transform;
}
.pd-hero-fallback {
  position: absolute;
  inset: 0;
  display: block;
}
.pd-hero-mask {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    linear-gradient(90deg, rgba(8, 10, 14, 0.94) 0%, rgba(8, 10, 14, 0.74) 46%, rgba(8, 10, 14, 0.3) 100%),
    linear-gradient(0deg, rgba(8, 10, 14, 0.88), rgba(8, 10, 14, 0.12) 62%);
}
.pd-hero-tools {
  position: absolute;
  top: var(--m-space-3);
  right: var(--m-space-3);
  z-index: 3;
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  padding: 6px var(--m-space-2) 6px var(--m-space-3);
  border-radius: var(--m-radius-pill);
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(8, 10, 14, 0.64);
  backdrop-filter: blur(8px);
}
.hero-btn {
  height: 26px;
  padding: 0 var(--m-space-3);
  border-radius: var(--m-radius-pill);
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.06);
  color: #e8ecf3;
  font-size: 12px;
  cursor: pointer;
}
.hero-btn:hover:not(:disabled) {
  border-color: rgba(255, 255, 255, 0.34);
}
.hero-btn--primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.hero-btn:disabled {
  opacity: 0.6;
  cursor: default;
}
.hero-label,
.hero-val {
  color: #d7dbe2;
  font-size: 11.5px;
}
.hero-val {
  min-width: 38px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.hero-range {
  width: 108px;
  accent-color: var(--accent);
}
.pd-head.is-bg-editing .pd-head-inner {
  pointer-events: none;
}
.pd-head-inner {
  position: relative;
  z-index: 2;
  display: flex;
  gap: var(--m-space-4);
  align-items: flex-end;
  min-height: 168px;
}
.pd-head .pd-title {
  color: #fff;
  text-shadow: 0 1px 12px rgba(0, 0, 0, 0.5);
}
.pd-head .pd-alias,
.pd-head .pd-counts,
.pd-head .pd-note-line {
  color: rgba(255, 255, 255, 0.78);
}
.pd-avatar {
  width: 88px;
  height: 88px;
  flex: 0 0 88px;
  border-radius: var(--m-radius-sm);
  overflow: hidden;
  background: var(--bg-3);
  border: 1px solid var(--line);
  position: relative;
}
.pd-avatar.is-editable {
  cursor: pointer;
}
.pd-avatar.is-editable:hover {
  border-color: var(--accent);
}
.pd-avatar-edit {
  position: absolute;
  right: 4px;
  bottom: 4px;
  height: 20px;
  min-width: 20px;
  padding: 0 var(--m-space-2);
  border-radius: var(--m-radius-sm);
  background: rgba(10, 12, 16, 0.72);
  color: #fff;
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(6px);
}
.pd-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.pd-initial {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 34px;
  font-weight: 600;
}
.pd-head-main {
  min-width: 0;
  flex: 1;
}
.pd-title {
  margin: 2px 0 2px;
  font-size: 24px;
  line-height: 1.2;
  font-weight: 700;
}
.pd-alias {
  margin: 0 0 var(--m-space-1);
  color: var(--fg-dim);
  font-size: 13px;
}
.pd-counts {
  margin: var(--m-space-2) 0 0;
  color: var(--fg-dim);
  font-size: 12.5px;
}
.pd-counts .dot {
  margin: 0 var(--m-space-2);
}
.pd-note-line {
  margin: var(--m-space-2) 0 0;
  color: var(--fg-dim);
  font-size: 12.5px;
  line-height: 1.6;
  max-height: 40px;
  overflow: hidden;
}

.pd-body {
  display: flex;
  gap: var(--m-space-3);
  align-items: flex-start;
}
.pd-main {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-md);
  background: var(--bg-2);
  padding: 0 var(--m-space-3) var(--m-space-3);
}
.pd-tabs {
  display: flex;
  gap: var(--m-space-1);
  border-bottom: 1px solid var(--line);
  margin: 0 calc(-1 * var(--m-space-4)) var(--m-space-3);
  padding: 0 var(--m-space-3);
}
.pd-tab {
  height: 40px;
  padding: 0 var(--m-space-3);
  border: 0;
  background: none;
  color: var(--fg-dim);
  font-size: 13px;
  cursor: pointer;
  border-bottom: 2px solid transparent;
}
.pd-tab.is-active {
  color: var(--fg);
  border-bottom-color: var(--accent);
}
.tab-n {
  margin-left: var(--m-space-1);
  color: var(--fg-dim);
  font-size: 11.5px;
}
.pd-pane {
  min-height: 240px;
}
.pd-state {
  padding: var(--m-space-8) 0;
  text-align: center;
  color: var(--fg-dim);
  font-size: 13px;
}
.pd-err {
  font-size: 12px;
}
.state-btn {
  margin-top: var(--m-space-3);
  height: 30px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-3);
  color: var(--fg);
  cursor: pointer;
}
.state-btn:disabled {
  opacity: 0.5;
  cursor: default;
}
.pd-more {
  display: flex;
  justify-content: center;
  padding: var(--m-space-3) 0 var(--m-space-1);
}

.video-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
  gap: var(--m-space-3);
  padding-top: var(--m-space-1);
}
.video-grid :deep([data-testid='card-tag-none']) {
  display: none;
}
.album-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(186px, 1fr));
  gap: var(--m-space-3);
  padding-top: var(--m-space-1);
}
.album-card {
  display: flex;
  flex-direction: column;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-md);
  background: var(--bg-2);
  color: var(--fg);
  cursor: pointer;
  overflow: hidden;
  text-align: left;
}
.album-card:hover {
  border-color: var(--accent);
}
.ac-cover {
  position: relative;
  display: block;
  aspect-ratio: 4 / 5;
  background: var(--bg-3);
  overflow: hidden;
}
.ac-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.ac-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 30px;
  font-weight: 600;
}
.ac-badge {
  position: absolute;
  left: 8px;
  bottom: 8px;
  padding: 2px var(--m-space-2);
  border-radius: var(--m-radius-xs);
  background: rgba(0, 0, 0, 0.66);
  color: #fff;
  font-size: 11px;
}
.ac-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: var(--m-space-2) var(--m-space-3) var(--m-space-3);
}
.ac-title {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ac-meta {
  font-size: 11.5px;
  color: var(--fg-dim);
}

.pd-side {
  width: var(--m-layout-panel);
  flex: 0 0 var(--m-layout-panel);
  display: flex;
  flex-direction: column;
  gap: var(--m-space-3);
  position: sticky;
  top: 12px;
}
.panel-card {
  border: 1px solid var(--line);
  border-radius: var(--m-radius-md);
  background: var(--bg-2);
  padding: var(--m-space-3) var(--m-space-3) var(--m-space-3);
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: var(--m-space-2);
  border-bottom: 1px solid var(--line);
  font-size: 13px;
  font-weight: 600;
}
.panel-hint {
  color: var(--fg-dim);
  font-size: 11.5px;
  font-weight: 400;
}
.meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--m-space-3) var(--m-space-4);
  margin: var(--m-space-3) 0 0;
}
.meta-grid dt {
  color: var(--fg-dim);
  font-size: 11.5px;
}
.meta-grid dd {
  margin: 2px 0 0;
  font-size: 13px;
  word-break: break-word;
}
.pd-note {
  margin: var(--m-space-3) 0 0;
  color: var(--fg);
  font-size: 12.5px;
  line-height: 1.7;
  white-space: pre-wrap;
}
.pd-empty {
  margin: var(--m-space-3) 0 0;
  color: var(--fg-dim);
  font-size: 12.5px;
}
.side-actions {
  display: flex;
  flex-direction: column;
  gap: var(--m-space-2);
  margin-top: var(--m-space-3);
}
.act-btn {
  height: 30px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-3);
  color: var(--fg);
  font-size: 12.5px;
  cursor: pointer;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.act-btn--wide {
  width: 100%;
}

@media (max-width: 1099px) {
  .pd-body {
    flex-direction: column;
  }
  .pd-side {
    width: 100%;
    flex: none;
    position: static;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  }
}
</style>
