import type { EntryRow } from '@/data/types'
import { hasReportContent } from './content'
import { publicSectionList } from './public-format'

export const evidenceKinds = {
  indicator: { label: '指标采集', title: '指标名称', detail: '当前数值' },
  alert: { label: '预警信号', title: '指标名称', detail: '当前状态' },
  measure: { label: '处置措施', title: '措施内容', detail: '执行期限' },
  review: { label: '复核结论', title: '复核意见', detail: '复核日期' },
  stress: { label: '压力测试', title: '测试场景', detail: '模拟结果' },
  history: { label: '历史追溯', title: '追溯期间', detail: '数据快照' },
  track: { label: '跟踪整改', title: '整改事项', detail: '当前进展' },
  handover: { label: '任务交接', title: '接手分析师', detail: '交接编号' },
} as const

export type EvidenceKind = keyof typeof evidenceKinds
export type Section = {
  id: string
  kind: EvidenceKind
  source: number
  title: string
  body: string
  audience: 'public' | 'review'
  decision: 'pending' | 'accepted' | 'returned'
}
export type Edition = { number: number; sections: Section[]; state: 'issued' | 'archived' }

/**
 * 签发办理：一次对外出件申请的载体。
 * 主管的两份确认可以同时挂在同一办理上，均按原样保留：
 *  - approvedStatement：旧预览获准作为下一份独立说明立即出具（兑付时按确认时冻结的旧范围出件）；
 *  - takeoverUpdate：更新草稿获准接办本次申请（接办后须复审，复审确认前办理没有可领的版次）。
 */
export type IssueCase = {
  id: string
  reference: string
  openedAt: string
  state: 'open' | 'reviewing' | 'fulfilled'
  confirmations: IssueConfirmation[]
  /** 接办更新的复审范围：本次申请转由更新草稿接办时，这些材料须重新确认。 */
  scopeIds: string[]
  /** 兑付核准说明时使用的冻结范围，独立于此后的草稿改动。 */
  approvedScope: Section[]
  /** 办理实际兑付的版次；复审未确认前为空，档案员此时从该办理领不到文件。 */
  editionNumber: number | null
}
export type IssueConfirmation = {
  kind: 'approvedStatement' | 'takeoverUpdate'
  recordedAt: string
}
export type Dossier = { sectionList: Section[]; editions: Edition[]; sequence: number; cases: IssueCase[] }
const key = 'risk-report-desk:dossiers'

function readRecords(): Record<string, Dossier> {
  try {
    const records: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (records && typeof records === 'object' && !Array.isArray(records)) return records as Record<string, Dossier>
  } catch {
    // Unreadable storage is handled as an empty collection.
  }
  return {}
}

export function readDossier(report: string): Dossier {
  const records = readRecords()
  const dossier = Object.prototype.hasOwnProperty.call(records, report) ? records[report] : undefined
  if (dossier && Array.isArray(dossier.sectionList) && Array.isArray(dossier.editions) && Number.isSafeInteger(dossier.sequence)) {
    // 旧档案没有签发办理字段，按空集合接入，既有版次与材料不受影响。
    return { ...dossier, cases: Array.isArray(dossier.cases) ? dossier.cases : [] }
  }
  return { sectionList: [], editions: [], sequence: 0, cases: [] }
}

export function saveDossier(report: string, dossier: Dossier): void {
  const records = readRecords()
  Object.defineProperty(records, report, { value: dossier, enumerable: true, configurable: true })
  localStorage.setItem(key, JSON.stringify(records))
}

export function addEvidence(dossier: Dossier, kind: EvidenceKind, row: EntryRow, body: string, audience: Section['audience']): Dossier {
  if (!hasReportContent(body, 'review')) throw new Error('证据说明需要可见正文。')
  const fields = evidenceKinds[kind]
  const section = {
    id: crypto.randomUUID(), kind, source: Number(row.id), title: String(row[fields.title] || `记录 ${row.id}`),
    body, audience, decision: 'pending' as const,
  }
  return { ...dossier, sectionList: [...dossier.sectionList, section] }
}

/** 公开预览的入选口径与公开出件一致，统一委托给公开格式约定。 */
export function eligibleSections(dossier: Dossier): Section[] {
  return publicSectionList(dossier.sectionList)
}

export function issueEdition(dossier: Dossier, sections: Section[] = eligibleSections(dossier)): Dossier {
  if (!sections.length) throw new Error('没有可签发的公开证据。')
  const number = dossier.sequence + 1
  const edition: Edition = { number, sections: sections.map(section => ({ ...section })), state: 'issued' }
  return { ...dossier, sequence: number, editions: [...dossier.editions, edition] }
}

export function archiveEdition(dossier: Dossier, number: number): Dossier {
  return {
    ...dossier,
    editions: dossier.editions.map(edition => edition.number === number ? { ...edition, state: 'archived' } : edition),
  }
}

function cloneSection(section: Section): Section {
  return { ...section }
}

function updateCase(dossier: Dossier, caseId: string, patch: (issueCase: IssueCase) => IssueCase): Dossier {
  return { ...dossier, cases: dossier.cases.map(item => item.id === caseId ? patch(item) : item) }
}

function findOpenCase(dossier: Dossier, caseId: string): IssueCase {
  const issueCase = dossier.cases.find(item => item.id === caseId)
  if (!issueCase) throw new Error('没有这次签发办理。')
  if (issueCase.state !== 'open') throw new Error('该签发办理已结束，不能再登记确认。')
  return issueCase
}

