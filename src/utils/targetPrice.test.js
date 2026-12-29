import { describe, expect, it } from 'vitest'
import { isWeekday, parseRange, rangeInput, rangeText } from './targetPrice'

describe('parseRange', () => {
  it('รับช่วงราคาแบบต่าง ๆ และเรียงต่ำ-สูงให้เอง', () => {
    expect(parseRange('42.5 - 40')).toEqual({ low: 40, high: 42.5 })
    expect(parseRange('40-42.5')).toEqual({ low: 40, high: 42.5 })
    expect(parseRange('40 – 42.5')).toEqual({ low: 40, high: 42.5 })
    expect(parseRange('40 ถึง 42.5')).toEqual({ low: 40, high: 42.5 })
    expect(parseRange('41')).toEqual({ low: 41, high: 41 })
  })
  it('ปฏิเสธข้อมูลผิดรูปแบบ/ราคาเกินช่วง', () => {
    for (const bad of ['', '-', 'abc', '40-', '-40', '40-41-42', '0', '0-5', '500', '40.123', '1000-5']) expect(parseRange(bad), bad).toBeNull()
  })
})
describe('แสดงผล', () => {
  it('rangeText / rangeInput', () => {
    expect(rangeText(40, 42.5)).toBe('40 – 42.5'); expect(rangeText(41, 41)).toBe('41'); expect(rangeText(null, null)).toBe('')
    expect(rangeInput(40, 42.5)).toBe('40 - 42.5'); expect(rangeInput(41, 41)).toBe('41')
  })
  it('วันธรรมดา/เสาร์-อาทิตย์', () => {
    expect(isWeekday('2026-12-21')).toBe(true) // จันทร์
    expect(isWeekday('2026-12-25')).toBe(true) // ศุกร์
    expect(isWeekday('2026-12-26')).toBe(false) // เสาร์
    expect(isWeekday('2026-12-27')).toBe(false) // อาทิตย์
  })
})
