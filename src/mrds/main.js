/**
 * 每日大赛独立页面入口（/mrds）
 * 用途：创建独立的 Vue 应用与路由，复用主题、登录态与账号组件，但不引入工具站页面/导航。
 */
import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'

import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import '@/styles/index.scss'

import App from '@/App.vue'
import router from './router'
import { initTheme } from '@/composables/useTheme'

const app = createApp(App)

for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component)
}

app.use(router)
app.use(ElementPlus)
initTheme()
document.title = '每日大赛'

app.mount('#app')