/** 接班人从旧预览实际提交签发：只提交本次原办理，不另选范围。 */
export function openIssueCase(dossier: Dossier, reference: string): Dossier {
  const trimmed = reference.trim()
  if (!trimmed) throw new Error('签发办理需要来件编号。')
  if (dossier.cases.some(item => item.state === 'open' || item.state === 'reviewing')) {
    throw new Error('已有在办的签发办理，先办结本次再提交新的。')
  }
  const issueCase: IssueCase = {
    id: crypto.randomUUID(),
    reference: trimmed,
    openedAt: new Date().toISOString(),
    state: 'open',
    confirmations: [],
    scopeIds: [],
    approvedScope: [],
    editionNumber: null,
  }
  return { ...dossier, cases: [...dossier.cases, issueCase] }
}

/** 主管确认旧版文字可立即出具：冻结确认时刻的公开范围，之后草稿再改也不动这份范围。 */
export function confirmApprovedStatement(dossier: Dossier, caseId: string): Dossier {
  const issueCase = findOpenCase(dossier, caseId)
  if (issueCase.confirmations.some(item => item.kind === 'approvedStatement')) return dossier
  const scope = publicSectionList(dossier.sectionList)
  if (!scope.length) throw new Error('旧预览还没有获准出具的公开证据。')
  return updateCase(dossier, caseId, target => ({
    ...target,
    confirmations: [...target.confirmations, { kind: 'approvedStatement', recordedAt: new Date().toISOString() }],
    approvedScope: scope.map(cloneSection),
  }))
}

/** 主管确认更新草稿可接办本次申请：登记接办范围，实际接办后这些材料须复审才能出件。 */
export function confirmTakeoverUpdate(dossier: Dossier, caseId: string): Dossier {
  const issueCase = findOpenCase(dossier, caseId)
  if (issueCase.confirmations.some(item => item.kind === 'takeoverUpdate')) return dossier
  const scopeIds = dossier.sectionList.filter(section => section.audience === 'public').map(section => section.id)
  if (!scopeIds.length) throw new Error('更新草稿还没有可供接办的公开证据。')
  return updateCase(dossier, caseId, target => ({
    ...target,
    confirmations: [...target.confirmations, { kind: 'takeoverUpdate', recordedAt: new Date().toISOString() }],
    scopeIds,
  }))
}

/**
 * 兑付已获准的说明：按确认时冻结的旧范围出具下一版，更新留给另一次办理。
 * 不从实时草稿取件，因此按旧范围出具时下载不到当前草稿。
 */
export function fulfillIssueCase(dossier: Dossier, caseId: string): Dossier {
  const issueCase = dossier.cases.find(item => item.id === caseId)
  if (!issueCase) throw new Error('没有这次签发办理。')
  if (issueCase.state !== 'open') throw new Error('该签发办理已结束。')
  if (!issueCase.confirmations.some(item => item.kind === 'approvedStatement')) {
    throw new Error('旧预览尚未获准作为独立说明出具。')
  }
  const next = issueEdition(dossier, issueCase.approvedScope)
  return {
    ...next,
    cases: next.cases.map(item => item.id === caseId
      ? { ...item, state: 'fulfilled', editionNumber: next.sequence }
      : item),
  }
}

/**
 * 把本次申请实际交给更新复审：接班人仍从同一办理取件，复审前该办理没有版次、领不到文件。
 * 接办范围里的材料一律回到待复核，等待更新复审。
 */
export function takeOverIssueCase(dossier: Dossier, caseId: string): Dossier {
  const issueCase = dossier.cases.find(item => item.id === caseId)
  if (!issueCase) throw new Error('没有这次签发办理。')
  if (issueCase.state !== 'open') throw new Error('该签发办理已结束。')
  if (!issueCase.confirmations.some(item => item.kind === 'takeoverUpdate')) {
    throw new Error('更新草稿尚未获准接办本次申请。')
  }
  const sectionList = dossier.sectionList.map(section =>
    issueCase.scopeIds.includes(section.id) ? { ...section, decision: 'pending' as const } : section,
  )
  const next = updateCase({ ...dossier, sectionList }, caseId, target => ({ ...target, state: 'reviewing' }))
  return next
}

/** 复审中还未重新确认的接办材料数量；为 0 时本次办理才能实际出件。 */
export function caseReviewPending(dossier: Dossier, issueCase: IssueCase): number {
  if (issueCase.state !== 'reviewing') return 0
  return issueCase.scopeIds.filter(id => {
    const section = dossier.sectionList.find(item => item.id === id)
    return !section || section.decision !== 'accepted'
  }).length
}

/**
 * 复审确认后办结接办办理：只在全部接办材料重新确认、且按公开口径仍有可见正文时出件。
 * 等待复审的办理不能提前办结，版次在办结前也不会出现。
 */
export function completeReviewedIssueCase(dossier: Dossier, caseId: string): Dossier {
  const issueCase = dossier.cases.find(item => item.id === caseId)
  if (!issueCase) throw new Error('没有这次签发办理。')
  if (issueCase.state !== 'reviewing') throw new Error('该办理不在更新复审中。')
  const scoped = issueCase.scopeIds
    .map(id => dossier.sectionList.find(section => section.id === id))
    .filter((section): section is Section => Boolean(section))
  const ready = publicSectionList(scoped)
  if (scoped.length !== issueCase.scopeIds.length || ready.length !== issueCase.scopeIds.length) {
    throw new Error('更新草稿仍有待复审材料，确认后才能出件。')
  }
  const next = issueEdition(dossier, ready)
  return {
    ...next,
    cases: next.cases.map(item => item.id === caseId
      ? { ...item, state: 'fulfilled', editionNumber: next.sequence }
      : item),
  }
}

/** 办理是否已实际出件；档案员只对返回版次的办理能领到文件。 */
export function issueCaseEdition(dossier: Dossier, issueCase: IssueCase): Edition | null {
  if (issueCase.editionNumber === null) return null
  return dossier.editions.find(edition => edition.number === issueCase.editionNumber) ?? null
}
