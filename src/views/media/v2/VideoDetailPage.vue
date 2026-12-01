<!--
  VideoDetailPage.vue —— 媒体库 v2 · 视频详情（原型）
  布局参考 Stash：左侧播放器 + 右侧 1/3 可折叠信息面板（tabs），上方标题与元信息；
  视觉沿用本站：mediaTheme 变量 + 现站播放器内核（Player.vue），不改播放协议。
  数据仍走 GET /api/media/index（与列表页同一份索引），不引入新接口。
-->
<template>
  <div class="media-scope detail-page">
    <div class="detail-wrap">
      <!-- 顶部：返回 + 布局原型标记 -->
      <div class="detail-top">
        <RouterLink class="back-link" to="/v2?restore=1">
          <el-icon :size="13"><ArrowLeft /></el-icon>
          视频库
        </RouterLink>
        <span class="crumb-sep">/</span>
        <span class="crumb">{{ video ? video.folder : '—' }}</span>
        <span class="top-spacer" />
        <span class="proto-tag" title="这是 v2 布局原型，数据来自现有接口">布局原型</span>
        <button class="top-btn" type="button" title="复制本页链接" @click="copyLink">复制链接</button>
      </div>

      <div v-if="loading" class="detail-state">正在读取视频信息…</div>

      <div v-else-if="!video" class="detail-state">
        <p>找不到这条视频（id：{{ videoId }}）。</p>
        <RouterLink class="back-btn" to="/v2">回到视频库</RouterLink>
      </div>

      <template v-else>
        <!-- 标题区 -->
        <header class="detail-head">
          <h1 class="detail-title" :title="video.title">{{ video.title }}</h1>
          <div class="detail-meta">
            <span>目录 {{ video.folder || '—' }}</span>
            <span>时长 {{ durText(video.dur) }}</span>
            <span>分辨率 {{ video.w && video.h ? video.w + '×' + video.h : '未知' }} {{ resText(video.w, video.h) }}</span>
            <span>体积 {{ sizeText(video.size) }}</span>
            <span>编码 {{ video.vcodec || '未知' }}</span>
            <span v-if="video.sub">字幕 有</span>
          </div>
          <p v-if="video.browserOk === false" class="detail-warn">该片为 HEVC/异常编码，浏览器可能无法播放</p>
        </header>

        <!-- 主体：播放器 + 右侧信息面板 -->
        <div class="detail-main">
          <div class="player-col">
            <section class="section-card">
              <header class="section-head">
                <h3>播放</h3>
                <span class="section-sub">{{ durText(video.dur) }} · {{ resText(video.w, video.h) }} · {{ video.vcodec || '—' }}</span>
              </header>
              <div class="player-stage">
                <div class="player-frame" :style="frameStyle">
                  <Player
                    v-if="source"
                    ref="playerRef"
                    :source="source"
                    :features="features"
                    :cover="coverUrl"
                    :nav="false"
                    @loadedmetadata="onPlayerMeta"
                    @ended="onEnded"
                  />
                </div>
              </div>
            </section>

            <section class="section-card action-card">
              <div class="action-bar">
                <button
                  class="act-btn"
                  :class="{ 'is-on': fav }"
                  type="button"
                  :disabled="favBusy"
                  @click="toggleFav"
                >
                  {{ fav ? '★ 已收藏' : '☆ 收藏' }}
                </button>
                <button class="act-btn" type="button" @click="openPlaylistPicker">＋ 加入播放列表</button>
                <button
                  class="act-btn"
                  :class="{ 'is-on': editing }"
                  type="button"
                  :disabled="!canWrite"
                  :title="canWrite ? '编辑评分 / 标签 / 备注' : '当前站端为只读（edit-policy）'"
                  @click="toggleEdit"
                >
                  {{ editing ? '结束编辑' : '编辑信息' }}
                </button>
                <span class="action-sep" />
                <button class="act-btn" type="button" :disabled="!hasPrev" title="播放队列上一条" @click="goQueue(-1)">
                  ‹ 上一条
                </button>
                <button class="act-btn" type="button" :disabled="!hasNext" title="播放队列下一条" @click="goQueue(1)">
                  下一条 ›
                </button>
                <button
                  v-if="resumeAt > 1 && !resumeDismissed"
                  class="act-btn resume-chip"
                  type="button"
                  title="从上次看到的位置继续；点右侧「从头」清除续播点"
                  @click="restartFromHead"
                >
                  续播 {{ durText(resumeAt) }} · 从头
                </button>
                <button
                  v-if="queue.ids.length"
                  class="act-btn queue-chip"
                  type="button"
                  title="打开播放队列"
                  @click="openQueue"
                >
                  队列 {{ queueIndex + 1 }} / {{ queue.ids.length }}
                </button>
                <span class="action-spacer" />
                <span v-if="canWrite" class="kbd-hint">评分 / 标签 / 备注可在右栏改 · 空格播放、←/→ 快进退、A/B 循环（? 帮助）</span>
                <span v-else class="kbd-hint">站端只读：评分 / 标签 / 备注不可改</span>
              </div>
            </section>
          </div>

          <!-- 右侧信息面板（1/3） -->
          <aside v-show="sideOpen" class="detail-side" aria-label="视频信息">
            <div class="side-tabs" role="tablist">
              <button
                v-for="t in TABS"
                :key="t.key"
                class="side-tab"
                :class="{ 'is-active': tab === t.key }"
                type="button"
                role="tab"
                :aria-selected="tab === t.key"
                @click="tab = t.key"
              >
                {{ t.label }}<span v-if="t.count != null" class="tab-count">{{ t.count }}</span>
              </button>
              <button class="side-close" type="button" title="收起信息栏" @click="sideOpen = false">»</button>
            </div>

            <div class="side-body">
              <!-- 详情 -->
              <template v-if="tab === 'detail'">
                <section class="panel-card">
                  <header class="panel-head">
                    <h4>基础信息</h4>
                    <span class="panel-sub">{{ ratingLabel }}</span>
                  </header>
                  <dl class="meta-grid">
                    <div><dt>目录</dt><dd>{{ video.folder || '—' }}</dd></div>
                    <div><dt>时长</dt><dd>{{ durText(video.dur) }}</dd></div>
                    <div><dt>分辨率</dt><dd>{{ video.w && video.h ? video.w + '×' + video.h : '未知' }}</dd></div>
                    <div><dt>编码</dt><dd>{{ video.vcodec || '未知' }}{{ video.fps ? ' · ' + video.fps + 'fps' : '' }}</dd></div>
                    <div><dt>体积</dt><dd>{{ sizeText(video.size) }}</dd></div>
                    <div><dt>分级</dt><dd>{{ ratingLabel }}</dd></div>
                    <div><dt>字幕</dt><dd>{{ video.sub ? '有' : '无' }}</dd></div>
                    <div><dt>收藏</dt><dd>{{ fav ? '已收藏' : '未收藏' }}</dd></div>
                  </dl>
                </section>

                <section class="panel-card">
                  <header class="panel-head">
                    <h4>人物 <span class="sec-count">{{ personList.length }}</span></h4>
                    <span class="panel-sub">点名字进人物页</span>
                  </header>
                  <div v-if="personList.length" class="chip-row">
                    <button
                      v-for="p in personList"
                      :key="p.id || p.name"
                      class="p-chip is-link"
                      type="button"
                      :title="p.id ? '查看人物：' + p.name : p.name"
                      @click="openPerson(p)"
                    >
                      {{ p.name }}<i v-if="p.role" class="p-role">{{ p.role }}</i>
                    </button>
                  </div>
                  <p v-else class="muted">未收录人物。</p>
                </section>

                <section class="panel-card">
                  <header class="panel-head">
                    <h4>工作室 <span class="sec-count">{{ studioList.length }}</span></h4>
                    <span class="panel-sub">点名字筛视频库</span>
                  </header>
                  <div v-if="studioList.length" class="chip-row">
                    <button
                      v-for="s in studioList"
                      :key="s"
                      class="p-chip is-link"
                      type="button"
                      :title="'在视频库里筛工作室：' + s"
                      @click="openStudio(s)"
                    >
                      {{ s }}
                    </button>
                  </div>
                  <p v-else class="muted">未收录工作室。</p>
                </section>

                <section class="panel-card">
                  <header class="panel-head">
                    <h4>标签 <span class="sec-count">{{ tagList.length }}</span></h4>
                    <span v-if="editing" class="panel-sub">编辑中</span>
                    <span v-else class="panel-sub">点标签筛视频库</span>
                  </header>

                  <template v-if="!editing">
                    <div v-if="tagList.length" class="chip-row">
                      <button
                        v-for="t in tagList"
                        :key="t"
                        class="p-chip is-link"
                        type="button"
                        :title="'在视频库里筛标签：' + t"
                        @click="openTag(t)"
                      >
                        {{ t }}
                      </button>
                    </div>
                    <p v-else class="muted">
                      还没有标签。
                      <button v-if="canWrite" class="link-btn" type="button" @click="startEdit">去添加</button>
                    </p>
                  </template>

                  <div v-else class="tag-picker">
                    <label
                      v-for="t in allTags"
                      :key="t.id"
                      class="tag-opt"
                      :class="{ 'is-on': editTagIds.includes(t.id) }"
                    >
                      <input
                        type="checkbox"
                        :checked="editTagIds.includes(t.id)"
                        @change="toggleEditTag(t.id)"
                      />
                      {{ t.name }}
                    </label>
                    <p v-if="!allTags.length" class="muted">标签库还没加载出来。</p>
                  </div>
                </section>

                <section class="panel-card">
                  <header class="panel-head">
                    <h4>评分</h4>
                    <span class="panel-sub">{{ rating > 0 ? rating + ' / 100' : '未评分' }}</span>
                  </header>
                  <div class="stars" :class="{ 'is-readonly': !canWrite }">
                    <button
                      v-for="n in 5"
                      :key="n"
                      class="star"
                      :class="{ 'is-on': n <= starCount }"
                      type="button"
                      :disabled="!canWrite || ratingSaving"
                      :title="canWrite ? '设为 ' + n * 20 + ' 分' : '当前站端为只读'"
                      @click="setRating(n)"
                    >
                      ★
                    </button>
                    <span class="star-text">{{ rating > 0 ? rating + ' / 100' : '未评分' }}</span>
                    <button
                      v-if="canWrite && rating > 0"
                      class="star-clear"
                      type="button"
                      :disabled="ratingSaving"
                      @click="clearRating"
                    >
                      清除
                    </button>
                  </div>
                </section>

                <section class="panel-card">
                  <header class="panel-head">
                    <h4>备注</h4>
                    <span class="panel-sub">{{ synopsis ? '已有' : '空' }}</span>
                  </header>
                  <p v-if="synopsis && !editing" class="synopsis">{{ synopsis }}</p>
                  <p v-else-if="!editing" class="muted">
                    还没有备注。
                    <button v-if="canWrite" class="link-btn" type="button" @click="startEdit">写一条</button>
                  </p>
                  <textarea
                    v-else
                    v-model="editSynopsis"
                    class="edit-textarea"
                    rows="5"
                    maxlength="4000"
                    placeholder="写点备注 / 剧情梗概…"
                  />
                </section>

                <div v-if="editing" class="edit-savebar">
                  <button class="act-btn" type="button" :disabled="saving" @click="saveEdit">
                    {{ saving ? '保存中…' : '保存修改' }}
                  </button>
                  <button class="act-btn" type="button" :disabled="saving" @click="cancelEdit">取消</button>
                </div>
              </template>

              <!-- 队列 -->
              <template v-else-if="tab === 'queue'">
                <section class="panel-card queue-card">
                  <header class="panel-head">
                    <h4>播放队列</h4>
                    <span class="panel-sub">{{ queue.ids.length ? queueIndex + 1 + ' / ' + queue.ids.length : '无队列' }}</span>
                  </header>
                  <div v-if="queueItems.length" ref="queueListRef" class="queue-list">
                    <button
                      v-for="q in queueItems"
                      :key="q.id"
                      class="queue-row"
                      :class="{ 'is-active': q.active }"
                      type="button"
                      @click="jumpToQueue(q.id)"
                    >
                      <span class="q-no">{{ q.no }}</span>
                      <span class="q-thumb" :style="q.poster ? { backgroundImage: 'url(' + api.videoThumbUrl(q.id, q.poster) + ')' } : {}" />
                      <span class="q-main">
                        <span class="q-title">{{ q.title }}</span>
                        <span class="q-sub">{{ durText(q.dur) }}</span>
                      </span>
                      <span v-if="q.active" class="q-cur">播放中</span>
                    </button>
                  </div>
                  <p v-else class="queue-empty">这条是直接打开的链接，没有播放队列；回视频库点开任意一条就会带上队列。</p>
                  <p v-if="queueItems.length" class="queue-hint">队列来自视频库当前的筛选与排序；换条件后回列表再点开就会更新。</p>
                </section>
              </template>

              <!-- 标记 -->
              <template v-else-if="tab === 'markers'">
                <div class="marker-tools">
                  <button
                    class="act-btn"
                    type="button"
                    :disabled="!canWrite || markerSaving"
                    :title="canWrite ? '把当前播放位置记成一个标记' : '当前站端为只读'"
                    @click="addMarkerAtCurrent"
                  >
                    {{ markerSaving ? '添加中…' : '＋ 在当前时间加标记' }}
                  </button>
                  <span class="kbd-hint">点标记可跳转</span>
                </div>
                <div v-if="markers.length" class="marker-list">
                  <button
                    v-for="m in markers"
                    :key="m.id || m.pos"
                    class="marker-row"
                    type="button"
                    :title="'跳转到 ' + markerTime(m.pos)"
                    @click="seekTo(m.pos)"
                  >
                    <span class="marker-pos">{{ markerTime(m.pos) }}</span>
                    <span class="marker-label">{{ m.label || '未命名标记' }}</span>
                  </button>
                </div>
                <div v-else class="empty-panel">
                  <p class="empty-title">还没有标记</p>
                  <p class="empty-sub">播放到想记的位置，点上面的「＋ 在当前时间加标记」。</p>
                </div>
              </template>

              <!-- 文件 -->
              <template v-else-if="tab === 'file'">
                <dl class="meta-grid">
                  <div class="full"><dt>相对路径</dt><dd class="mono">{{ video.rel || '—' }}</dd></div>
                  <div><dt>体积</dt><dd>{{ sizeText(video.size) }}</dd></div>
                  <div><dt>内容哈希</dt><dd class="mono">{{ video.contentHash || '—' }}</dd></div>
                  <div><dt>封面</dt><dd class="mono">{{ video.poster || '—' }}</dd></div>
                  <div><dt>雪碧图</dt><dd>{{ video.hasSprite ? '有' : '无' }}</dd></div>
                  <div><dt>浏览器可播</dt><dd>{{ video.browserOk === false ? '否' : '是' }}</dd></div>
                </dl>
                <div class="panel-sec file-actions">
                  <button class="act-btn act-btn--wide" type="button" @click="copyRel">复制相对路径</button>
                  <a class="act-btn act-btn--wide" href="/admin-ui/" target="_blank" rel="noopener">
                    去管理后台（重扫 / 重建缩略图）
                  </a>
                  <p class="muted">重扫与缩略图重建会改磁盘文件，仍放在管理后台，不在站端直接做。</p>
                </div>
              </template>

              <!-- 历史 -->
              <template v-else>
                <section class="panel-card">
                  <header class="panel-head">
                    <h4>观看记录</h4>
                    <span class="panel-sub">{{ history.length ? history.length + ' 条' : '' }}</span>
                  </header>
                  <p v-if="historyLoading" class="muted">正在读取…</p>
                  <p v-else-if="!history.length" class="muted">还没有观看记录。播过的视频会出现在这里。</p>
                  <div v-else class="history-list">
                    <button
                      v-for="h in history"
                      :key="h.id"
                      class="history-row"
                      :class="{ 'is-active': String(h.id) === videoId }"
                      type="button"
                      :title="h.title"
                      @click="openHistory(h)"
                    >
                      <img class="h-thumb" :src="videoThumbUrl(h.id, h.thumb)" :alt="h.title" loading="lazy" />
                      <span class="h-main">
                        <span class="h-title">{{ h.title }}</span>
                        <span class="h-sub">{{ progressText(h) }}<template v-if="h.t"> · {{ timeAgo(h.t) }}</template></span>
                      </span>
                      <span v-if="String(h.id) === videoId" class="h-cur">当前</span>
                    </button>
                  </div>
                </section>
              </template>
            </div>
          </aside>

          <button v-if="!sideOpen" class="side-open" type="button" title="展开信息栏" @click="sideOpen = true">
            ‹ 信息
          </button>
        </div>
      </template>

      <el-dialog v-model="plOpen" title="加入播放列表" width="380px" append-to-body align-center>
        <div class="pl-pick-list">
          <button
            v-for="p in playlists"
            :key="p.id"
            class="pl-pick"
            type="button"
            :disabled="plBusy"
            @click="addToPlaylist(p)"
          >
            <span class="pl-name">{{ p.name }}</span>
            <span class="pl-count">{{ p.count != null ? p.count + ' 条' : '' }}</span>
          </button>
          <p v-if="!playlists.length" class="muted">还没有播放列表，先在下面建一个。</p>
        </div>
        <div class="pl-new">
          <input
            v-model="newPlaylistName"
            class="pl-input"
            type="text"
            maxlength="40"
            placeholder="新建播放列表名称"
            @keyup.enter="createAndAdd"
          />
          <button
            class="act-btn"
            type="button"
            :disabled="!newPlaylistName.trim() || plBusy"
            @click="createAndAdd"
          >
            {{ plBusy ? '处理中…' : '新建并加入' }}
          </button>
        </div>
      </el-dialog>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowLeft } from '@element-plus/icons-vue'
