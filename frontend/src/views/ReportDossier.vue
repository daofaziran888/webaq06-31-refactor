<template>
  <section class="page dossier">
    <header class="page-head">
      <div>
        <h2>报告证据包</h2>
        <p class="page-desc">从报告相关记录摘录证据，复核后签发公开副本。</p>
      </div>
      <RouterLink to="/dossier/intake">报告来件登记</RouterLink>
    </header>
    <label class="filter-item">报告编号
      <select v-model="report">
        <option v-for="row in reports" :key="row.id" :value="String(row['报告编号'])">{{ row['报告编号'] }} · {{ row['报告标题'] }}</option>
      </select>
    </label>
    <form v-if="report" class="evidence-form" @submit.prevent="addSection">
      <h3>选取业务记录</h3>
      <label>证据类型 <select v-model="kind"><option v-for="(item, name) in evidenceKinds" :key="name" :value="name">{{ item.label }}</option></select></label>
      <label>来源条目 <select v-model="source" required>
        <option value="">选择同报告条目</option>
        <option v-for="row in availableRows" :key="row.id" :value="String(row.id)">{{ row[evidenceKinds[kind].title] }} · {{ row[evidenceKinds[kind].detail] }}</option>
      </select></label>
      <label>使用范围 <select v-model="audience"><option value="review">内部复核</option><option value="public">公开副本</option></select></label>
      <label>证据说明 <textarea v-model="body" placeholder="支持段落和重点标记" required></textarea></label>
      <button class="btn primary" type="submit">加入复核材料</button>
    </form>
    <p role="status">{{ message }}</p>
    <section aria-label="复核材料">
      <h3>复核材料</h3>
      <p v-if="!dossier.sectionList.length">本报告还没有复核材料。</p>
      <article v-for="item in dossier.sectionList" :key="item.id" class="evidence-card">
        <h4>{{ evidenceKinds[item.kind].label }} · {{ item.title }}</h4>
        <p>{{ item.audience === 'public' ? '公开副本' : '内部复核' }} · {{ decisions[item.decision] }}</p>
        <DossierContent :body="item.body" audience="review" />
        <button class="btn" type="button" @click="decide(item.id, 'accepted')">确认材料</button>
        <button class="btn" type="button" @click="decide(item.id, 'returned')">退回材料</button>
      </article>
    </section>
    <section aria-label="公开预览">
      <h3>公开预览</h3>
      <p v-if="!publicSections.length">暂无可签发的公开证据。</p>
      <article v-for="item in publicSections" :key="item.id" class="evidence-card">
        <h4>{{ item.title }}</h4>
        <DossierContent :body="item.body" audience="public" />
      </article>
      <p class="hint">签发须先在下方提交签发办理，预览与下载的独立 HTML 共用同一公开格式。</p>
    </section>
    <section aria-label="签发办理">
      <h3>签发办理</h3>
      <form class="case-form" @submit.prevent="openCase">
        <label>本次办理来件编号 <input v-model="caseReference" required placeholder="例如 HD-0911" /></label>
        <button class="btn primary" type="submit">提交签发办理</button>
      </form>
      <p v-if="!dossier.cases.length">本报告还没有签发办理。</p>
      <article v-for="issueCase in dossierCases" :key="issueCase.id" class="evidence-card">
        <h4>{{ issueCase.reference }} · {{ caseStates[issueCase.state] }}</h4>
        <p>主管确认：
          <span v-if="hasConfirmation(issueCase, 'approvedStatement')">旧版文字可立即出具（已记录）</span>
          <span v-else>核准说明未记录</span>
          ；
          <span v-if="hasConfirmation(issueCase, 'takeoverUpdate')">更新草稿可接办（已记录）</span>
          <span v-else>更新接办未记录</span>
        </p>
        <p v-if="issueCase.state === 'reviewing'">更新复审：剩余 {{ caseReviewPending(dossier, issueCase) }} 条待重新确认。</p>
        <p v-if="issueCase.state === 'fulfilled' && issueCaseEdition(dossier, issueCase)">
          本次办理已兑付第 {{ issueCaseEdition(dossier, issueCase)?.number }} 版，可在签发记录下载。
        </p>
        <template v-if="issueCase.state === 'open'">
          <button class="btn" type="button" :disabled="hasConfirmation(issueCase, 'approvedStatement')" @click="record(issueCase.id, 'approvedStatement')">登记核准说明确认</button>
          <button class="btn" type="button" :disabled="hasConfirmation(issueCase, 'takeoverUpdate')" @click="record(issueCase.id, 'takeoverUpdate')">登记更新接办确认</button>
          <button class="btn primary" type="button" :disabled="!hasConfirmation(issueCase, 'approvedStatement')" @click="fulfill(issueCase.id)">兑付核准说明</button>
          <button class="btn primary" type="button" :disabled="!hasConfirmation(issueCase, 'takeoverUpdate')" @click="takeOver(issueCase.id)">交更新复审</button>
        </template>
        <template v-else-if="issueCase.state === 'reviewing'">
          <button class="btn primary" type="button" :disabled="caseReviewPending(dossier, issueCase) > 0" @click="completeReview(issueCase.id)">复审确认并出件</button>
          <p class="hint">复审确认前本办理不生成版次，档案员领不到文件。</p>
        </template>
      </article>
    </section>
    <section aria-label="签发记录">
      <h3>签发记录</h3>
      <p v-if="!dossier.editions.length">本报告尚未签发。</p>
      <article v-for="edition in dossier.editions" :key="edition.number" class="evidence-card">
        <h4>第 {{ edition.number }} 版 · {{ edition.state === 'issued' ? '已签发' : '已归档' }}</h4>
        <p>含 {{ edition.sections.length }} 条证据</p>
        <button class="btn" type="button" @click="download(edition)">下载公开副本</button>
        <button v-if="edition.state === 'issued'" class="btn" type="button" @click="archive(edition.number)">归档此版本</button>
      </article>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { listRows } from '@/data/local-store'
