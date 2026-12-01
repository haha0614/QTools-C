<!--
  MePage.vue —— /v2/me 个人中心（v2 版）
  范围：账号卡（昵称/头像/角色/登录退出）、我的收藏（视频）、我的播放列表入口。
  说明：收藏与播放列表按 owner/账号隔离，未登录也能看到本设备的数据（与旧站一致）。
-->
<template>
  <div class="media-scope me-page">
    <section class="section-card me-account">
      <span class="me-avatar" :style="avatarStyle">{{ avatarChar }}</span>
      <div class="me-id">
        <h1 class="me-nick">{{ nick }}</h1>
        <p v-if="state.user" class="me-sub">
          @{{ state.user.username }}
          <span v-if="state.user.role" class="me-role">{{ roleText }}</span>
        </p>
        <p v-else class="me-sub">未登录 · 登录后可跨设备同步收藏与播放列表</p>
      </div>
      <div class="me-actions">
        <RouterLink v-if="!state.user" class="act-btn act-btn--primary" to="/login">登录 / 注册</RouterLink>
        <button v-else class="act-btn" type="button" :disabled="loggingOut" @click="logout">
          {{ loggingOut ? '退出中…' : '退出登录' }}
        </button>
      </div>
    </section>

    <section class="section-card">
      <header class="section-head">
        <h2>我的收藏</h2>
        <span class="section-sub">{{ favVideos.length }} 部视频</span>
      </header>
      <div v-if="loading" class="me-state">正在读取…</div>
      <div v-else-if="!favVideos.length" class="me-state">还没有收藏视频。在视频库点卡片右上角的星标即可收藏。</div>
      <div v-else class="me-grid">
        <VideoCard
          v-for="v in favVideos"
          :key="v.id"
          :video="v"
          :fav="true"
          :studios="v.studios || []"
          :tags="v.tags || []"
          :persons="v.persons || []"
          :actors="v.actors || []"
          @open="openVideo"
          @person="openPerson"
          @toggle-fav="removeFav"
        />
      </div>
    </section>

    <section class="section-card">
      <header class="section-head">
        <h2>我的播放列表</h2>
        <span class="section-sub">{{ playlists.length }} 个</span>
      </header>
      <div v-if="plLoading" class="me-state">正在读取…</div>
      <div v-else-if="!playlists.length" class="me-state">还没有播放列表。在视频详情页「加入播放列表」里可以新建。</div>
      <ul v-else class="pl-list">
        <li v-for="p in playlists" :key="p.id" class="pl-row">
          <button class="pl-open" type="button" @click="openPlaylist(p)">
            <span class="pl-name">{{ p.name }}</span>
            <span class="pl-count">{{ p.count != null ? p.count + ' 部' : '' }}</span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import VideoCard from '@/views/media/video/VideoCard.vue'
import { delFav, getIndex, getUser, listPlaylists } from '@/composables/useMediaApi'
import { useAppAuth } from '@/composables/useAppAuth'

const router = useRouter()
const { state, doLogout } = useAppAuth()

const loading = ref(true)
const plLoading = ref(true)
const loggingOut = ref(false)
const profile = ref({ nick: '我', avatar: null })
const favorites = ref([])
const playlists = ref([])
const videos = ref([])

const nick = computed(() => {
  if (state.user) return state.user.nickname || state.user.username || profile.value.nick || '我'
  return profile.value.nick || '我'
})
const avatarChar = computed(() => String(nick.value).trim().slice(0, 1) || '我')
const avatarStyle = computed(() =>
  /^data:image\//.test(profile.value.avatar || '')
    ? { backgroundImage: 'url(' + profile.value.avatar + ')' }
    : {}
)
const roleText = computed(() => (state.user && state.user.role === 'owner' ? '站长' : '用户'))

/** 收藏里的视频 id（photo 收藏暂不在本页展示） */
const favIds = computed(() =>
  favorites.value
    .filter((f) => f && f.kind !== 'photo' && f.id != null)
    .map((f) => String(f.id))
)
const favVideos = computed(() => {
  const byId = new Map(videos.value.map((v) => [String(v.id), v]))
  const out = []
  for (const id of favIds.value) {
    const v = byId.get(id)
    if (v) out.push(v)
  }
  return out
})

