<template>
  <section class="qa-ledger" data-testid="qa-ledger-panel" aria-label="质量检查台账与补测办理">
    <header class="qa-ledger-head">
      <div>
        <h3>剖面复核 · 质量检查台账回写</h3>
        <p>
          补测按实际查阅并核对的<strong>草图登记号 + 生效版本</strong>受理；北岭 SK-B101 与西台 SK-W62
          为同名草图，跨测区不得顶替。复核结果回写台账并与原单关联，版本更正不另开补测单。
        </p>
      </div>
      <div class="qa-summary">
        <span class="qa-chip">补测单 {{ scenario.supplements.length }}</span>
        <span class="qa-chip">已办结 {{ completedCount }}</span>
        <span class="qa-chip warn">缺版本复核 {{ missingCount }}</span>
      </div>
    </header>

    <div class="qa-grid">
      <!-- 左：受理补测 / 回写台账 -->
      <div class="qa-col">
        <form class="qa-card" data-testid="supplement-form" @submit.prevent="submitSupplement">
          <h4>办理原测区补测（受理并回写台账）</h4>
          <label class="qa-field">
            <span>实际查阅的草图登记号</span>
            <select v-model="form.regNo" data-testid="supplement-sketch" @change="onSketchChange">
              <option v-for="spec in SKETCH_CATALOG" :key="spec.regNo" :value="spec.regNo">
                {{ spec.regNo }} · {{ spec.area }} · {{ spec.name }}
              </option>
            </select>
          </label>
          <p class="collision-note" data-testid="collision-note">
            同名草图提示：{{ formSpec.regNo }}（{{ formSpec.area }}）与
            {{ formSpec.sameNameOther.regNo }}（{{ formSpec.sameNameOther.area }}）同名；
            本单只认 {{ formSpec.regNo }} 原件。
          </p>
          <label class="qa-field">
            <span>实际核对的生效版本</span>
            <select v-model="form.versionCode" data-testid="supplement-version" @change="onVersionChange">
              <option v-for="v in formSpec.versions" :key="v.code" :value="v.code">
                {{ v.label }}{{ v.pending ? '（待生效）' : '' }}{{ v.code === effectiveVersionCode(form.regNo) ? '（当前生效）' : '' }}
              </option>
            </select>
          </label>
          <label class="qa-field">
            <span>实际使用的剖面资源（完成补测只保留这一份）</span>
            <input v-model="form.profileResource" data-testid="supplement-profile" readonly />
          </label>
          <label class="qa-field">
            <span>关联质量检查原单</span>
            <select v-model="form.originalQaNo" data-testid="supplement-original">
              <option v-for="row in originalQaRows" :key="String(row.id)" :value="String(row['登记编号'])">
                {{ row['登记编号'] }} · {{ row['检查项'] }}
              </option>
            </select>
          </label>
          <div class="qa-field-row">
            <label class="qa-field">
              <span>复核员</span>
              <input v-model="form.reviewer" data-testid="supplement-reviewer" />
            </label>
            <label class="qa-field">
              <span>经办人</span>
              <input v-model="form.claimant" data-testid="supplement-claimant" />
            </label>
          </div>
          <label class="qa-field">
            <span>剖面复核意见（回写台账）</span>
            <textarea v-model="form.opinion" rows="4" data-testid="supplement-opinion" required></textarea>
          </label>

          <details class="qa-check" open>
            <summary>打开该草图沿线剖面核对高程（按需加载，点击后才请求资源）</summary>
            <ProfileViewer
              :key="`${form.regNo}-${form.versionCode}`"
              :reg-no="form.regNo"
              :initial-version="form.versionCode"
              :show-version-select="false"
              button-test-id="qa-profile-view"
              @loaded="onProfileLoaded"
            />
          </details>

          <div class="qa-actions">
            <button class="btn primary" type="submit" data-testid="create-supplement">
              受理补测并回写质量检查台账
            </button>
            <span v-if="formMessage" class="qa-form-msg" :class="formMessage.ok ? 'ok' : 'err'" data-testid="supplement-message">
              {{ formMessage.text }}
            </span>
          </div>
        </form>

        <!-- 按原件查回意见 -->
        <div class="qa-card lookup-card">
          <h4>按草图原件查回已写入意见</h4>
          <div class="lookup-bar">
            <input v-model="lookupReg" data-testid="lookup-reg" placeholder="输入草图登记号，如 SK-B101" />
            <button class="btn" type="button" data-testid="lookup-opinions" @click="runLookup">查回原件意见</button>
          </div>
          <ul class="lookup-results" data-testid="lookup-results">
            <li v-for="review in lookupResults" :key="review.id" :data-testid="`lookup-review-${review.id}`">
              <div class="review-head">
                <strong>{{ review.sketchRegNo }}</strong> · {{ review.area }} · {{ review.versionLabel }}
                <code>{{ review.profileResource }}</code>
              </div>
              <p>{{ review.opinion }}</p>
              <div class="review-meta">{{ review.reviewer }} · {{ formatTime(review.createdAt) }} · 意见号 {{ review.id }}</div>
            </li>
            <li v-if="!lookupResults.length" class="empty-hint">该登记号下暂无已写入意见。</li>
          </ul>
        </div>
      </div>

      <!-- 右：补测单台账 -->
      <div class="qa-col">
        <div class="qa-card orders-card">
          <h4>补测单台账（北岭原单与西台新单独立保留）</h4>
          <article
            v-for="order in scenario.supplements"
            :key="order.id"
            class="order-card"
            :class="{ active: selectedOrderId === order.id }"
            :id="`order-card-${order.id}`"
            :data-testid="`order-${order.id}`"
          >
            <header class="order-head">
              <div>
                <strong class="order-id">{{ order.id }}</strong>
                <span class="status-badge" :data-status="order.status" data-testid="order-status">{{ order.status }}</span>
              </div>
              <button class="link" type="button" :data-testid="`continue-${order.id}`" @click="continueOrder(order)">
                从原单继续办理
              </button>
            </header>
            <dl class="order-facts">
              <dt>测区 / 原件</dt>
              <dd>{{ order.area }} · {{ order.sketchRegNo }}（{{ order.sketchName }}）</dd>
              <dt>实际核对版本</dt>
              <dd data-testid="order-checked-version">{{ order.versionLabel }}（受理时生效版本，不随后续版本改写）</dd>
              <dt>经办人 / 领用时间</dt>
              <dd>{{ order.claimant }} · {{ formatTime(order.claimedAt) }}</dd>
              <dt>关联原单</dt>
              <dd>
                <span data-testid="order-original-link">{{ order.originalQaNo }}</span>
                <span v-if="order.ledgerRowId"> · 台账回写记录 #{{ order.ledgerRowId }}</span>
              </dd>
              <dt>实际使用剖面</dt>
              <dd>
                <span v-for="resource in order.usedProfiles" :key="resource" class="profile-chip" data-testid="used-profile">
                  {{ resource }}
                </span>
                <span v-if="!order.usedProfiles.length" class="empty-hint">无</span>
              </dd>
            </dl>

            <div v-if="order.missingReviews.length" class="missing-box" data-testid="missing-reviews">
              <p v-for="item in order.missingReviews" :key="item.versionCode" class="missing-item">
                ⚠ 还缺复核：<strong>{{ item.versionLabel }}</strong> —— {{ item.reason }}
              </p>
              <div v-for="item in order.missingReviews" :key="`draft-${item.versionCode}`" class="missing-form">
                <textarea
                  v-model="extraReviewDrafts[`${order.id}:${item.versionCode}`]"
                  rows="2"
                  :placeholder="`登记 ${order.sketchRegNo} ${item.versionLabel} 剖面复核意见`"
                  :data-testid="`extra-review-input-${order.id}-${item.versionCode}`"
                ></textarea>
                <button
                  class="btn"
                  type="button"
                  :data-testid="`add-review-${order.id}-${item.versionCode}`"
                  @click="registerMissingReview(order, item.versionCode, item.versionLabel)"
                >
                  登记{{ item.versionLabel }}复核
                </button>
              </div>
            </div>

            <ul v-if="orderReviewList(order).length" class="order-reviews">
              <li v-for="review in orderReviewList(order)" :key="review.id">
                <div class="review-head">
                  意见 {{ review.id }} · {{ review.versionLabel }} · <code>{{ review.profileResource }}</code>
                </div>
                <p>{{ review.opinion }}</p>
                <div class="review-meta">{{ review.reviewer }} · {{ formatTime(review.createdAt) }}</div>
              </li>
            </ul>

            <ul v-if="order.lateRequests.length" class="late-list" data-testid="late-requests">
              <li v-for="(record, idx) in order.lateRequests" :key="idx">
                🕒 迟到请求已归档（{{ formatTime(record.at) }}）：{{ record.note }}
              </li>
            </ul>

            <div class="order-actions">
              <button
                v-if="order.sketchRegNo === 'SK-B101' && effectiveVersionCode('SK-B101') === 'v3'"
                class="btn"
                type="button"
                data-testid="activate-v4"
                @click="activateV4"
              >
                绘图员确认第四版生效
              </button>
              <button
                v-if="order.sketchRegNo === 'SK-B101'"
                class="btn ghost"
                type="button"
                :data-testid="`late-${order.id}`"
                @click="simulateLate(order)"
              >
                模拟北岭旧请求迟到
              </button>
              <button
                v-if="order.status !== '已办结'"
                class="btn primary"
                type="button"
                :data-testid="`complete-${order.id}`"
                @click="finishOrder(order)"
              >
                办结补测单
              </button>
              <span v-else class="done-mark" data-testid="order-completed">已办结 · {{ formatTime(order.completedAt ?? '') }}</span>
            </div>
          </article>
        </div>

        <div class="qa-card writes-card">
          <h4>质量检查台账回写记录</h4>
          <table class="writes-table">
            <thead>
              <tr><th>台账编号</th><th>补测单</th><th>原件/版本</th><th>实际剖面</th><th>时间</th></tr>
            </thead>
            <tbody>
              <tr v-for="write in scenario.ledgerWrites" :key="write.id" data-testid="ledger-write-row">
                <td>{{ write.ledgerQaNo }}<br /><small>原单 {{ write.originalQaNo }}</small></td>
                <td>{{ write.orderId }}</td>
                <td>{{ write.sketchRegNo }} · {{ write.versionLabel }}</td>
                <td><code>{{ write.profileResource }}</code></td>
                <td>{{ formatTime(write.at) }}</td>
              </tr>
              <tr v-if="!scenario.ledgerWrites.length">
                <td colspan="5" class="empty-hint">尚无回写；受理西台补测后在此留痕。</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'

