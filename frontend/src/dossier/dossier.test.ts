import { beforeEach, describe, expect, it } from 'vitest'
import {
  addEvidence,
  archiveEdition,
  caseReviewPending,
  completeReviewedIssueCase,
  confirmApprovedStatement,
  confirmTakeoverUpdate,
  eligibleSections,
  fulfillIssueCase,
  issueCaseEdition,
  openIssueCase,
  readDossier,
  saveDossier,
  takeOverIssueCase,
  type Dossier,
  type EvidenceKind,
  type Section,
} from './records'
import { hasPublicContent, publicFragment, publicSectionList } from './public-format'
import { publicEditionDocument } from './edition'
import type { EntryRow } from '@/data/types'

const REPORT = 'REPO-0001'
const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    },
    configurable: true,
  })
})

function row(id: number): EntryRow {
  return { id, status: '拟稿', pending: true, abnormal: false, 指标名称: `指标 ${id}` }
}

function section(
  id: string,
  body: string,
  audience: Section['audience'] = 'public',
  decision: Section['decision'] = 'pending',
): Section {
  return { id, kind: 'indicator' as EvidenceKind, source: 1, title: `材料 ${id}`, body, audience, decision }
}

function add(dossier: Dossier, body: string, audience: Section['audience'] = 'public', decision?: Section['decision']): Dossier {
  let next = addEvidence(dossier, 'indicator', row(1), body, audience)
  if (decision) {
    const created = next.sectionList[next.sectionList.length - 1]
    next = {
      ...next,
      sectionList: next.sectionList.map(item => item.id === created.id ? { ...item, decision } : item),
    }
  }
  return next
}

function accept(dossier: Dossier, index: number): Dossier {
  const target = dossier.sectionList[index]
  return { ...dossier, sectionList: dossier.sectionList.map(item => item.id === target.id ? { ...item, decision: 'accepted' } : item) }
}

function editBody(dossier: Dossier, index: number, body: string): Dossier {
  const target = dossier.sectionList[index]
  return { ...dossier, sectionList: dossier.sectionList.map(item => item.id === target.id ? { ...item, body } : item) }
}

describe('公开格式约定', () => {
  it('保留许可的正文与重点，剥离脚本、附加属性与未知标签', () => {
    const markup = '<p title="内部备注">正文 <strong>重点一</strong> <em>重点二</em></p><script>alert(1)</script><figure data-internal="x"><span>无害未知标签文字</span></figure><br>'
    const fragment = publicFragment(markup)
    const text = fragment.textContent ?? ''
    expect(text).toContain('正文')
    expect(text).toContain('重点一')
    expect(text).toContain('无害未知标签文字')
    const tags = [...fragment.querySelectorAll('*')].map(node => node.tagName)
    expect(tags).toContain('STRONG')
    expect(tags).toContain('EM')
    expect(tags).not.toContain('SCRIPT')
    expect(tags).not.toContain('FIGURE')
    expect(tags).not.toContain('SPAN')
    expect(fragment.querySelector('[title]')).toBeNull()
  })

  it('可见性判读在预览与出件两处一致', () => {
    expect(hasPublicContent('<p>有文字</p>')).toBe(true)
    expect(hasPublicContent('<script>alert(1)</script>')).toBe(false)
    expect(hasPublicContent('   ')).toBe(false)
  })

  it('公开材料筛选只收已确认的公开副本，内部复核材料不进入', () => {
    const dossier: Dossier = {
      sectionList: [
        section('a', '<p>公开已确认</p>', 'public', 'accepted'),
        section('b', '<p>公开待复核</p>', 'public', 'pending'),
        section('c', '<p>内部已确认</p>', 'review', 'accepted'),
        section('d', '<script>x</script>', 'public', 'accepted'),
      ],
      editions: [],
      sequence: 0,
      cases: [],
    }
    expect(publicSectionList(dossier.sectionList).map(item => item.id)).toEqual(['a'])
    expect(eligibleSections(dossier).map(item => item.id)).toEqual(['a'])
  })

  it('独立 HTML 与公开预览共用同一正文口径', () => {
    const dossier = accept(add({ sectionList: [], editions: [], sequence: 0, cases: [] }, '<p>报告 <strong>重点</strong></p><style>x{}</style>'), 0)
    const prepared = eligibleSections(dossier)
    const html = publicEditionDocument(REPORT, { number: 1, sections: prepared, state: 'issued' })
    expect(html).toContain('第 1 版')
    expect(html).toContain('<strong>重点</strong>')
    expect(html).not.toContain('<style>')
    expect(html).not.toContain('<script')
  })
})

