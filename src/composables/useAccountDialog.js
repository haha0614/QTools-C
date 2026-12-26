/**
 * useAccountDialog.js —— 个人中心弹窗的开关（由 URL query ?account=<tab> 驱动，可刷新/分享直达）
 *   · 打开：在当前路径上写入 ?account=profile（保留其它 query 与 hash），用 push 留一条历史
 *   · 切换 tab：同一路径 router.replace 改 account，不堆历史
 *   · 关闭：router.replace 去掉 account query，底层页面与滚动位置不变
 * 弹窗本体是 components/AccountDialog.vue（全站只在 AppShell 挂一次）。
 */
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { normalizeAccountTab } from '@/utils/accountTabs'

export function useAccountDialog() {
  const route = useRoute()
  const router = useRouter()

  const isOpen = computed(() => route.query.account !== undefined)
  const activeKey = computed(() => normalizeAccountTab(route.query.account))

  function openAccountDialog(tab = 'profile') {
    const next = normalizeAccountTab(tab)
    if (isOpen.value && activeKey.value === next) return Promise.resolve()
    return router.push({
      path: route.path,
      query: { ...route.query, account: next },
      hash: route.hash
    })
  }

  function setAccountTab(tab) {
    if (!isOpen.value) return Promise.resolve()
    const next = normalizeAccountTab(tab)
    if (next === activeKey.value) return Promise.resolve()
    return router.replace({
      path: route.path,
      query: { ...route.query, account: next },
      hash: route.hash
    })
  }

  function closeAccountDialog() {
    if (!isOpen.value) return Promise.resolve()
    const { account, ...rest } = route.query
    return router.replace({ path: route.path, query: rest, hash: route.hash })
  }

  return { isOpen, activeKey, openAccountDialog, setAccountTab, closeAccountDialog }
}

export default useAccountDialog
