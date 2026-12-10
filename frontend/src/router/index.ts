import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import ScenarioReviewView from '@/scenario/ScenarioReviewView.vue'

const FORWARD_QUERY_KEYS = ['sketch', 'version', 'profile', 'from', 'lookup'] as const

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'overview',
      component: Overview,
      beforeEnter: (to) => {
        // 静态服务器（无 SPA fallback）下，图册页 CTA 可落到 /?module=qacheck&...，
        // 这里把它转发到真实模块路由并保留上下文参数。
        const moduleKey = to.query.module
        if (typeof moduleKey === 'string' && /^[a-z_]+$/.test(moduleKey)) {
          const query: Record<string, string> = {}
          for (const key of FORWARD_QUERY_KEYS) {
            const value = to.query[key]
            if (typeof value === 'string' && value) query[key] = value
          }
          return { path: `/${moduleKey}`, query }
        }
        return true
      },
    },
    { path: '/review', name: 'scenario-review', component: ScenarioReviewView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
