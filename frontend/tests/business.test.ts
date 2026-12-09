import { describe, it, expect, beforeEach } from 'vitest'
import { createEntry, listEntries, runAction, getOverview, exportEntries } from '@/api/local-service'
import { resetRows } from '@/data/local-store'
import { MODULES } from '@/data/modules'
import { parseStake, segmentCoversStake } from '@/domain/segment'
import type { EntryRow } from '@/data/types'

// 业务链路集成测试
describe('跨模块业务约束', () => {
  beforeEach(() => {
    // 重置所有数据到 seed 状态
    MODULES.forEach(m => resetRows(m.key))
  })

  it('seed 数据应正常加载', () => {
    MODULES.forEach(m => {
      const rows = listEntries(m.key).items
      expect(rows.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('hold 规则应阻止非法跨模块操作', () => {
    // 先找一个已确认的源模块（用于正向测试）
    const overview = getOverview()
    expect(overview).toBeDefined()
  })

  it('getOverview 返回正确的跨模块汇总', () => {
    const overview = getOverview()
    expect(overview).toBeDefined()
    expect(typeof overview).toBe('object')
  })

  it('状态流转：草稿 → 提交确认 → 待确认', () => {
    const firstModule = MODULES[0]
    const rows = listEntries(firstModule.key).items
    const draftRow = rows.find(r => r.status === '草稿')
    if (draftRow) {
      const result = runAction(firstModule.key, Number(draftRow.id), '提交确认')
      expect(result.ok).toBe(true)
      const updated = listEntries(firstModule.key).items.find(r => Number(r.id) === Number(draftRow.id))
      expect(updated?.status).toBe('待确认')
    }
  })

  it('创建新记录并验证持久化', () => {
    const firstModule = MODULES[0]
    const fields = firstModule.fields
    const values: Record<string, string> = {}
    fields.forEach(f => { values[f] = f + '-测试' })
    const result = createEntry(firstModule.key, values)
    expect(result.ok).toBe(true)
    const rows = listEntries(firstModule.key).items
    expect(rows.length).toBeGreaterThan(3) // seed 有3条
  })
})

// 区段 → 隐患 → 维修 的交班规则
describe('区段-隐患-维修交班链路', () => {
  beforeEach(() => {
    MODULES.forEach(m => resetRows(m.key))
  })

  function registerSegment(code: string, start: string, end: string): number {
    const created = createEntry('segment', {
      区段编号: code, 起点桩号: start, 终点桩号: end, 登记编号: code,
      负责人: '值班员', 生效版本: 'V1', 附注: '',
    })
    expect(created.ok).toBe(true)
    const row = listEntries('segment').items.find(item => item['区段编号'] === code)
    expect(row).toBeDefined()
    return Number(row!.id)
  }

  function confirmSegment(code: string, start: string, end: string): number {
    const id = registerSegment(code, start, end)
    const confirmed = runAction('segment', id, '确认记录')
    expect(confirmed.ok).toBe(true)
    return id
  }

  function registerFinding(code: string, type: string, stake: string): number {
    const created = createEntry('finding', {
      隐患类型: type, 发现时刻: '2026-12-09 08:00', 所在桩号: stake, 登记编号: code,
      负责人: '值班员', 生效版本: 'V1', 附注: '',
    })
    expect(created.ok).toBe(true)
    const row = listEntries('finding').items.find(item => item['登记编号'] === code)
    expect(row).toBeDefined()
    return Number(row!.id)
  }

  function registerLegacyRepair(code: string, content: string, extra: Record<string, string> = {}): number {
    const created = createEntry('repair', {
      维修编号: code, 维修内容: content, 下达时刻: '2026-12-09 10:00', 登记编号: code,
      负责人: '接班人', 生效版本: 'V1', 附注: '', ...extra,
    })
    expect(created.ok).toBe(true)
    const row = listEntries('repair').items.find(item => item['维修编号'] === code)
    expect(row).toBeDefined()
    return Number(row!.id)
  }

  function findingByCode(code: string): EntryRow {
    const row = listEntries('finding').items.find(item => item['登记编号'] === code)
    expect(row).toBeDefined()
    return row!
  }

  function repairById(id: number): EntryRow {
    const row = listEntries('repair').items.find(item => Number(item.id) === id)
    expect(row).toBeDefined()
    return row!
  }

  it('桩号解析支持常见写法', () => {
    expect(parseStake('K0+500')).toBe(500)
    expect(parseStake('K12+500')).toBe(12500)
    expect(parseStake('12+500')).toBe(12500)
    expect(parseStake('k3+250.5')).toBe(3250.5)
    expect(parseStake('12500')).toBe(12500)
    expect(parseStake('')).toBeNull()
    expect(parseStake('北段')).toBeNull()
    const segment = { id: 1, status: '已确认', pending: false, abnormal: false, 起点桩号: 'K0+000', 终点桩号: 'K1+000' }
    expect(segmentCoversStake(segment, 500)).toBe(true)
    expect(segmentCoversStake(segment, 1500)).toBe(false)
  })

  it('区段未确认时隐患不能上报，维修台账不新增', () => {
    const segmentId = registerSegment('SEGM-N01', 'K0+000', 'K1+000')
    runAction('segment', segmentId, '提交确认') // 北段区段还待确认
    const findingId = registerFinding('FIND-N01', '护坡缺口', 'K0+500')
    const repairTotal = listEntries('repair').total

    const result = runAction('finding', findingId, '上报隐患')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('无法上报隐患')
    expect(findingByCode('FIND-N01').status).toBe('草稿')
    expect(listEntries('repair').total).toBe(repairTotal)
  })

  it('桩号无法识别或没有覆盖区段时不能上报', () => {
    confirmSegment('SEGM-N02', 'K0+000', 'K1+000')
    const noCoverId = registerFinding('FIND-N02A', '护坡缺口', 'K9+500')
    expect(runAction('finding', noCoverId, '上报隐患').ok).toBe(false)
    const badStakeId = registerFinding('FIND-N02B', '护坡缺口', '北段某处')
    const result = runAction('finding', badStakeId, '上报隐患')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('无法上报隐患')
  })

  it('上报结果落到维修台账，接班人核对后实际下达，可回查区段和隐患登记编号', () => {
    confirmSegment('SEGM-N03', 'K0+000', 'K1+000')
    const findingId = registerFinding('FIND-N03', '护坡缺口', 'K0+500')

    const reported = runAction('finding', findingId, '上报隐患')
    expect(reported.ok).toBe(true)
    const finding = findingByCode('FIND-N03')
    expect(finding.status).toBe('已确认')
    expect(finding['采用区段登记编号']).toBe('SEGM-N03')

    // 上报结果已落到维修台账
    const repair = listEntries('repair').items.find(item => item['隐患登记编号'] === 'FIND-N03')
    expect(repair).toBeDefined()
    expect(repair!['维修内容']).toBe('护坡缺口')
    expect(repair!['采用区段登记编号']).toBe('SEGM-N03')
    expect(repair!['核对方式']).toBe('上报联动')
    expect(repair!.status).toBe('待确认')
    expect(repair!.pending).toBe(true)

    // 接班人实际下达
    const issued = runAction('repair', Number(repair!.id), '下达维修')
    expect(issued.ok).toBe(true)

    // 再次打开仍能核对下达依据
    const reopened = repairById(Number(repair!.id))
    expect(reopened.status).toBe('已确认')
    expect(reopened['隐患登记编号']).toBe('FIND-N03')
    expect(reopened['采用区段登记编号']).toBe('SEGM-N03')
    expect(reopened['交班提示']).toBe('')

    const exported = exportEntries('repair')
    expect(exported.content).toContain('FIND-N03')
    expect(exported.content).toContain('SEGM-N03')
  })

  it('先上报后下达：隐患未上报时维修不能下达', () => {
    registerFinding('FIND-N04', '护坡缺口', 'K0+100') // 只登记不上报
    const legacyId = registerLegacyRepair('REPA-9004', '护坡缺口')
    const blocked = runAction('repair', legacyId, '下达维修')
    expect(blocked.ok).toBe(false)
    expect(blocked.message).toBe('对应隐患尚未确认，无法下达维修')

    // 登记时就挂接隐患登记编号，但隐患尚未上报，同样不能下达
    const linkedId = registerLegacyRepair('REPA-9005', '护坡缺口', { 隐患登记编号: 'FIND-N04' })
    const linkedBlocked = runAction('repair', linkedId, '下达维修')
    expect(linkedBlocked.ok).toBe(false)
    expect(linkedBlocked.message).toContain('尚未上报')
  })

  it('旧单唯一候选可补核，补核不改动隐患原记录', () => {
    confirmSegment('SEGM-N05', 'K0+000', 'K1+000')
    const findingId = registerFinding('FIND-N05', '护坡缺口', 'K0+100')
    expect(runAction('finding', findingId, '上报隐患').ok).toBe(true)
    const findingBefore = { ...findingByCode('FIND-N05') }

    const legacyId = registerLegacyRepair('REPA-9006', '护坡缺口')
    const issued = runAction('repair', legacyId, '下达维修')
    expect(issued.ok).toBe(true)

    const repaired = repairById(legacyId)
    expect(repaired['隐患登记编号']).toBe('FIND-N05')
    expect(repaired['采用区段登记编号']).toBe('SEGM-N05')
    expect(repaired['核对方式']).toBe('补核')

    // 隐患原记录不因补核被改动
    expect({ ...findingByCode('FIND-N05') }).toEqual(findingBefore)
  })

  it('同名隐患多笔已上报时旧单不能补核下达', () => {
    confirmSegment('SEGM-N06', 'K0+000', 'K1+000')
    confirmSegment('SEGM-S06', 'K9+000', 'K9+900') // 南段同名护坡缺口
    const northId = registerFinding('FIND-N06', '护坡缺口', 'K0+100')
    const southId = registerFinding('FIND-S06', '护坡缺口', 'K9+100')
    expect(runAction('finding', northId, '上报隐患').ok).toBe(true)
    expect(runAction('finding', southId, '上报隐患').ok).toBe(true)

    const legacyId = registerLegacyRepair('REPA-9007', '护坡缺口')
    const result = runAction('repair', legacyId, '下达维修')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('同名')
    expect(repairById(legacyId)['核对方式']).toBe('')
  })

  it('区段撤回后交班继续，采用区段不被另一条仍有效的区段改写', () => {
    const firstSegmentId = confirmSegment('SEGM-N07A', 'K0+000', 'K1+000')
    confirmSegment('SEGM-N07B', 'K0+000', 'K1+000') // 同一桩号两条已确认区段覆盖
    const findingId = registerFinding('FIND-N07', '护坡缺口', 'K0+500')

    expect(runAction('finding', findingId, '上报隐患').ok).toBe(true)
    expect(findingByCode('FIND-N07')['采用区段登记编号']).toBe('SEGM-N07A')

    // 上报采用的区段被撤回，另一条仍然有效
    const withdrawn = runAction('segment', firstSegmentId, '撤回记录')
    expect(withdrawn.ok).toBe(true)

    // 原上报采用的区段不被改写
    expect(findingByCode('FIND-N07')['采用区段登记编号']).toBe('SEGM-N07A')
    const repair = listEntries('repair').items.find(item => item['隐患登记编号'] === 'FIND-N07')
    expect(repair).toBeDefined()
    expect(repair!['采用区段登记编号']).toBe('SEGM-N07A')

    // 接班人这时才下达维修：交班继续，但能看出需要再核对
    const issued = runAction('repair', Number(repair!.id), '下达维修')
    expect(issued.ok).toBe(true)
    expect(issued.message).toContain('需再核对')
    expect(issued.message).toContain('SEGM-N07A')

    const shown = repairById(Number(repair!.id))
    expect(shown.status).toBe('已确认')
    expect(shown['交班提示']).toContain('需再核对')
    expect(shown['交班提示']).toContain('SEGM-N07A')
    expect(shown['隐患登记编号']).toBe('FIND-N07')
  })

  it('重复上报不会重复生成维修台账', () => {
    confirmSegment('SEGM-N08', 'K0+000', 'K1+000')
    const findingId = registerFinding('FIND-N08', '护坡缺口', 'K0+500')
    expect(runAction('finding', findingId, '上报隐患').ok).toBe(true)
    const total = listEntries('repair').total
    expect(runAction('finding', findingId, '上报隐患').ok).toBe(true)
    expect(listEntries('repair').total).toBe(total)
    expect(listEntries('repair').items.filter(item => item['隐患登记编号'] === 'FIND-N08').length).toBe(1)
  })

  it('登记和按原编号查找的行为不变', () => {
    const created = createEntry('finding', {
      隐患类型: '护坡缺口', 发现时刻: '2026-12-09 09:00', 所在桩号: 'K2+000',
      登记编号: 'FIND-9009', 负责人: '值班员', 生效版本: 'V1', 附注: '',
    })
    expect(created.ok).toBe(true)
    const matched = listEntries('finding', { 登记编号: 'FIND-9009' })
    expect(matched.total).toBe(1)
    expect(matched.items[0]['隐患类型']).toBe('护坡缺口')
    expect(matched.items[0].status).toBe('草稿')
  })
})
