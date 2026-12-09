import type { EntryRow } from '@/data/types'
import type { DomainActionContext } from './hooks'

export const MODULE = 'repair'
export const ENTITY = '维修登记'
export const NAME = '维修登记'
export const OPERATION_TERM = "下达维修"
export const FIELDS = ["维修编号", "维修内容", "下达时刻", "登记编号", "负责人", "生效版本", "附注", "隐患登记编号", "采用区段登记编号", "核对方式", "交班提示"]
export const REQUIRED_FIELDS = ["维修编号", "维修内容", "下达时刻"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"下达维修": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

const ISSUE_ACTION = '下达维修'

function findFindingByCode(ctx: DomainActionContext, code: string): EntryRow | undefined {
  return ctx
    .listRows('finding')
    .find((item) => String(item['登记编号'] ?? '').trim() === code)
}

function findSegmentByCode(ctx: DomainActionContext, code: string): EntryRow | undefined {
  return ctx
    .listRows('segment')
    .find((item) => String(item['登记编号'] ?? '').trim() === code)
}

// 旧单补核的候选：按维修内容同名、且确实已上报（已确认）的隐患。
function reportedCandidates(ctx: DomainActionContext, content: string): EntryRow[] {
  return ctx
    .listRows('finding')
    .filter((item) => item.status === '已确认' && String(item['隐患类型'] ?? '').trim() === content)
}

// 下达维修必须先有实际已上报的隐患：先上报、后下达，顺序不能倒。
export function beforeAction(action: string, row: EntryRow, ctx: DomainActionContext): string | null {
  if (action !== ISSUE_ACTION) return null
  const linked = String(row['隐患登记编号'] ?? '').trim()
  if (linked) {
    const finding = findFindingByCode(ctx, linked)
    if (!finding) return `隐患登记编号为 ${linked} 的隐患记录不存在，无法下达维修`
    if (finding.status === '已撤回') return `隐患登记编号为 ${linked} 的隐患已撤回，无法下达维修`
    if (finding.status !== '已确认') return `隐患登记编号为 ${linked} 的隐患尚未上报，无法下达维修`
    return null
  }
  const content = String(row['维修内容'] ?? '').trim()
  if (!content) return '维修内容为空，无法核对对应隐患，无法下达维修'
  const candidates = reportedCandidates(ctx, content)
  if (!candidates.length) return '对应隐患尚未确认，无法下达维修'
  if (candidates.length > 1) {
    return `存在 ${candidates.length} 笔同名已上报隐患，无法确定对应隐患，无法下达维修`
  }
  return null
}

// 下达时固化关联：旧单唯一候选补核记为「补核」，不改动隐患原记录，也不拿同名隐患冒充已核过。
export function actionPatch(
  action: string,
  row: EntryRow,
  ctx: DomainActionContext,
): Partial<EntryRow> | null {
  if (action !== ISSUE_ACTION) return null
  const linked = String(row['隐患登记编号'] ?? '').trim()
  if (linked) {
    const patch: Partial<EntryRow> = {}
    if (!String(row['核对方式'] ?? '').trim()) patch['核对方式'] = '登记关联'
    if (!String(row['采用区段登记编号'] ?? '').trim()) {
      const finding = findFindingByCode(ctx, linked)
      if (finding) patch['采用区段登记编号'] = String(finding['采用区段登记编号'] ?? '').trim()
    }
    return patch
  }
  const candidates = reportedCandidates(ctx, String(row['维修内容'] ?? '').trim())
  if (candidates.length !== 1) return null
  const finding = candidates[0]
  return {
    隐患登记编号: String(finding['登记编号'] ?? '').trim(),
    采用区段登记编号: String(finding['采用区段登记编号'] ?? '').trim(),
    核对方式: '补核',
  }
}

// 采用区段被撤回不阻断交班，但回执里提示接班人需要再核对。
export function resultMessage(
  action: string,
  row: EntryRow,
  fallback: string,
  ctx: DomainActionContext,
): string {
  if (action !== ISSUE_ACTION) return fallback
  const segmentCode = String(row['采用区段登记编号'] ?? '').trim()
  if (!segmentCode) return fallback
  const segment = findSegmentByCode(ctx, segmentCode)
  if (!segment) return `${fallback}；注意：采用区段 ${segmentCode} 未找到，需再核对`
  if (segment.status !== '已确认') {
    return `${fallback}；注意：采用区段 ${segmentCode} 当前状态「${segment.status}」，需再核对`
  }
  return fallback
}

// 列表派生交班提示：关联的隐患或区段当前状态异常时，接班人一眼能看出要再核对。
export function deriveRow(row: EntryRow, ctx: DomainActionContext): Partial<EntryRow> | null {
  const hints: string[] = []
  const findingCode = String(row['隐患登记编号'] ?? '').trim()
  if (findingCode) {
    const finding = findFindingByCode(ctx, findingCode)
    if (!finding) hints.push(`隐患 ${findingCode} 未找到，需再核对`)
    else if (finding.status !== '已确认') hints.push(`隐患 ${findingCode} 当前状态「${finding.status}」，需再核对`)
  }
  const segmentCode = String(row['采用区段登记编号'] ?? '').trim()
  if (segmentCode) {
    const segment = findSegmentByCode(ctx, segmentCode)
    if (!segment) hints.push(`采用区段 ${segmentCode} 未找到，需再核对`)
    else if (segment.status !== '已确认') hints.push(`采用区段 ${segmentCode} 当前状态「${segment.status}」，需再核对`)
  }
  return { 交班提示: hints.join('；') }
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