import { listEntries } from '@/api/local-service'
import ProfileViewer from '@/scenario/ProfileViewer.vue'
import {
  SKETCH_CATALOG,
  artifactResource,
  findSketch,
  normalizeVersion,
  type ProfileArtifact,
  type VersionCode,
} from '@/scenario/catalog'
import { readPendingQa } from '@/scenario/receipts'
import {
  activateSketchVersion,
  addOrderReview,
  completeOrder,
  createSupplement,
  deliverLateRequest,
  effectiveVersionCode,
  retrieveOpinionsByOriginal,
  scenario,
  type SupplementOrder,
} from '@/scenario/scenario-store'

const route = useRoute()

const form = reactive({
  regNo: 'SK-W62',
  versionCode: 'v3' as VersionCode,
  profileResource: artifactResource('SK-W62', 'v3'),
  originalQaNo: 'QACH-XT-2026-062',
  reviewer: '林岚（复核员）',
  claimant: '周屹（经办人）',
  opinion: '',
})
const formMessage = ref<{ ok: boolean; text: string } | null>(null)
const selectedOrderId = ref<string>('BC-BL-2026-014')
const lookupReg = ref('SK-B101')
const extraReviewDrafts = reactive<Record<string, string>>({})

const formSpec = computed(() => findSketch(form.regNo) ?? SKETCH_CATALOG[0])
const originalQaRows = computed(() => listEntries('qacheck').items)
const completedCount = computed(() => scenario.supplements.filter((o) => o.status === '已办结').length)
const missingCount = computed(() =>
  scenario.supplements.reduce((sum, o) => sum + o.missingReviews.length, 0),
)
const lookupResults = computed(() => retrieveOpinionsByOriginal(lookupReg.value))

