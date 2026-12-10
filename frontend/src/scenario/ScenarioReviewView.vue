<template>
  <section class="review-page" data-testid="scenario-review-page">
    <header class="review-header">
      <div>
        <h2>剖面复核与补测台账</h2>
        <p class="page-desc">
          从实际草图原件查看沿线剖面：按登记号与生效版本锁定西台 SK-W62 / 北岭 SK-B101 同名草图；
          复核意见按原件查回，补测单与质量检查台账双向关联、独立保留。
        </p>
      </div>
      <div class="review-header-actions">
        <RouterLink class="btn" to="/sketchbook" data-testid="goto-sketchbook">去外业草图检索</RouterLink>
        <a class="btn" href="/desk.html" data-testid="goto-default-atlas">打开默认现场路线图册</a>
      </div>
    </header>

    <div class="sketch-cards">
      <button
        v-for="spec in SKETCH_CATALOG"
        :key="spec.regNo"
        type="button"
        class="sketch-card"
        :class="{ selected: selectedReg === spec.regNo }"
        :data-testid="`sketch-card-${spec.regNo}`"
        @click="selectSketch(spec.regNo)"
      >
        <div class="sketch-card-top">
          <strong class="sketch-reg">{{ spec.regNo }}</strong>
          <span class="area-badge">{{ spec.area }}</span>
          <span class="same-name-badge">同名草图 ×2</span>
        </div>
        <div class="sketch-name">{{ spec.name }}</div>
        <div class="sketch-meta">
          当前生效：<strong>{{ effectiveLabel(spec.regNo) }}</strong>
          ｜ 绘制 {{ spec.drawnAt }} ｜ {{ spec.owner }}
        </div>
        <div class="sketch-other">
          同名另一测区：{{ spec.sameNameOther.regNo }}（{{ spec.sameNameOther.area }}），不能顶替本件
        </div>
      </button>
    </div>

    <div class="review-main-grid">
      <div class="review-profile-col">
        <div class="review-profile-head">
          <h3>从实际草图查看沿线剖面</h3>
          <p>选中 <strong>{{ selectedSpec.regNo }}（{{ selectedSpec.area }}）</strong> 原件；首次加载若中断，可在本页重试。</p>
        </div>
        <ProfileViewer
          :key="`review-${selectedReg}`"
          :reg-no="selectedReg"
          :initial-version="effectiveVersionCode(selectedReg)"
          button-test-id="review-view-profile"
        />
        <div class="context-links">
          <a
            class="btn primary"
            :href="`/desk.html?sketch=${encodeURIComponent(selectedReg)}&version=${encodeURIComponent(effectiveLabel(selectedReg))}`"
            data-testid="open-atlas-scoped"
          >
            在现场路线图册打开 {{ selectedReg }} 原件
          </a>
          <RouterLink class="btn" :to="`/qacheck?sketch=${selectedReg}`" data-testid="goto-qacheck-context">
            到质量检查办理补测
          </RouterLink>
        </div>
      </div>
      <div class="review-ledger-col">
        <QaLedgerPanel />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'

import ProfileViewer from '@/scenario/ProfileViewer.vue'
import QaLedgerPanel from '@/scenario/QaLedgerPanel.vue'
import { SKETCH_CATALOG, findSketch } from '@/scenario/catalog'
import { effectiveVersionCode, scenario } from '@/scenario/scenario-store'

const selectedReg = ref('SK-W62')
const selectedSpec = findSketch(selectedReg.value) ?? SKETCH_CATALOG[0]

function selectSketch(regNo: string) {
  selectedReg.value = regNo
}

function effectiveLabel(regNo: string): string {
  const code = effectiveVersionCode(regNo)
  const spec = findSketch(regNo)
  return spec?.versions.find((item) => item.code === code)?.label ?? code
}

// 让模板中的 scenario 引用保持响应（QaLedgerPanel 自身也直接使用单例）
void scenario
</script>

<style scoped>
.review-header { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; flex-wrap: wrap; margin: 8px 0 16px; }
.review-header h2 { margin: 0 0 6px; }
.review-header-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.sketch-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; margin-bottom: 16px; }
.sketch-card { text-align: left; background: #fff; border: 2px solid var(--border, #cfdbd5); border-radius: 12px; padding: 14px; cursor: pointer; font: inherit; color: inherit; transition: border-color .15s, box-shadow .15s; }
.sketch-card:hover { border-color: #708c70; }
.sketch-card.selected { border-color: #175849; box-shadow: 0 0 0 3px rgb(23 88 73 / 12%); }
.sketch-card-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sketch-reg { font-family: "IBM Plex Mono", monospace; font-size: 17px; }
.area-badge { background: #e6ede7; color: #163e32; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 600; }
.same-name-badge { background: #fdf0e3; color: #9a5b12; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 600; }
.sketch-name { font-size: 15px; font-weight: 600; margin: 8px 0 4px; }
.sketch-meta { font-size: 12.5px; color: var(--muted, #50665e); }
.sketch-other { font-size: 12px; color: #8a5a17; margin-top: 6px; line-height: 1.6; }
.review-main-grid { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: 16px; align-items: start; }
.review-profile-col { position: sticky; top: 16px; display: grid; gap: 12px; }
.review-profile-head h3 { margin: 0 0 4px; font-size: 16px; }
.review-profile-head p { margin: 0 0 10px; font-size: 12.5px; color: var(--muted, #50665e); line-height: 1.7; }
.context-links { display: flex; gap: 8px; flex-wrap: wrap; }
.review-ledger-col { min-width: 0; }
@media (max-width: 1200px) { .review-main-grid { grid-template-columns: 1fr; } .review-profile-col { position: static; } }
</style>