describe('签发办理：兑付已获准的旧范围说明', () => {
  it('两份确认可同时登记并原样保留，兑付只用冻结的旧范围', () => {
    let dossier: Dossier = { sectionList: [], editions: [], sequence: 0, cases: [] }
    dossier = add(dossier, '<p>旧重点 <strong>旧</strong></p>')
    dossier = accept(dossier, 0)
    dossier = openIssueCase(dossier, 'HD-0911')
    const caseId = dossier.cases[0].id
    dossier = confirmApprovedStatement(dossier, caseId)
    // 另一窗口调整新草稿，并登记更新接办确认。
    dossier = add(dossier, '<p>新草稿 <strong>新</strong></p>')
    dossier = accept(dossier, 1)
    dossier = editBody(dossier, 0, '<p>旧重点 <strong>被改写</strong></p>')
    dossier = confirmTakeoverUpdate(dossier, caseId)

    const issueCase = dossier.cases[0]
    expect(issueCase.confirmations.map(item => item.kind).sort()).toEqual(['approvedStatement', 'takeoverUpdate'])

    dossier = fulfillIssueCase(dossier, caseId)
    const fulfilled = dossier.cases.find(item => item.id === caseId)!
    const v1 = dossier.editions.find(edition => edition.number === fulfilled.editionNumber)
    expect(v1).toBeDefined()
    expect(v1?.sections).toHaveLength(1)
    expect(v1?.sections[0].body).toContain('旧重点')
    expect(v1?.sections[0].body).not.toContain('被改写')
    // 按旧范围出具时，当前草稿不在该次办理的版次里。
    expect(v1?.sections.some(section => section.body.includes('新草稿'))).toBe(false)
    const resolved = issueCaseEdition(dossier, fulfilled)
    expect(resolved?.number).toBe(1)
    expect(publicEditionDocument(REPORT, resolved!)).toContain('旧重点')
  })

  it('未登记核准说明确认时不能兑付', () => {
    let dossier: Dossier = { sectionList: [], editions: [], sequence: 0, cases: [] }
    dossier = add(dossier, '<p>内容</p>')
    dossier = accept(dossier, 0)
    dossier = openIssueCase(dossier, 'HD-0911')
    expect(() => fulfillIssueCase(dossier, dossier.cases[0].id)).toThrow('获准')
  })
})