import Player from '@/components/player/Player.vue'
import { mediaStreamSource } from '@/components/player/sources/mediaStream'
import { fileSource } from '@/components/player/sources/hls'
import { mediaCapabilities, mediaPlayPlan } from '@/views/media/video/playerBridge'
import { mediaPlugins } from '@/views/media/video/playerBridgePlugins'
import { frameStepPlugin } from '@/components/player/plugins/frameStep'
import { hotkeysPlugin } from '@/components/player/plugins/hotkeys'
import { abLoopPlugin } from '@/components/player/plugins/abLoop'
import { subtitleStylePlugin } from '@/components/player/plugins/subtitleStyle'
import { gainPlugin } from '@/components/player/plugins/gain'
import {
  addFav,
  addPlaylistVideos,
  addRecent,
  createPlaylist,
  delFav,
  getEditPolicy,
  getIndex,
  getVideo,
  getVideoMeta,
  getVideoSynopsis,
  getUser,
  listPlaylists,
  listRecent,
  listTags,
  saveVideoMeta,
  saveVideoSynopsis,
  useMediaApi,
  videoThumbUrl
} from '@/composables/useMediaApi'

const route = useRoute()
const router = useRouter()
const api = useMediaApi()

const videoId = computed(() => String((route.params && route.params.id) || ''))
const loading = ref(true)
const video = ref(null)
const ratingLabels = ref({})
const sideOpen = ref(typeof window === 'undefined' ? true : window.innerWidth >= 1100)
const queueListRef = ref(null)
const tab = ref('detail')
const fav = ref(false)
const favBusy = ref(false)
const rating = ref(0)
const metaTags = ref([])
const metaTagIds = ref([])
const markers = ref([])
const synopsis = ref('')
const playerRef = ref(null)

