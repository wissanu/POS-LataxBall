import { describe, expect, it } from 'vitest'
import { gardenSeries, shiftAnchor, sumAmount } from './gardenIncome'

const days = [{ date: '2025-11-30', amount: 100.1, kg: 10 }, { date: '2026-01-05', amount: 0.2, kg: 1 }, { date: '2026-01-20', amount: 0.1, kg: 1 }]

describe('gardenSeries', () => {
  it('รายวันของเดือน', () => {
    const r = gardenSeries(days, 'day', '2026-01')
    expect(r).toHaveLength(31)
    expect(r[4]).toEqual({ key: '2026-01-05', amount: 0.2, kg: 1 })
    expect(sumAmount(r)).toBe(0.3)
  })
  it('รายเดือนของปี และรายปี', () => {
    expect(gardenSeries(days, 'month', '2026')[0].amount).toBe(0.3)
    expect(gardenSeries(days, 'year').map((x) => [x.key, x.amount])).toEqual([['2025', 100.1], ['2026', 0.3]])
    expect(gardenSeries([], 'year')).toEqual([])
  })
  it('เลื่อนช่วงข้ามปี', () => {
    expect(shiftAnchor('day', '2026-01', -1)).toBe('2025-12')
    expect(shiftAnchor('month', '2026', 1)).toBe('2027')
  })
})