describe('签发办理：接办更新并复审', () => {
  it('接办后须复审，复审前办理无版次领不到文件，确认后才出件', () => {
    let dossier: Dossier = { sectionList: [], editions: [], sequence: 0, cases: [] }
    dossier = add(dossier, '<p>旧重点 <strong>旧</strong></p>')
    dossier = accept(dossier, 0)
    // 先发出第 1 版（已发历史），再提交本次办理。
    dossier = openIssueCase(dossier, 'HD-0911')
    const caseId = dossier.cases[0].id
    dossier = confirmApprovedStatement(dossier, caseId)
    dossier = fulfillIssueCase(dossier, caseId)
    expect(dossier.editions).toHaveLength(1)

    // 另一次申请：另一窗口的更新草稿获准接办。
    dossier = add(dossier, '<p>更新草稿 <strong>新</strong></p>')
    dossier = accept(dossier, 1)
    dossier = openIssueCase(dossier, 'HD-0912')
    const secondCase = dossier.cases.find(item => item.reference === 'HD-0912')!
    dossier = confirmTakeoverUpdate(dossier, secondCase.id)
    dossier = takeOverIssueCase(dossier, secondCase.id)

    const reviewing = dossier.cases.find(item => item.id === secondCase.id)!
    expect(reviewing.state).toBe('reviewing')
    expect(issueCaseEdition(dossier, reviewing)).toBeNull()
    expect(dossier.editions).toHaveLength(1)
    expect(caseReviewPending(dossier, reviewing)).toBeGreaterThan(0)
    expect(() => completeReviewedIssueCase(dossier, secondCase.id)).toThrow('待复审')

    // 接办范围回到待复核；全部重新确认后才能办结。
    dossier = accept(dossier, 0)
    dossier = accept(dossier, 1)
    const current = dossier.cases.find(item => item.id === secondCase.id)!
    expect(caseReviewPending(dossier, current)).toBe(0)
    dossier = completeReviewedIssueCase(dossier, secondCase.id)
    const finished = dossier.cases.find(item => item.id === secondCase.id)!
    expect(finished.state).toBe('fulfilled')
    expect(finished.editionNumber).toBe(2)
    const edition = issueCaseEdition(dossier, finished)
    expect(edition?.sections.map(section => section.body).join('')).toContain('更新草稿')
    expect(edition?.sections).toHaveLength(2)
  })

  it('接办不影响已发第 1 版的历史内容', () => {
    let dossier: Dossier = { sectionList: [], editions: [], sequence: 0, cases: [] }
    dossier = add(dossier, '<p>旧重点 <strong>旧</strong></p>')
    dossier = accept(dossier, 0)
    dossier = openIssueCase(dossier, 'HD-0911')
    const first = dossier.cases[0].id
    dossier = confirmApprovedStatement(dossier, first)
    dossier = fulfillIssueCase(dossier, first)

    dossier = add(dossier, '<p>更新</p>')
    dossier = accept(dossier, 1)
    dossier = openIssueCase(dossier, 'HD-0912')
    const second = dossier.cases[1].id
    dossier = confirmTakeoverUpdate(dossier, second)
    dossier = takeOverIssueCase(dossier, second)
    // 复审中再次改动草稿，也不动已发版次。
    dossier = editBody(dossier, 0, '<p>旧重点 <strong>不应改写历史</strong></p>')
    expect(dossier.editions[0].sections[0].body).toBe('<p>旧重点 <strong>旧</strong></p>')
    const html = publicEditionDocument(REPORT, dossier.editions[0])
    expect(html).toContain('<strong>旧</strong>')
    expect(html).not.toContain('不应改写历史')
  })
})

describe('签发办理的边界与持久化', () => {
  it('同一报告同时只允许一个在办办理，办结后才能提交下一次', () => {
    let dossier: Dossier = { sectionList: [], editions: [], sequence: 0, cases: [] }
    dossier = openIssueCase(dossier, 'HD-0911')
    expect(() => openIssueCase(dossier, 'HD-0912')).toThrow('在办')
    const id = dossier.cases[0].id
    dossier = add(dossier, '<p>内容</p>')
    dossier = accept(dossier, 0)
    dossier = confirmApprovedStatement(dossier, id)
    dossier = fulfillIssueCase(dossier, id)
    expect(() => openIssueCase(dossier, 'HD-0912')).not.toThrow()
  })

  it('归档只改版次状态，不改正文；旧档案缺少办理字段时按空集合接入', () => {
    const legacy = {
      sectionList: [section('a', '<p>旧</p>', 'public', 'accepted')],
      editions: [{ number: 1, sections: [section('a', '<p>旧</p>', 'public', 'accepted')], state: 'issued' as const }],
      sequence: 1,
    }
    saveDossier(REPORT, legacy as unknown as Dossier)
    const dossier = readDossier(REPORT)
    expect(dossier.cases).toEqual([])
    const archived = archiveEdition(dossier, 1)
    expect(archived.editions[0].state).toBe('archived')
    expect(archived.editions[0].sections[0].body).toBe('<p>旧</p>')
  })
})