/* ------------------------------------------------------------
   续播 / 队列 / 画质
   口径与旧站保持一致，键名直接复用，切换 /v2 与 /media 进度互通：
     localStorage['ms.pos.<videoId>'] = 秒（整数）
     localStorage['ms.q']             = 画质档 orig/720/480/360
   ------------------------------------------------------------ */
const POS_PREFIX = 'ms.pos.'
const QUALITY_KEY = 'ms.q'
const RECENT_KEY = 'ms.recent'
const QUALITY_VALUES = ['orig', '720', '480', '360']
const QUALITY_LABELS = { orig: '原画', 720: '720p', 480: '480p', 360: '360p' }

const quality = ref(readQuality())
const resumeAt = ref(0)
const switchAt = ref(0)
const resumeAfterSwitch = ref(false)
const resumeDismissed = ref(false)
const saveId = ref('')
const queue = ref({ ids: [], at: 0 })
const indexById = ref({})
let posTimer = 0

function readQuality() {
  try {
    const q = localStorage.getItem(QUALITY_KEY)
    return QUALITY_VALUES.includes(q) ? q : 'orig'
  } catch (e) {
    return 'orig'
  }
}

function readPos(id) {
  try {
    const n = parseFloat(localStorage.getItem(POS_PREFIX + id))
    return isFinite(n) && n > 1 ? n : 0
  } catch (e) {
    return 0
  }
}

function writePos(sec) {
  const id = saveId.value
  if (!id) return
  try {
    localStorage.setItem(POS_PREFIX + id, String(Math.max(0, Math.round(sec))))
  } catch (e) {
    /* 隐私模式等写不进去时静默 */
  }
}

function clearPos(id) {
  try {
    localStorage.removeItem(POS_PREFIX + (id || saveId.value))
  } catch (e) {
    /* 同上 */
  }
}

/** 最近观看（旧站 localStorage 兜底格式：[{id,t,pos,dur}]，最多 50 条） */
function pushRecent(pos, dur) {
  const id = saveId.value
  if (!id) return
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    const list = Array.isArray(JSON.parse(raw || '[]')) ? JSON.parse(raw || '[]') : []
    const next = list.filter((r) => r && String(r.id) !== id)
    next.unshift({ id, t: Date.now(), pos: Math.round(pos * 10) / 10, dur: Math.round((dur || 0) * 10) / 10 })
    localStorage.setItem(RECENT_KEY, JSON.stringify(next.slice(0, 50)))
  } catch (e) {
    /* 忽略损坏的本地数据 */
  }
}

