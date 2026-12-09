import type { EntryRow } from '@/data/types'

export const MODULE = 'segment'
export const ENTITY = '管线区段'
export const NAME = '管线区段'
export const OPERATION_TERM = "确认记录"
export const FIELDS = ["区段编号", "起点桩号", "终点桩号", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["区段编号", "起点桩号", "终点桩号"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认记录": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

// 桩号解析：支持 K12+500、12+500、12500 等写法，统一折算成米；无法识别返回 null。
export function parseStake(text: unknown): number | null {
  const raw = String(text ?? '').trim()
  if (!raw) return null
  const combined = /^[Kk]?\s*(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)$/.exec(raw)
  if (combined) return Number(combined[1]) * 1000 + Number(combined[2])
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw)
  return null
}

// 区段是否覆盖某个桩号：起终点任一方向都算，无法解析的区段不参与覆盖判断。
export function segmentCoversStake(row: EntryRow, stake: number): boolean {
  const start = parseStake(row['起点桩号'])
  const end = parseStake(row['终点桩号'])
  if (start === null || end === null) return false
  const low = Math.min(start, end)
  const high = Math.max(start, end)
  return stake >= low && stake <= high
}

// 覆盖指定桩号的已确认区段，按台账登记顺序返回。
export function confirmedCoveringSegments(rows: EntryRow[], stake: number): EntryRow[] {
  return rows.filter((row) => row.status === '已确认' && segmentCoversStake(row, stake))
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
