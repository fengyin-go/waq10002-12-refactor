import type { EntryRow } from '@/data/types'
import type { DomainHooks } from './hooks'
import * as segment from './segment'
import * as patrol from './patrol'
import * as finding from './finding'
import * as leak from './leak'
import * as pressure from './pressure'
import * as corrosion from './corrosion'
import * as repair from './repair'
import * as cathodic from './cathodic'
import * as valve from './valve'
import * as marker from './marker'
import * as crossing from './crossing'
import * as rightofway from './rightofway'
import * as coating from './coating'
import * as pigging from './pigging'
import * as drill from './drill'
import * as permit from './permit'
import * as contractor from './contractor'
import * as turnover from './turnover'

export type { DomainActionContext, DomainHooks } from './hooks'

// 各模块领域文件的公共形状，跨模块动作规则通过可选钩子暴露。
export type DomainModule = {
  MODULE: string
  ENTITY: string
  NAME: string
  OPERATION_TERM: string
  FIELDS: string[]
  REQUIRED_FIELDS: string[]
  STATUS_ORDER: string[]
  ACTION_RULES: Record<string, string>
  validate: (values: Record<string, string>) => string[]
  actionTarget: (action: string) => string | undefined
  domainSnapshot: (rows: EntryRow[]) => unknown
} & DomainHooks

const DOMAINS: Record<string, DomainModule> = {
  segment,
  patrol,
  finding,
  leak,
  pressure,
  corrosion,
  repair,
  cathodic,
  valve,
  marker,
  crossing,
  rightofway,
  coating,
  pigging,
  drill,
  permit,
  contractor,
  turnover,
}

export function domainFor(key: string): DomainModule {
  const domain = DOMAINS[key]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