function loadQueue() {
  try {
    const raw = sessionStorage.getItem('v2.queue')
    const q = JSON.parse(raw || 'null')
    if (q && Array.isArray(q.ids) && q.ids.length) {
      queue.value = { ids: q.ids.map(String), at: Math.max(0, Number(q.at) || 0) }
      return
    }
  } catch (e) {
    /* 忽略 */
  }
  queue.value = { ids: [], at: 0 }
}

const queueIndex = computed(() => queue.value.ids.indexOf(videoId.value))
const hasPrev = computed(() => queueIndex.value > 0)
const hasNext = computed(() => queueIndex.value >= 0 && queueIndex.value < queue.value.ids.length - 1)

function goQueue(delta) {
  const i = queueIndex.value
  const nextId = i >= 0 ? queue.value.ids[i + delta] : null
  if (!nextId) return
  saveProgress()
  router.replace('/v2/videos/' + encodeURIComponent(String(nextId)))
}

/* 队列面板：列表页只传了 id，标题/时长/封面在这里用索引补齐 */
const queueItems = computed(() =>
  queue.value.ids.map((id, i) => {
    const v = indexById.value[id] || (video.value && String(video.value.id) === id ? video.value : null)
    return {
      id,
      no: i + 1,
      title: (v && v.title) || id,
      dur: (v && v.dur) || 0,
      poster: (v && v.poster) || '',
      active: id === videoId.value
    }
  })
)

function jumpToQueue(id) {
  if (!id || id === videoId.value) return
  saveProgress()
  router.replace('/v2/videos/' + encodeURIComponent(String(id)))
}

/** 队列 chip / 播完跳转后，把当前项滚到可见位置 */
async function scrollQueueToActive() {
  await nextTick()
  const box = queueListRef.value
  if (!box) return
  const row = box.querySelector('.queue-row.is-active')
  if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' })
}

async function openQueue() {
  if (!sideOpen.value) sideOpen.value = true
  tab.value = 'queue'
  await scrollQueueToActive()
}

const canWrite = ref(false)
const allTags = ref([])
const editing = ref(false)
const editTagIds = ref([])
const editSynopsis = ref('')
const saving = ref(false)
const ratingSaving = ref(false)
const markerSaving = ref(false)
const playlists = ref([])
const plOpen = ref(false)
const plBusy = ref(false)
const newPlaylistName = ref('')
const history = ref([])
const historyLoading = ref(false)
const historyLoaded = ref(false)
const lastReportAt = ref(0)

const TABS = computed(() => [
  { key: 'detail', label: '详情' },
  { key: 'queue', label: '队列', count: queue.value.ids.length || null },
  { key: 'markers', label: '标记', count: markers.value.length || null },
  { key: 'file', label: '文件' },
  { key: 'history', label: '历史', count: historyLoaded.value ? history.value.length || null : null }
])

watch(tab, (v) => {
  if (v === 'queue') scrollQueueToActive()
  if (v === 'history') loadHistory(true)
})

async function loadMeta() {
  const v = video.value
  if (!v) return
  const id = String(v.id)
  const [userRes, metaRes, synRes, policyRes, tagsRes] = await Promise.allSettled([
    getUser({ silent: true }),
    getVideoMeta(id, { silent: true }),
    getVideoSynopsis(id, { silent: true }),
    getEditPolicy({ silent: true }),
    listTags({ silent: true })
  ])
  if (userRes.status === 'fulfilled') {
    const favs = (userRes.value && userRes.value.favorites) || []
    fav.value = favs.some((f) => f && f.kind === 'video' && String(f.id) === id)
  }
  if (metaRes.status === 'fulfilled') {
    const m = metaRes.value || {}
    rating.value = Number(m.rating) || 0
    const tags = Array.isArray(m.tags) ? m.tags : []
    metaTags.value = tags.map((t) => (t && t.name) || '').filter(Boolean)
    metaTagIds.value = tags.map((t) => Number(t && t.id)).filter((n) => n > 0)
    markers.value = Array.isArray(m.markers) ? m.markers : []
  }
  if (synRes.status === 'fulfilled') {
    const s = synRes.value || {}
    synopsis.value = String(s.synopsis || '').trim()
  }
  if (policyRes.status === 'fulfilled') {
    const p = policyRes.value || {}
    canWrite.value = p.canWrite === true && p.level !== 'off'
  }
  if (tagsRes.status === 'fulfilled') {
    allTags.value = Array.isArray(tagsRes.value) ? tagsRes.value : []
  }
  editing.value = false
}

async function load() {
  loading.value = true
  fav.value = false
  rating.value = 0
  metaTags.value = []
  metaTagIds.value = []
  markers.value = []
  synopsis.value = ''
  editing.value = false
  editTagIds.value = []
  editSynopsis.value = ''
  switchAt.value = 0
  resumeAfterSwitch.value = false
  resumeDismissed.value = false
  resumeAt.value = 0
  try {
    const data = await getIndex({ silent: false })
    const labels = {}
    for (const r of (data && data.ratings) || []) if (r && r.value) labels[r.value] = r.label || r.value
    ratingLabels.value = labels
    // 队列里只有 id：用索引补标题/时长/封面；索引只含可见分级，缺失的退回 id
    const map = {}
    for (const item of (data && data.videos) || []) if (item && item.id != null) map[String(item.id)] = item
    indexById.value = map
    // 先直接取单条：索引只含可见分级的作品，直链的未列出视频也能打开
    try {
      video.value = await getVideo(videoId.value, { silent: true })
      if (video.value) map[String(video.value.id)] = video.value
    } catch (e) {
      const list = (data && data.videos) || []
      video.value = list.find((v) => String(v.id) === videoId.value) || null
    }
  } catch (e) {
    video.value = null
  } finally {
    loading.value = false
  }
  resumeAt.value = video.value ? readPos(videoId.value) : 0
  saveId.value = video.value ? String(video.value.id) : ''
  await loadMeta()
}

