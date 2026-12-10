import { createApp } from 'vue'

import App from './App.vue'
import router from './router'
import { installScenarioApi } from './scenario/scenario-store'
import './styles/global.css'

const app = createApp(App)
app.use(router)
app.mount('#app')

// 验收脚本可通过 window.SurveyScenario 读取/驱动剖面复核与补测台账场景
installScenarioApi()
