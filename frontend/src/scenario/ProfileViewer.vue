<template>
  <div class="profile-viewer" :data-reg="regNo" :data-version="selectedCode">
    <div class="viewer-bar">
      <label v-if="showVersionSelect" class="version-pick">
        <span>剖面版本</span>
        <select v-model="selectedCode" data-testid="profile-version-select">
          <option v-for="item in versions" :key="item.code" :value="item.code">
            {{ item.label }}{{ item.pending ? '（待生效）' : '' }}{{ item.code === effectiveCode ? '（当前生效）' : '' }}
          </option>
        </select>
      </label>
      <button
        id="vue-view-profile"
        class="btn primary"
        type="button"
        :data-testid="buttonTestId"
        :disabled="loading"
        @click="load"
      >
        {{ loading ? `剖面加载中（第 ${attempts + 1} 次）…` : '查看沿线剖面' }}
      </button>
      <button
        v-if="status === 'error'"
        class="btn"
        type="button"
        data-testid="profile-retry-button"
        @click="load"
      >
        重试
      </button>
    </div>

    <p v-if="status === 'idle'" class="viewer-hint" data-testid="profile-idle-hint">
      剖面资源按需加载：点击「查看沿线剖面」之前不会发起任何剖面资源请求。
    </p>
    <p v-if="status === 'loading'" class="viewer-status loading" role="status" data-testid="profile-loading">
      正在从草图原件加载 {{ regNo }} {{ selectedLabel }} 剖面（第 {{ attempts + 1 }} 次尝试）…
    </p>
    <p v-if="status === 'error'" class="viewer-status error" role="alert" data-testid="profile-error">
      剖面加载中断：{{ errorMessage }} 连接恢复后可在本页点击「重试」，仍打开 {{ regNo }} 原件。
    </p>

    <div v-if="artifact && status === 'ok'" class="profile-artifact" data-testid="profile-artifact">
      <h4 class="artifact-title">{{ artifact.title || `${artifact.surveyArea}沿线剖面` }}</h4>
      <p class="artifact-meta">
        <span>草图登记号：<strong data-testid="artifact-reg">{{ artifact.sketchRegNo }}</strong></span>
        <span>测区：<strong>{{ artifact.surveyArea }}</strong></span>
        <span>草图名称：{{ artifact.sketchName }}</span>
        <span>版本：<strong data-testid="artifact-version">{{ artifact.versionLabel }}</strong></span>
        <span v-if="artifact.datum">高程基准：{{ artifact.datum }}</span>
      </p>
      <ol class="segment-list" data-testid="segment-list">
        <li v-for="seg in artifact.segments" :key="seg.name" :data-segment="seg.name" data-testid="segment-row">
          <strong>{{ seg.name }}：</strong>{{ seg.start }} 至 {{ seg.finish }} {{ seg.unit || '米' }}<span v-if="seg.note">（{{ seg.note }}）</span>
        </li>
      </ol>
      <table v-if="hasDetail" class="segment-table">
        <thead>
          <tr><th>段名</th><th>里程（米）</th><th>高程起→止（米）</th><th>注记</th></tr>
        </thead>
        <tbody>
          <tr v-for="seg in artifact.segments" :key="`t-${seg.name}`">
            <td>{{ seg.name }}</td>
            <td>{{ seg.chainageFrom ?? '—' }} → {{ seg.chainageTo ?? '—' }}</td>
            <td>{{ seg.elevFrom ?? '—' }} → {{ seg.elevTo ?? '—' }}</td>
            <td>{{ seg.note ?? '—' }}</td>
          </tr>
        </tbody>
      </table>
      <ul v-if="artifact.reviewChecks && !compact" class="review-checks">
        <li v-for="check in artifact.reviewChecks" :key="check">{{ check }}</li>
      </ul>
      <p v-if="artifact.revisionNote" class="revision-note">版本说明：{{ artifact.revisionNote }}</p>
      <p class="resource-line" data-testid="profile-resource">
        实际剖面资源：<code>{{ resource }}</code>（第 {{ attempts }} 次尝试成功{{ attempts > 1 ? '，首次中断的失败请求未留档' : '' }}）
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import { SKETCH_BY_REG, type ProfileArtifact, type VersionCode } from '@/scenario/catalog'
import { fetchProfileArtifact } from '@/scenario/profile-client'
import { recordReceipt, writePendingQa } from '@/scenario/receipts'
import { effectiveVersionCode } from '@/scenario/scenario-store'