async function toggleFav() {
  const v = video.value
  if (!v || favBusy.value) return
  const id = String(v.id)
  const next = !fav.value
  fav.value = next
  favBusy.value = true
  try {
    if (next) await addFav({ kind: 'video', id })
    else await delFav({ kind: 'video', id })
  } catch (e) {
    fav.value = !next
    ElMessage.error('收藏失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    favBusy.value = false
  }
}

/* ------------------------------------------------------------ 编辑（评分 / 标签 / 备注） */
function startEdit() {
  if (!canWrite.value) return
  editTagIds.value = [...metaTagIds.value]
  editSynopsis.value = synopsis.value
  editing.value = true
  tab.value = 'detail'
}

function cancelEdit() {
  editing.value = false
}

function toggleEdit() {
  if (editing.value) cancelEdit()
  else startEdit()
}

function toggleEditTag(id) {
  const n = Number(id)
  if (!n) return
  const idx = editTagIds.value.indexOf(n)
  if (idx >= 0) editTagIds.value.splice(idx, 1)
  else editTagIds.value.push(n)
}

async function saveEdit() {
  const v = video.value
  if (!v || saving.value) return
  saving.value = true
  try {
    await saveVideoMeta(String(v.id), { tagIds: editTagIds.value })
    await saveVideoSynopsis(String(v.id), { synopsis: editSynopsis.value.trim() || null })
    await loadMeta()
    ElMessage.success('已保存')
  } catch (e) {
    ElMessage.error('保存失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    saving.value = false
  }
}

async function setRating(n) {
  const v = video.value
  if (!v || !canWrite.value || ratingSaving.value) return
  const value = Math.max(0, Math.min(5, Number(n) || 0)) * 20
  const prev = rating.value
  rating.value = value
  ratingSaving.value = true
  try {
    await saveVideoMeta(String(v.id), { rating: value })
  } catch (e) {
    rating.value = prev
    ElMessage.error('评分失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    ratingSaving.value = false
  }
}

async function clearRating() {
  const v = video.value
  if (!v || !canWrite.value || ratingSaving.value) return
  const prev = rating.value
  rating.value = 0
  ratingSaving.value = true
  try {
    await saveVideoMeta(String(v.id), { rating: null })
  } catch (e) {
    rating.value = prev
    ElMessage.error('清除评分失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    ratingSaving.value = false
  }
}

/* ------------------------------------------------------------ 跳去列表筛选 */
function openStudio(name) {
  if (!name) return
  router.push({ path: '/v2', query: { studio: String(name) } })
}

function openTag(name) {
  if (!name) return
  router.push({ path: '/v2', query: { tag: String(name) } })
}

/* ------------------------------------------------------------ 播放列表 */
async function openPlaylistPicker() {
  plOpen.value = true
  try {
    const list = await listPlaylists({ silent: true })
    playlists.value = Array.isArray(list) ? list : list && Array.isArray(list.rows) ? list.rows : []
  } catch (e) {
    playlists.value = []
  }
}

async function addToPlaylist(p) {
  const v = video.value
  if (!v || !p || plBusy.value) return
  plBusy.value = true
  try {
    await addPlaylistVideos(p.id, [String(v.id)])
    ElMessage.success('已加入《' + (p.name || '播放列表') + '》')
    plOpen.value = false
  } catch (e) {
    ElMessage.error('加入失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    plBusy.value = false
  }
}

async function createAndAdd() {
  const v = video.value
  const name = newPlaylistName.value.trim()
  if (!v || !name || plBusy.value) return
  plBusy.value = true
  try {
    const p = await createPlaylist({ name })
    const id = p && (p.id || (p.playlist && p.playlist.id))
    if (!id) throw new Error('新建播放列表没有返回 id')
    await addPlaylistVideos(id, [String(v.id)])
    ElMessage.success('已新建《' + name + '》并加入')
    newPlaylistName.value = ''
    plOpen.value = false
  } catch (e) {
    ElMessage.error('新建失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    plBusy.value = false
  }
}

/* ------------------------------------------------------------ 标记 */
function currentSec() {
  const st = playerRef.value && playerRef.value.player && playerRef.value.player.state
  return Math.max(0, Number(st && st.currentTime) || 0)
}

async function addMarkerAtCurrent() {
  const v = video.value
  if (!v || !canWrite.value || markerSaving.value) return
  const pos = Number(currentSec().toFixed(2))
  if (!(pos > 0)) {
    ElMessage.warning('先播放到要标记的位置')
    return
  }
  let label = ''
  try {
    const r = await ElMessageBox.prompt('给 ' + markerTime(pos) + ' 这个位置起个名字（可留空）', '加标记', {
      confirmButtonText: '添加',
      cancelButtonText: '取消',
      inputPlaceholder: '例如：名场面',
      inputValue: ''
    })
    label = (r && r.value) || ''
  } catch (e) {
    return
  }
  markerSaving.value = true
  try {
    const next = markers.value.map((m) => ({
      pos: Number(m.pos) || 0,
      endPos: m.endPos == null ? null : Number(m.endPos),
      label: m.label || '',
      color: m.color || ''
    }))
    next.push({ pos, endPos: null, label: String(label).trim(), color: '' })
    await saveVideoMeta(String(v.id), { markers: next })
    await loadMeta()
    ElMessage.success('标记已添加')
  } catch (e) {
    ElMessage.error('加标记失败：' + ((e && (e.message || e.statusText)) || '网络异常'))
  } finally {
    markerSaving.value = false
  }
}

async function copyRel() {
  const rel = video.value && video.value.rel
  if (!rel) return
  try {
    await navigator.clipboard.writeText(rel)
    ElMessage.success('相对路径已复制')
  } catch (e) {
    ElMessage.warning('复制失败，请手动选择')
  }
}

function markerTime(pos) {
  const s = Math.max(0, Math.round(Number(pos) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return m + ':' + String(r).padStart(2, '0')
}

function seekTo(pos) {
  const p = playerRef.value && playerRef.value.player
  if (p && typeof p.seek === 'function') p.seek(Number(pos) || 0)
}

onMounted(() => {
  loadQueue()
  load()
  posTimer = window.setInterval(saveProgress, 5000)
  window.addEventListener('beforeunload', saveProgress)
})
watch(videoId, () => {
  saveProgress(true)
  lastReportAt.value = 0
  load()
})
onBeforeUnmount(() => {
  saveProgress(true)
  window.clearInterval(posTimer)
  window.removeEventListener('beforeunload', saveProgress)
})

/* ------------------------------------------------------------ 播放器 */
// 续播 / 换档共用一个起点：换档时把当前进度记在 switchAt，重新挂源后从这个点继续。
const startAt = computed(() => switchAt.value || resumeAt.value || 0)

const plan = computed(() => {
  const v = video.value
  if (!v) return null
  return mediaPlayPlan(v, { api, quality: quality.value, startSec: startAt.value })
})

const caps = computed(() => {
  const v = video.value
  if (!v) return {}
  return mediaCapabilities(v, {
    api,
    quality: quality.value,
    selectQuality: changeQuality,
    markers: markers.value.map((m) => ({ pos: m.pos, endPos: m.endPos, label: m.label }))
  })
})

const source = computed(() => {
  const v = video.value
  const p = plan.value
  if (!v || !p) return null
  if (p.kind === 'stream') {
    return mediaStreamSource(
      (t) => mediaPlayPlan(v, { api, quality: quality.value, startSec: t }).url,
      { startAt: p.startAt, duration: Number(v.dur) || 0, capabilities: caps.value }
    )
  }
  return fileSource(p.url, { capabilities: caps.value })
})

/** file 源（原画）没法在 URL 里带起点：元数据就绪后 seek 到续播 / 换档位置。 */
function onPlayerMeta() {
  const pl = playerRef.value && playerRef.value.player
  if (!pl) return
  const p = plan.value
  const from = Number(startAt.value) || 0
  if (p && p.kind === 'file' && from > 1 && typeof pl.seek === 'function') {
    pl.seek(from)
    writePos(from)
  }
  if (resumeAfterSwitch.value) {
    resumeAfterSwitch.value = false
    try {
      pl.play()
    } catch (e) {
      /* 自动播放可能被浏览器拦，保持暂停即可 */
    }
  }
}

function onEnded() {
  const v = video.value
  if (v) {
    clearPos(String(v.id))
    pushRecent(0, Number(v.dur) || 0)
    reportRecent(String(v.id), 0, Number(v.dur) || 0, true)
  }
  if (hasNext.value) goQueue(1)
}

/** 每 5 秒 / 离开页面时落一次本地续播点（旧站同口径，跨 /v2 与 /media 互通）。 */
function saveProgress(force) {
  const v = video.value
  const pl = playerRef.value && playerRef.value.player
  if (!v || !pl || !pl.state) return
  const id = String(v.id)
  const t = Number(pl.state.currentTime) || 0
  const dur = Number(pl.state.duration) || Number(v.dur) || 0
  if (t <= 1) return
  if (dur && dur - t <= 15) {
    clearPos(id)
    pushRecent(0, dur)
    return
  }
  writePos(t)
  pushRecent(t, dur)
  reportRecent(id, t, dur, force === true)
}

/** 后端观看记录（跨设备）——30 秒一报，离开页面时强制报一次。 */
function reportRecent(id, t, dur, force) {
  if (!id) return
  const now = Date.now()
  if (!force && now - lastReportAt.value < 10000) return
  lastReportAt.value = now
  addRecent({ kind: 'video', id: String(id), pos: Math.round(t || 0), dur: Math.round(dur || 0) }).catch(() => {})
}

async function loadHistory(force) {
  if (historyLoading.value) return
  if (historyLoaded.value && !force) return
  historyLoading.value = true
  try {
    const res = await listRecent({ kind: 'video', silent: true })
    const rows = (res && res.videos) || []
    history.value = rows.map((r) => ({ ...r, active: String(r.id) === videoId.value }))
    historyLoaded.value = true
  } catch (e) {
    history.value = []
  } finally {
    historyLoading.value = false
  }
}

function fmtSec(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return (h ? h + ':' : '') + mm + ':' + String(r).padStart(2, '0')
}

function progressText(h) {
  const pos = Number(h && h.pos) || 0
  const dur = Number(h && h.dur) || 0
  if (pos <= 1) return '未开始'
  return dur ? '看到 ' + fmtSec(pos) + ' / ' + fmtSec(dur) : '看到 ' + fmtSec(pos)
}

function timeAgo(ts) {
  const t = Number(ts) || 0
  if (!t) return ''
  const diff = Date.now() - t
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 3600 * 1000) return Math.floor(diff / 60000) + ' 分钟前'
  if (diff < 24 * 3600 * 1000) return Math.floor(diff / 3600000) + ' 小时前'
  const d = new Date(t)
  return d.getMonth() + 1 + ' 月 ' + d.getDate() + ' 日'
}

function openHistory(h) {
  if (!h || String(h.id) === videoId.value) return
  saveProgress()
  router.replace('/v2/videos/' + encodeURIComponent(String(h.id)))
}

/** 切画质：记住当前位置 → 换档 → 新源就绪后跳回去并继续播。 */
function changeQuality(q) {
  if (!QUALITY_VALUES.includes(q) || q === quality.value) return
  const pl = playerRef.value && playerRef.value.player
  const t = Number(pl && pl.state && pl.state.currentTime) || 0
  switchAt.value = t > 1 ? t : 0
  resumeAfterSwitch.value = t > 1
  quality.value = q
  try {
    localStorage.setItem(QUALITY_KEY, q)
  } catch (e) {
    /* 忽略 */
  }
}

/** 续播 chip 的「从头播放」 */
function restartFromHead() {
  resumeDismissed.value = true
  resumeAt.value = 0
  switchAt.value = 0
  const pl = playerRef.value && playerRef.value.player
  if (pl && typeof pl.seek === 'function') pl.seek(0)
  writePos(0)
}

const coverUrl = computed(() => (video.value && video.value.contentHash ? api.thumbUrl(video.value.contentHash) : ''))

// 播放区按视频自身比例留框：竖屏内容不再被塞进 16:9 的大黑边里。
// 高度统一压到 62vh 以内，横屏给满宽（上限 100%），竖屏按比例收窄并居中。
const frameStyle = computed(() => {
  const v = video.value
  const ar = v && v.w && v.h ? Number(v.w) / Number(v.h) : 16 / 9
  return { '--ar': String(ar) }
})

const features = computed(() => {
  const v = video.value
  const fps = v && v.fps
  return [
    ...mediaPlugins(),
    frameStepPlugin({ fps }),
    subtitleStylePlugin(),
    gainPlugin(),
    hotkeysPlugin({ fps }),
    abLoopPlugin()
  ]
})

/* ------------------------------------------------------------ 展示字段 */
const personList = computed(() => {
  const v = video.value
  if (!v) return []
  return (v.persons || []).map((p) => (typeof p === 'string' ? { name: p } : p)).filter((p) => p && p.name)
})
const studioList = computed(() => {
  const v = video.value
  if (!v) return []
  return (v.studios || []).map((s) => (s && s.name) || s).filter(Boolean)
})
const tagList = computed(() => {
  if (metaTags.value.length) return metaTags.value
  const v = video.value
  if (!v) return []
  return (v.tags || []).map((t) => (Array.isArray(t) ? t[1] : t)).filter(Boolean)
})
const ratingLabel = computed(() => {
  const v = video.value
  if (!v) return '—'
  return ratingLabels.value[v.contentRating || 'general'] || v.contentRating || '大众级'
})
const starCount = computed(() => Math.round((Math.max(0, Math.min(100, rating.value)) / 100) * 5))

function durText(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  if (!s) return '—'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h) return h + ':' + String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0')
  return m + ':' + String(r).padStart(2, '0')
}
function resText(w, h) {
  // 以短边分级：竖屏 2160×3840 是 4K，不该被叫成 1080p
  const side = Math.min(Number(w) || 0, Number(h) || Number(w) || 0)
  if (!side) return '未知'
  if (side >= 2160) return '4K'
  if (side >= 1440) return '2K'
  if (side >= 1080) return '1080p'
  if (side >= 720) return '720p'
  return side + 'p'
}
function sizeText(bytes) {
  const n = Number(bytes)
  if (!n || !isFinite(n)) return '—'
  if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB'
  if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB'
  return Math.round(n / 1024) + ' KB'
}

function openPerson(p) {
  if (!p || p.id == null) return
  router.push('/media/person/' + encodeURIComponent(String(p.id)))
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    ElMessage.success('链接已复制')
  } catch (e) {
    ElMessage.warning('复制失败，请手动从地址栏复制')
  }
}
</script>

<style scoped lang="scss">

.detail-page {
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  background: var(--bg);
  color: var(--fg);
  scrollbar-width: thin;
}
.detail-wrap {
  max-width: var(--m-layout-max);
  margin: 0 auto;
  padding: var(--m-space-3) var(--m-space-5) var(--m-space-7);
}

/* 顶部行 */
.detail-top {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  font-size: 12.5px;
  color: var(--fg-dim);
  padding-bottom: var(--m-space-3);
}
.back-link {
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-1);
  color: var(--fg);
  text-decoration: none;
  padding: var(--m-space-1) var(--m-space-2);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
}
.back-link:hover { border-color: var(--accent); color: var(--accent); }
.crumb-sep { color: var(--line-2); }
.crumb { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.top-spacer { flex: 1 1 auto; }
.proto-tag {
  padding: 2px var(--m-space-2);
  border: 1px dashed var(--line-2);
  border-radius: var(--m-radius-pill);
  font-size: 11px;
  color: var(--fg-dim);
}
.top-btn {
  height: 26px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--fg-dim);
  font-size: 12px;
  cursor: pointer;
}
.top-btn:hover { color: var(--accent); border-color: var(--accent); }

/* 标题 */
.detail-head { padding: 2px 2px var(--m-space-3); }
.detail-title {
  margin: 0;
  font-size: clamp(20px, 2.2vw, 28px);
  line-height: 1.25;
  font-weight: 650;
  letter-spacing: 0.2px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.detail-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--m-space-2) var(--m-space-4);
  margin-top: var(--m-space-2);
  font-size: 12.5px;
  color: var(--fg-dim);
}
.detail-warn {
  margin: var(--m-space-2) 0 0;
  font-size: 12.5px;
  color: var(--warn);
}

/* 主体 */
.detail-main {
  display: flex;
  align-items: flex-start;
  gap: var(--m-space-4);
  position: relative;
}
.player-col {
  flex: 1 1 auto;
  min-width: 0;
}
.player-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  height: min(62vh, 640px);
  width: 100%;
  background: #000;
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  overflow: hidden;
}
.player-frame {
  position: relative;
  height: 100%;
  width: auto;
  max-width: 100%;
  aspect-ratio: var(--ar, 16 / 9);
  background: #000;
  overflow: hidden;
}
.player-frame :deep(.qtp) { position: absolute; inset: 0; }

.action-bar {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  padding: var(--m-space-3) 2px 0;
  flex-wrap: wrap;
}
.act-btn {
  height: 30px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  font-size: 12.5px;
  cursor: pointer;
}
.act-btn:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.act-btn:disabled { color: var(--fg-dim); opacity: 0.55; cursor: not-allowed; }
.act-btn.is-on { border-color: var(--warn); color: var(--warn); }
.action-spacer { flex: 1 1 auto; }
.action-sep {
  width: 1px;
  height: 18px;
  margin: 0 var(--m-space-1);
  background: var(--line);
}
.resume-chip { border-color: var(--line-2); color: var(--accent); }
.kbd-hint { font-size: 11.5px; color: var(--fg-dim); }

/* 右侧面板 */
.detail-side {
  flex: 0 0 var(--m-layout-panel);
  width: var(--m-layout-panel);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 160px);
  position: sticky;
  top: 12px;
  overflow: hidden;
}
.side-tabs {
  flex: 0 0 auto;
  display: flex;
  align-items: stretch;
  border-bottom: 1px solid var(--line);
  padding-right: 2px;
}
.side-tab {
  position: relative;
  flex: 1 1 auto;
  height: 38px;
  border: 0;
  background: transparent;
  color: var(--fg-dim);
  font-size: 12.5px;
  cursor: pointer;
  white-space: nowrap;
}
.side-tab:hover { color: var(--fg); }
.side-tab.is-active { color: var(--fg); font-weight: 600; }
.side-tab.is-active::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: -1px;
  height: 2px;
  background: var(--accent);
}
.tab-count { margin-left: 3px; font-size: 10.5px; color: var(--fg-dim); }
.side-close {
  flex: 0 0 28px;
  border: 0;
  background: transparent;
  color: var(--fg-dim);
  cursor: pointer;
  font-size: 14px;
}
.side-close:hover { color: var(--fg); }

