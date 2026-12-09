import type { EntryRow } from '@/data/types'

// 领域动作钩子：跨模块的交班规则由各领域模块实现，local-service 统一调用。
export type DomainActionContext = {
  listRows: (key: string) => EntryRow[]
  saveRows: (key: string, rows: EntryRow[]) => void
}

export type DomainHooks = {
  /** 动作执行前校验，返回拦截原因；返回 null 表示放行。 */
  beforeAction?: (action: string, row: EntryRow, ctx: DomainActionContext) => string | null
  /** 动作生效时额外落盘的字段（如上报时固化采用区段）。 */
  actionPatch?: (action: string, row: EntryRow, ctx: DomainActionContext) => Partial<EntryRow> | null
  /** 动作落盘后的联动（如上报隐患后联动生成维修台账）。 */
  afterAction?: (action: string, row: EntryRow, ctx: DomainActionContext) => void
  /** 定制动作回执信息（如下达时提示采用区段已撤回需再核对）。 */
  resultMessage?: (action: string, row: EntryRow, fallback: string, ctx: DomainActionContext) => string
  /** 列表展示时的派生字段（如交班提示），只用于展示，不写回台账。 */
  deriveRow?: (row: EntryRow, ctx: DomainActionContext) => Partial<EntryRow> | null
}