import DossierContent from './DossierContent.vue'
import { publicEditionDocument } from '@/dossier/edition'
import {
  addEvidence,
  archiveEdition,
  caseReviewPending,
  completeReviewedIssueCase,
  confirmApprovedStatement,
  confirmTakeoverUpdate,
  eligibleSections,
  evidenceKinds,
  fulfillIssueCase,
  issueCaseEdition,
  openIssueCase,
  readDossier,
  saveDossier,
  takeOverIssueCase,
} from '@/dossier/records'
import type { Edition, EvidenceKind, IssueCase, IssueConfirmation, Section } from '@/dossier/records'

const reports = listRows('report')
const report = ref(String(reports[0]?.['报告编号'] ?? ''))
const kind = ref<EvidenceKind>('indicator')
const source = ref('')
const body = ref('')
const audience = ref<Section['audience']>('review')
const caseReference = ref('')
const dossier = ref(readDossier(report.value))
const message = ref('')
const decisions = { pending: '待复核', accepted: '已确认', returned: '已退回' }
const caseStates: Record<IssueCase['state'], string> = {
  open: '待办理',
  reviewing: '更新复审中',
  fulfilled: '已办结',
}
const availableRows = computed(() => listRows(kind.value).filter(row => String(row['报告编号'] ?? '') === report.value))
const publicSections = computed(() => eligibleSections(dossier.value))
const dossierCases = computed(() => [...dossier.value.cases].reverse())

watch(kind, () => { source.value = '' })
watch(report, value => {
  dossier.value = readDossier(value)
  source.value = ''
  body.value = ''
  caseReference.value = ''
  message.value = ''
})

function persist(next: typeof dossier.value, status: string) {
  saveDossier(report.value, next)
  dossier.value = next
  message.value = status
}

function run(action: () => typeof dossier.value, status: string) {
  try {
    persist(action(), status)
  } catch (error) {
    message.value = error instanceof Error ? error.message : '操作未保存。'
  }
}

function addSection() {
  const row = availableRows.value.find(item => String(item.id) === source.value)
  if (!row) return
  run(() => addEvidence(dossier.value, kind.value, row, body.value, audience.value), '材料已加入复核。')
  body.value = ''
}

function decide(id: string, decision: Section['decision']) {
  const sectionList = dossier.value.sectionList.map(section => section.id === id ? { ...section, decision } : section)
  run(() => ({ ...dossier.value, sectionList }), decisions[decision])
}

function hasConfirmation(issueCase: IssueCase, kind: IssueConfirmation['kind']): boolean {
  return issueCase.confirmations.some(item => item.kind === kind)
}

function openCase() {
  run(() => openIssueCase(dossier.value, caseReference.value), '签发办理已提交。')
  caseReference.value = ''
}

function record(caseId: string, kind: IssueConfirmation['kind']) {
  run(
    () => kind === 'approvedStatement'
      ? confirmApprovedStatement(dossier.value, caseId)
      : confirmTakeoverUpdate(dossier.value, caseId),
    '主管确认已登记。',
  )
}

function fulfill(caseId: string) {
  run(() => fulfillIssueCase(dossier.value, caseId), '核准说明已按冻结范围兑付。')
}

function takeOver(caseId: string) {
  run(() => takeOverIssueCase(dossier.value, caseId), '本次申请已交更新复审，复审前不生成版次。')
}

function completeReview(caseId: string) {
  run(() => completeReviewedIssueCase(dossier.value, caseId), '更新复审已确认，本次办理已出件。')
}

function archive(number: number) {
  run(() => archiveEdition(dossier.value, number), `第 ${number} 版已归档。`)
}

function download(edition: Edition) {
  const blob = new Blob([publicEditionDocument(report.value, edition)], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `公开证据包-第${edition.number}版.html`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
</script>

<style scoped>
.dossier { display: grid; gap: 1rem; }
.evidence-form { display: grid; gap: .6rem; justify-items: start; }
.evidence-form label { display: flex; gap: .6rem; align-items: start; }
.evidence-form textarea { width: min(38rem, 65vw); min-height: 5rem; }
.evidence-card { border: 1px solid #c3c8d2; padding: .8rem; margin: .5rem 0; }
.evidence-card .btn { margin-right: .4rem; }
.case-form { display: flex; gap: .6rem; align-items: center; margin: .5rem 0; }
.hint { color: #667085; font-size: .9rem; }
</style>