.side-body {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: var(--m-space-3) var(--m-space-3) var(--m-space-5);
  scrollbar-width: thin;
}

.meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--m-space-3) var(--m-space-3);
  margin: 0 0 var(--m-space-1);
}
.meta-grid > div { min-width: 0; }
.meta-grid .full { grid-column: 1 / -1; }
.meta-grid dt { font-size: 11px; color: var(--fg-dim); margin-bottom: 2px; }
.meta-grid dd { margin: 0; font-size: 12.5px; overflow-wrap: anywhere; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; }

.panel-sec { border-top: 1px solid var(--line); margin-top: var(--m-space-3); padding-top: var(--m-space-3); }
.panel-sec h4 {
  margin: 0 0 var(--m-space-2);
  font-size: 12px;
  font-weight: 600;
  color: var(--fg-dom, var(--fg-dim));
  letter-spacing: 0.3px;
}
.sec-count { font-weight: 400; color: var(--fg-dim); margin-left: 2px; }
.chip-row { display: flex; flex-wrap: wrap; gap: var(--m-space-2); }
.p-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px var(--m-space-2);
  min-height: 22px;
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-pill);
  background: var(--bg);
  color: var(--fg);
  font-size: 12px;
  text-decoration: none;
}
.p-chip.is-link { cursor: pointer; }
.p-chip.is-link:hover { border-color: var(--accent); color: var(--accent); }
.p-role { font-style: normal; font-size: 10.5px; color: var(--fg-dim); }
.muted { margin: 0; font-size: 12px; color: var(--fg-dim); }
.synopsis { margin: 0; font-size: 12.5px; line-height: 1.7; color: var(--fg); white-space: pre-wrap; }

