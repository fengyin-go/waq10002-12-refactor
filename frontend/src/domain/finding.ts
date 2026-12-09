import { moduleMeta } from '@/data/modules'
import type { EntryRow } from '@/data/types'
import type { DomainActionContext } from './hooks'
import { confirmedCoveringSegments, parseStake, segmentCoversStake } from './segment'

export const MODULE = 'finding'
export const ENTITY = '隐患记录'
export const NAME = '隐患记录'
export const OPERATION_TERM = "上报隐患"
export const FIELDS = ["隐患类型", "发现时刻", "所在桩号", "登记编号", "负责人", "生效版本", "附注", "采用区段登记编号"]
export const REQUIRED_FIELDS = ["隐患类型", "发现时刻", "所在桩号"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"上报隐患": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

const REPORT_ACTION = '上报隐患'

// 上报时确定采用区段：优先使用登记时指定的区段，否则取覆盖所在桩号的第一条已确认区段。
function resolveReportSegment(
  row: EntryRow,
  ctx: DomainActionContext,
): { segment?: EntryRow; message?: string } {
  const stakeText = String(row['所在桩号'] ?? '').trim()
  const stake = parseStake(stakeText)
  if (stake === null) {
    return { message: `所在桩号「${stakeText}」无法识别，无法核对覆盖区段，无法上报隐患` }
  }
  const segments = ctx.listRows('segment')
  const assigned = String(row['采用区段登记编号'] ?? '').trim()
  if (assigned) {
    const chosen = segments.find((item) => String(item['登记编号'] ?? '').trim() === assigned)
    if (!chosen) return { message: `指定的采用区段 ${assigned} 不存在，无法上报隐患` }
    if (chosen.status !== '已确认') return { message: `指定的采用区段 ${assigned} 尚未确认，无法上报隐患` }
    if (!segmentCoversStake(chosen, stake)) {
      return { message: `指定的采用区段 ${assigned} 不覆盖所在桩号，无法上报隐患` }
    }
    return { segment: chosen }
  }
  if (!segments.some((item) => segmentCoversStake(item, stake))) {
    return { message: '没有覆盖所在桩号的管线区段，无法上报隐患' }
  }
  const confirmed = confirmedCoveringSegments(segments, stake)
  if (!confirmed.length) {
    return { message: '所在管线区段尚未确认，无法上报隐患' }
  }
  return { segment: confirmed[0] }
}

export function beforeAction(action: string, row: EntryRow, ctx: DomainActionContext): string | null {
  if (action !== REPORT_ACTION) return null
  const { message } = resolveReportSegment(row, ctx)
  return message ?? null
}

// 上报生效时把实际采用的区段固化到隐患记录上，之后区段撤回也不改写。
export function actionPatch(
  action: string,
  row: EntryRow,
  ctx: DomainActionContext,
): Partial<EntryRow> | null {
  if (action !== REPORT_ACTION) return null
  const { segment } = resolveReportSegment(row, ctx)
  if (!segment) return null
  return { 采用区段登记编号: String(segment['登记编号'] ?? '').trim() }
}

// 上报结果联动落到维修台账：生成一笔待下达的维修登记，供接班人核对并实际下达。
export function afterAction(action: string, row: EntryRow, ctx: DomainActionContext): void {
  if (action !== REPORT_ACTION) return
  const findingCode = String(row['登记编号'] ?? '').trim()
  if (!findingCode) return
  const repairs = ctx.listRows('repair')
  if (repairs.some((item) => String(item['隐患登记编号'] ?? '').trim() === findingCode)) return
  const meta = moduleMeta('repair')
  const id = Math.max(0, ...repairs.map((item) => Number(item.id) || 0)) + 1
  const sequence =
    repairs.reduce((acc, item) => {
      const match = /^REPA-(\d+)$/.exec(String(item['维修编号'] ?? '').trim())
      return match ? Math.max(acc, Number(match[1])) : acc
    }, 0) + 1
  const code = `REPA-${String(sequence).padStart(4, '0')}`
  const entry: EntryRow = {
    id,
    status: '待确认',
    pending: true,
    abnormal: false,
    ...Object.fromEntries(meta.fields.map((field) => [field, ''])),
    维修编号: code,
    维修内容: String(row['隐患类型'] ?? ''),
    登记编号: code,
    负责人: String(row['负责人'] ?? ''),
    生效版本: String(row['生效版本'] ?? ''),
    附注: `隐患上报联动生成（隐患登记编号：${findingCode}）`,
    隐患登记编号: findingCode,
    采用区段登记编号: String(row['采用区段登记编号'] ?? '').trim(),
    核对方式: '上报联动',
  }
  ctx.saveRows('repair', [...repairs, entry])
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