function defaultOpinion(regNo: string, code: VersionCode): string {
  const spec = findSketch(regNo)
  const label = spec?.versions.find((v) => v.code === code)?.label ?? code
  const area = spec?.area ?? ''
  return `已打开${area} ${regNo} ${label}草图原件，沿剖面逐段核对高程与注记，剖面资源 ${artifactResource(regNo, code)} 加载成功（含中断后重试），核对结果与原件一致，同意办理原测区补测并回写质量检查台账。`
}

function syncFormFromSelection() {
  const code = normalizeVersion(form.versionCode) ?? effectiveVersionCode(form.regNo)
  form.versionCode = code
  form.profileResource = artifactResource(form.regNo, code)
  const spec = findSketch(form.regNo)
  if (spec) form.originalQaNo = spec.originalQaNo
  form.opinion = defaultOpinion(form.regNo, code)
}

function onSketchChange() {
  const code = effectiveVersionCode(form.regNo)
  form.versionCode = code
  syncFormFromSelection()
}

function onVersionChange() {
  syncFormFromSelection()
}

function onProfileLoaded(payload: { artifact: ProfileArtifact; resource: string; attempts: number }) {
  form.profileResource = payload.resource
  form.opinion = defaultOpinion(form.regNo, form.versionCode)
}

function submitSupplement() {
  formMessage.value = null
  const result = createSupplement({
    regNo: form.regNo,
    version: form.versionCode,
    reviewer: form.reviewer,
    claimant: form.claimant,
    opinion: form.opinion,
    profileResource: form.profileResource,
    originalQaNo: form.originalQaNo,
  })
  formMessage.value = { ok: result.created, text: result.message }
  selectedOrderId.value = result.order.id
}