.marker-list { display: flex; flex-direction: column; gap: var(--m-space-1); }
.marker-row {
  display: flex;
  align-items: baseline;
  gap: var(--m-space-3);
  width: 100%;
  padding: var(--m-space-2) var(--m-space-2);
  border: 1px solid transparent;
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.marker-row:hover { border-color: var(--line-2); background: var(--bg-2); }
.marker-pos { font-size: 11.5px; color: var(--accent); font-variant-numeric: tabular-nums; }
.marker-label { font-size: 12.5px; color: var(--fg); }

.stars { display: flex; align-items: center; gap: 3px; }
.star { font-size: 17px; color: var(--line-2); line-height: 1; }
.star.is-on { color: var(--warn); }
.star-text { margin-left: var(--m-space-2); font-size: 11.5px; color: var(--fg-dim); }

.empty-panel {
  border: 1px dashed var(--line-2);
  border-radius: var(--m-radius-sm);
  padding: var(--m-space-6) var(--m-space-4);
  text-align: center;
}
.empty-title { margin: 0 0 var(--m-space-1); font-size: 13px; color: var(--fg); }
.empty-sub { margin: 0; font-size: 12px; color: var(--fg-dim); line-height: 1.6; }

.act-btn--wide { width: 100%; margin-bottom: var(--m-space-2); }

.side-open {
  position: absolute;
  right: 10px;
  top: 10px;
  height: 28px;
  padding: 0 var(--m-space-3);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: var(--m-radius-pill);
  background: rgba(10, 12, 16, 0.72);
  color: #e8eaed;
  font-size: 11.5px;
  cursor: pointer;
  backdrop-filter: blur(6px);
}
.side-open:hover { color: #fff; border-color: rgba(255, 255, 255, 0.4); }

.detail-state {
  min-height: 240px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--m-space-3);
  color: var(--fg-dim);
  font-size: 13px;
}
.back-btn {
  padding: var(--m-space-2) var(--m-space-3);
  border: 1px solid var(--accent);
  border-radius: var(--m-radius-sm);
  color: var(--accent);
  text-decoration: none;
  font-size: 12.5px;
}

/* 窄屏：面板落到播放器下方，宽度占满 */
@media (max-width: 1099px) {
  .detail-main { flex-direction: column; }
  .detail-side {
    width: 100%;
    flex-basis: auto;
    position: static;
    max-height: none;
  }
  .player-stage { height: min(52vh, 460px); }
  .side-open { display: none; }
}

/* ------------------------------------------------------------ 分区（2026-11-30） */
.section-card {
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  padding: var(--m-space-3) var(--m-space-3) var(--m-space-3);
  margin-bottom: var(--m-space-3);
}
.section-head {
  display: flex;
  align-items: baseline;
  gap: var(--m-space-3);
  padding: 0 2px var(--m-space-2);
}
.section-head h3 {
  margin: 0;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.4px;
  color: var(--fg);
}
.section-sub { font-size: 11.5px; color: var(--fg-dim); }
.section-card .player-stage { border-radius: var(--m-radius-sm); }
.action-card { padding: var(--m-space-1) var(--m-space-3); }
.action-card .action-bar { padding: var(--m-space-2) 0; }

/* 右栏分区卡片 */
.panel-card {
  border: 1px solid var(--line);
  border-radius: var(--m-radius-sm);
  background: var(--bg);
  padding: var(--m-space-3) var(--m-space-3) var(--m-space-3);
  margin-bottom: var(--m-space-3);
}
.panel-card:last-child { margin-bottom: 0; }
.panel-head {
  display: flex;
  align-items: baseline;
  gap: var(--m-space-2);
  margin-bottom: var(--m-space-2);
  padding-bottom: var(--m-space-2);
  border-bottom: 1px solid var(--line);
}
.panel-head h4 {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--fg);
  letter-spacing: 0.3px;
}
.panel-sub { margin-left: auto; font-size: 11px; color: var(--fg-dim); }
.panel-card .meta-grid { margin: 0; }