async function load() {
  loading.value = true
  try {
    const [index, user] = await Promise.all([
      getIndex({ silent: false }).catch(() => null),
      getUser({ silent: true }).catch(() => null)
    ])
    videos.value = ((index && index.videos) || []).filter((v) => v && !v.segSeq)
    if (user && user.profile) {
      profile.value = {
        nick: user.profile.nick || '',
        avatar: typeof user.profile.avatar === 'string' ? user.profile.avatar : null
      }
    }
    if (user && Array.isArray(user.favorites)) favorites.value = user.favorites
  } finally {
    loading.value = false
  }
}

async function loadPlaylists() {
  plLoading.value = true
  try {
    const res = await listPlaylists({ silent: true })
    playlists.value = Array.isArray(res) ? res : []
  } catch (e) {
    playlists.value = []
  } finally {
    plLoading.value = false
  }
}

function openVideo(id) {
  const ids = favVideos.value.map((v) => String(v.id))
  try {
    sessionStorage.setItem('v2.queue', JSON.stringify({ ids, at: Math.max(0, ids.indexOf(String(id))), ts: Date.now() }))
  } catch (e) {
    /* 隐私模式：退化为无队列 */
  }
  router.push('/v2/videos/' + encodeURIComponent(String(id)))
}

function openPerson(id) {
  if (id == null) return
  router.push('/media/person/' + encodeURIComponent(String(id)))
}

function openPlaylist(p) {
  router.push('/v2?pl=' + encodeURIComponent(String(p.id)))
}

async function removeFav(video) {
  const id = String((video && video.id) || '')
  if (!id) return
  const before = favorites.value
  favorites.value = favorites.value.filter((f) => f && String(f.id) !== id)
  try {
    await delFav({ kind: 'video', id })
  } catch (e) {
    favorites.value = before
    ElMessage.error('取消收藏失败：' + ((e && e.message) || '未知错误'))
  }
}

async function logout() {
  loggingOut.value = true
  try {
    await doLogout()
  } finally {
    loggingOut.value = false
  }
}

onMounted(() => {
  load()
  loadPlaylists()
})
</script>

<style scoped lang="scss">
.me-page {
  display: flex;
  flex-direction: column;
  gap: var(--m-space-3);
  padding: var(--m-space-4) var(--m-space-4) var(--m-space-7);
  max-width: var(--m-layout-max);
  margin: 0 auto;
  width: 100%;
  box-sizing: border-box;
  overflow-y: auto;
}

.section-card {
  padding: var(--m-space-4);
  border: 1px solid var(--line);
  border-radius: var(--m-radius-md);
  background: var(--bg-2);
}

.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--m-space-3);
  margin-bottom: var(--m-space-3);
}

.section-head h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.section-sub {
  font-size: 12px;
  color: var(--fg-dim);
}

.me-account {
  display: flex;
  align-items: center;
  gap: var(--m-space-3);
}

.me-avatar {
  flex: 0 0 56px;
  width: 56px;
  height: 56px;
  border-radius: var(--m-radius-lg);
  background: linear-gradient(135deg, #7a2f57, #3b3f66) center / cover no-repeat;
  color: #fff;
  font-size: 22px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.me-id {
  min-width: 0;
  flex: 1;
}

.me-nick {
  margin: 0;
  font-size: 20px;
  line-height: 1.2;
}

.me-sub {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--fg-dim);
}

.me-role {
  margin-left: var(--m-space-2);
  padding: 0 6px;
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-pill);
  font-size: 11px;
}

.me-actions {
  flex: 0 0 auto;
}

.act-btn {
  height: 30px;
  padding: 0 var(--m-space-3);
  border: 1px solid var(--line-2);
  border-radius: var(--m-radius-sm);
  background: var(--bg-3);
  color: var(--fg);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
}

.act-btn--primary {
  border-color: var(--accent);
  background: var(--accent-btn);
  color: #fff;
}

.act-btn[disabled] {
  opacity: 0.6;
  cursor: default;
}

.me-state {
  margin: var(--m-space-5) 0;
  text-align: center;
  font-size: 12.5px;
  color: var(--fg-dim);
}

.me-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: var(--m-space-3);
}

.me-grid :deep([data-testid='card-tag-none']) {
  display: none;
}

.me-grid :deep(.thumb img) {
  object-fit: cover;
}

.pl-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.pl-row + .pl-row {
  border-top: 1px solid var(--line);
}

.pl-open {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 10px var(--m-space-1);
  border: 0;
  background: transparent;
  color: var(--fg);
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.pl-open:hover {
  color: var(--accent);
}

.pl-count {
  font-size: 12px;
  color: var(--fg-dim);
}
</style>