function continueOrder(order: SupplementOrder) {
  selectedOrderId.value = order.id
  document.getElementById(`order-card-${order.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

function activateV4() {
  activateSketchVersion('SK-B101', 'v4')
  selectedOrderId.value = 'BC-BL-2026-014'
}

function simulateLate(order: SupplementOrder) {
  deliverLateRequest(order.id)
}

function registerMissingReview(order: SupplementOrder, code: VersionCode, label: string) {
  const key = `${order.id}:${code}`
  const opinion = extraReviewDrafts[key]?.trim()
  if (!opinion) {
    extraReviewDrafts[key] = `已补看 ${order.sketchRegNo} ${label} 剖面并逐段核对修正高程，同意该版本复核通过。`
    return
  }
  addOrderReview(order.id, { version: code, opinion, reviewer: form.reviewer })
  extraReviewDrafts[key] = ''
}

function finishOrder(order: SupplementOrder) {
  completeOrder(order.id)
}

function orderReviewList(order: SupplementOrder) {
  return scenario.reviews.filter((review) => order.reviewIds.includes(review.id))
}

function runLookup() {
  // computed 已随响应式状态更新；这里仅触发输入校验/滚动反馈
  lookupReg.value = lookupReg.value.trim().toUpperCase()
}

function formatTime(value: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

onMounted(() => {
  const query = route.query
  const pending = readPendingQa()
  const reg = String(query.sketch ?? pending?.sketchRegNo ?? 'SK-W62')
  if (findSketch(reg)) form.regNo = reg
  const code = normalizeVersion(String(query.version ?? pending?.versionCode ?? '')) ?? effectiveVersionCode(form.regNo)
  form.versionCode = code
  form.profileResource = String(
    query.profile ?? pending?.profileResource ?? artifactResource(form.regNo, code),
  )
  const spec = findSketch(form.regNo)
  form.originalQaNo = String(query.originalQaNo ?? spec?.originalQaNo ?? form.originalQaNo)
  form.opinion = defaultOpinion(form.regNo, form.versionCode)
  if (typeof query.lookup === 'string' && query.lookup) lookupReg.value = query.lookup
})
</script>

<style scoped>
.qa-ledger { background: transparent; margin: 16px 0 22px; }
.qa-ledger-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; margin-bottom: 12px; }
.qa-ledger-head h3 { margin: 0 0 6px; font-size: 18px; }
.qa-ledger-head p { margin: 0; font-size: 12.5px; color: var(--muted, #50665e); max-width: 820px; line-height: 1.7; }
.qa-summary { display: flex; gap: 8px; flex-wrap: wrap; }
.qa-chip { background: #e6ede7; color: #163e32; border-radius: 999px; padding: 4px 12px; font-size: 12.5px; font-weight: 600; }
.qa-chip.warn { background: #fdf0e3; color: #9a5b12; }
.qa-grid { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 14px; align-items: start; }
.qa-col { display: grid; gap: 14px; min-width: 0; }
.qa-card { background: #fff; border: 1px solid var(--border, #cfdbd5); border-radius: 12px; padding: 16px; }
.qa-card h4 { margin: 0 0 12px; font-size: 15px; }
.qa-field { display: block; margin-bottom: 10px; }
.qa-field > span { display: block; font-size: 12px; color: var(--muted, #50665e); margin-bottom: 4px; }
.qa-field input, .qa-field select, .qa-field textarea, .lookup-bar input, .missing-form textarea {
  width: 100%; box-sizing: border-box; font: inherit; border: 1px solid #9eafa4; border-radius: 6px; padding: 8px;
}
.qa-field textarea { resize: vertical; }
.qa-field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.collision-note { font-size: 12px; color: #8a5a17; background: #fdf6e9; border: 1px solid #f0dfb8; border-radius: 6px; padding: 7px 9px; margin: 0 0 10px; line-height: 1.6; }
.qa-check { margin: 4px 0 12px; }
.qa-check summary { cursor: pointer; font-size: 13px; color: #175849; font-weight: 600; margin-bottom: 8px; }
.qa-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.qa-form-msg { font-size: 12.5px; }
.qa-form-msg.ok { color: #16794c; }
.qa-form-msg.err { color: #b42318; }
.lookup-bar { display: flex; gap: 8px; }
.lookup-bar input { flex: 1; }
.lookup-results { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 10px; }
.lookup-results li { border: 1px solid var(--border, #cfdbd5); border-radius: 8px; padding: 10px; background: #fafbfc; }
.review-head { font-size: 12.5px; color: #344e40; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.review-head code, .profile-chip, .writes-table code { background: #eef2f7; border-radius: 4px; padding: 1px 6px; font-size: 11.5px; word-break: break-all; }
.lookup-results p, .order-reviews p { margin: 6px 0; font-size: 13px; line-height: 1.7; }
.review-meta { font-size: 11.5px; color: var(--muted, #50665e); }
.order-card { border: 1px solid var(--border, #cfdbd5); border-radius: 10px; padding: 12px; margin-bottom: 12px; background: #fcfdfc; }
.order-card.active { border-color: #175849; box-shadow: 0 0 0 2px rgb(23 88 73 / 12%); }
.order-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; }
.order-id { font-family: "IBM Plex Mono", monospace; font-size: 14px; }
.status-badge { margin-left: 8px; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 600; background: #eef2f7; color: #475569; }
.status-badge[data-status='已领用'] { background: #e0e7ff; color: #3730a3; }
.status-badge[data-status='办理中'] { background: #e0f2fe; color: #075985; }
.status-badge[data-status='待复核'] { background: #fef3c7; color: #92400e; }
.status-badge[data-status='已办结'] { background: #dcfce7; color: #166534; }
.order-facts { display: grid; grid-template-columns: 118px 1fr; gap: 4px 10px; margin: 0; font-size: 12.5px; }
.order-facts dt { color: var(--muted, #50665e); }
.order-facts dd { margin: 0; color: #1f2937; }
.profile-chip { display: inline-block; margin: 2px 4px 2px 0; }
.missing-box { margin-top: 10px; background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 8px 10px; }
.missing-item { margin: 0 0 6px; font-size: 12.5px; color: #9a3412; }
.missing-form { display: flex; gap: 8px; align-items: flex-start; margin-top: 6px; }
.missing-form textarea { flex: 1; }
.order-reviews { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 8px; }
.order-reviews li { border-left: 3px solid #175849; background: #f4f8f5; border-radius: 0 8px 8px 0; padding: 8px 10px; }
.late-list { margin: 8px 0 0; padding-left: 18px; font-size: 12px; color: #7c4a12; display: grid; gap: 4px; }
.order-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.done-mark { font-size: 12.5px; color: #166534; font-weight: 600; align-self: center; }
.writes-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.writes-table th, .writes-table td { border: 1px solid var(--border, #cfdbd5); padding: 6px 8px; text-align: left; vertical-align: top; }
.writes-table th { background: #e6ede7; }
.empty-hint { color: var(--muted, #50665e); font-size: 12.5px; }
@media (max-width: 1100px) { .qa-grid { grid-template-columns: 1fr; } }
</style>