/* 星级：可点 */
.stars { display: flex; align-items: center; gap: var(--m-space-1); flex-wrap: wrap; }
.star {
  border: 0;
  background: transparent;
  padding: 0 1px;
  font-size: 18px;
  line-height: 1;
  color: var(--line-2);
  cursor: pointer;
}
.star.is-on { color: var(--warn); }
.star:hover:not(:disabled) { transform: translateY(-1px); }
.star:disabled { cursor: not-allowed; }
.stars.is-readonly .star { cursor: default; }
.star-text { margin-left: var(--m-space-2); font-size: 11.5px; color: var(--fg-dim); }
.star-clear {
  margin-left: var(--m-space-1);
  border: 0;
  background: transparent;
  color: var(--fg-dim);
  font-size: 11.5px;
  cursor: pointer;
  text-decoration: underline;
}
.star-clear:hover { color: var(--fg); }

/* 标签选择器 */
.tag-picker {
  display: flex;
  flex-wrap: wrap;
  gap: var(--m-space-2);
  max-height: 190px;
  overflow-y: auto;
  scrollbar-width: thin;
}
.tag-opt {
  display: inline-flex;
  align-items: center;
  gap: var(--m-space-1);
  padding: 2px var(--m-space-2);
  min-height: 22px;
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-pill);
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}
.tag-opt input { display: none; }
.tag-opt.is-on { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }

.edit-textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  font-size: 12.5px;
  line-height: 1.6;
  padding: var(--m-space-2) var(--m-space-3);
  resize: vertical;
  outline: none;
}
.edit-textarea:focus { border-color: var(--accent); }
.edit-savebar {
  position: sticky;
  bottom: 0;
  display: flex;
  gap: var(--m-space-2);
  padding: var(--m-space-2) 0 2px;
  background: linear-gradient(180deg, transparent, var(--bg-2) 30%);
}
.link-btn {
  border: 0;
  background: transparent;
  padding: 0 2px;
  color: var(--accent);
  font-size: inherit;
  cursor: pointer;
  text-decoration: underline;
}

/* 标记工具条 */
.marker-tools {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  flex-wrap: wrap;
  padding-bottom: var(--m-space-3);
  margin-bottom: var(--m-space-3);
  border-bottom: 1px solid var(--line);
}

/* 队列 tab */
.queue-chip { color: var(--accent); }
.queue-card { padding-bottom: var(--m-space-2); }
.queue-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: calc(100vh - 330px);
  overflow-y: auto;
  margin: 0 calc(-1 * var(--m-space-1));
  padding: 0 var(--m-space-1);
}
.queue-row {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  width: 100%;
  padding: 4px var(--m-space-2);
  border: 1px solid transparent;
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--fg);
  text-align: left;
  cursor: pointer;
}
.queue-row:hover { background: var(--bg-2); }
.queue-row.is-active { border-color: var(--accent); background: var(--bg-2); }
.q-no {
  flex: 0 0 22px;
  width: 22px;
  text-align: right;
  font-size: 11px;
  color: var(--fg-dim);
  font-variant-numeric: tabular-nums;
}
.q-thumb {
  flex: 0 0 46px;
  width: 46px;
  height: 28px;
  border-radius: var(--m-radius-xs);
  background: var(--bg-3) center / cover no-repeat;
}
.q-main { display: flex; min-width: 0; flex-direction: column; line-height: 1.35; }
.q-title {
  overflow: hidden;
  font-size: 12.5px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.q-sub { font-size: 11px; color: var(--fg-dim); }
.q-cur { flex: 0 0 auto; margin-left: auto; font-size: 11px; color: var(--accent); }
.queue-empty { margin: var(--m-space-3) 0; font-size: 12.5px; line-height: 1.6; color: var(--fg-dim); }
.queue-hint { margin: var(--m-space-2) 0 0; font-size: 11px; line-height: 1.6; color: var(--fg-dim); }

/* 历史 tab */
.history-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: calc(100vh - 330px);
  overflow-y: auto;
  margin: 0 calc(-1 * var(--m-space-1));
  padding: 0 var(--m-space-1);
}
.history-row {
  display: flex;
  align-items: center;
  gap: var(--m-space-2);
  width: 100%;
  padding: 4px var(--m-space-2);
  border: 1px solid transparent;
  border-radius: var(--m-radius-sm);
  background: transparent;
  color: var(--fg);
  text-align: left;
  cursor: pointer;
}
.history-row:hover { background: var(--bg-2); }
.history-row.is-active { border-color: var(--accent); background: var(--bg-2); }
.h-thumb {
  flex: 0 0 64px;
  width: 64px;
  height: 36px;
  border-radius: var(--m-radius-xs);
  background: var(--bg-3) center / cover no-repeat;
  object-fit: cover;
}
.h-main { display: flex; min-width: 0; flex-direction: column; line-height: 1.35; }
.h-title {
  overflow: hidden;
  font-size: 12.5px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.h-sub { font-size: 11px; color: var(--fg-dim); }
.h-cur { flex: 0 0 auto; margin-left: auto; font-size: 11px; color: var(--accent); }

/* 文件 tab 操作 */
.file-actions .act-btn + .act-btn { margin-top: 0; }
.file-actions .muted { margin: var(--m-space-2) 0 0; line-height: 1.6; }
a.act-btn { display: inline-flex; align-items: center; justify-content: center; text-decoration: none; box-sizing: border-box; }

/* 播放列表弹窗 */
.pl-pick-list { display: flex; flex-direction: column; gap: var(--m-space-2); max-height: 220px; overflow-y: auto; }
.pl-pick {
  display: flex;
  align-items: center;
  gap: var(--m-space-3);
  padding: var(--m-space-2) var(--m-space-3);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  font-size: 12.5px;
  cursor: pointer;
  text-align: left;
}
.pl-pick:hover { border-color: var(--accent); color: var(--accent); }
.pl-name { flex: 1 1 auto; }
.pl-count { font-size: 11.5px; color: var(--fg-dim); }
.pl-new { display: flex; gap: var(--m-space-2); margin-top: var(--m-space-3); }
.pl-input {
  flex: 1 1 auto;
  height: 30px;
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-2);
  color: var(--fg);
  font-size: 12.5px;
  padding: 0 var(--m-space-2);
  outline: none;
}
.pl-input:focus { border-color: var(--accent); }
</style>