const props = withDefaults(
  defineProps<{
    regNo: string
    initialVersion?: string
    showVersionSelect?: boolean
    compact?: boolean
    buttonTestId?: string
    source?: 'vue-viewer' | 'atlas-desk'
  }>(),
  {
    initialVersion: undefined,
    showVersionSelect: true,
    compact: false,
    buttonTestId: 'review-view-profile',
    source: 'vue-viewer',
  },
)

const emit = defineEmits<{
  loaded: [payload: { artifact: ProfileArtifact; resource: string; attempts: number }]
}>()

const spec = computed(() => SKETCH_BY_REG.get(props.regNo))
const effectiveCode = computed<VersionCode>(() => effectiveVersionCode(props.regNo))
const versions = computed(() => spec.value?.versions ?? [])
const selectedCode = ref<VersionCode>(
  (props.initialVersion as VersionCode | undefined) ?? effectiveCode.value,
)
const selectedLabel = computed(
  () => versions.value.find((item) => item.code === selectedCode.value)?.label ?? selectedCode.value,
)

const status = ref<'idle' | 'loading' | 'ok' | 'error'>('idle')
const loading = ref(false)
const attempts = ref(0)
const artifact = ref<ProfileArtifact | null>(null)
const resource = ref('')
const errorMessage = ref('')
const hasDetail = computed(() =>
  Boolean(artifact.value?.segments.some((seg) => seg.chainageFrom != null || seg.elevFrom != null)),
)

async function load() {
  if (loading.value) return
  loading.value = true
  status.value = 'loading'
  errorMessage.value = ''
  attempts.value += 1
  const attempt = attempts.value
  try {
    const result = await fetchProfileArtifact(props.regNo, selectedCode.value)
    artifact.value = result.artifact
    resource.value = result.resource
    status.value = 'ok'
    recordReceipt({
      regNo: props.regNo,
      versionCode: selectedCode.value,
      resource: result.resource,
      ok: true,
      attempts: attempt,
      at: new Date().toISOString(),
    })
    writePendingQa({
      sketchRegNo: props.regNo,
      versionCode: selectedCode.value,
      versionLabel: result.artifact.versionLabel,
      profileResource: result.resource,
      attempts: attempt,
      loadedAt: new Date().toISOString(),
      source: props.source,
    })
    emit('loaded', { artifact: result.artifact, resource: result.resource, attempts: attempt })
  } catch (error) {
    status.value = 'error'
    errorMessage.value = error instanceof Error ? error.message : '未知加载错误'
    recordReceipt({
      regNo: props.regNo,
      versionCode: selectedCode.value,
      resource: `profiles/profile-${props.regNo}-${selectedCode.value}.json`,
      ok: false,
      attempts: attempt,
      error: errorMessage.value,
      at: new Date().toISOString(),
    })
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.profile-viewer {
  border: 1px solid var(--border, #cfdbd5);
  border-radius: 10px;
  background: #fff;
  padding: 14px;
}
.viewer-bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.version-pick { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted, #50665e); }
.version-pick select { font: inherit; padding: 6px 8px; border: 1px solid #9eafa4; border-radius: 6px; }
.viewer-hint { font-size: 12px; color: var(--muted, #50665e); margin: 10px 0 0; }
.viewer-status { font-size: 13px; margin: 10px 0 0; padding: 8px 10px; border-radius: 6px; }
.viewer-status.loading { background: #eef4ff; color: #1d4ed8; }
.viewer-status.error { background: #fef3f2; color: #b42318; border: 1px solid #fecdca; }
.profile-artifact { margin-top: 12px; border-top: 1px dashed var(--border, #cfdbd5); padding-top: 10px; }
.artifact-title { margin: 0 0 6px; font-size: 16px; }
.artifact-meta { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12.5px; color: #344e40; margin: 0 0 10px; }
.segment-list { margin: 0; padding-left: 20px; display: grid; gap: 6px; }
.segment-list li { font-size: 13.5px; }
.segment-table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12.5px; }
.segment-table th, .segment-table td { border: 1px solid var(--border, #cfdbd5); padding: 6px 8px; text-align: left; }
.segment-table th { background: #e6ede7; }
.review-checks { margin: 10px 0 0; padding-left: 18px; font-size: 12.5px; color: #344e40; display: grid; gap: 4px; }
.revision-note { font-size: 12px; color: #8a5a17; background: #fdf6e9; border-radius: 6px; padding: 6px 8px; }
.resource-line { font-size: 12px; color: var(--muted, #50665e); margin: 10px 0 0; }
.resource-line code { background: #f0f2f5; padding: 1px 5px; border-radius: 4px; }
</style>
