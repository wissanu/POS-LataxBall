import { describe, expect, it } from 'vitest'
import { suggestArcTarget } from './arcTarget'

describe('suggestArcTarget: ราคาโรงงาน x DRC% − 0.5', () => {
  it('ตัวอย่างจริง: 76 x 55% = 41.8 → 41.3', () => { expect(suggestArcTarget(76, 55)).toBe(41.3) })
  it('ปัดทศนิยม 2 ตำแหน่ง', () => { expect(suggestArcTarget(76.5, 54.33)).toBe(41.06) }) // 41.56245 − 0.5 = 41.06245
  it('คิดไม่ได้ = null', () => {
    for (const [p, d] of [[null, 55], [76, null], [0, 55], [76, 0], [undefined, undefined], ['', 55], [1, 10]]) expect(suggestArcTarget(p, d), `${p}/${d}`).toBeNull()
  })
  it('ปรับส่วนเผื่อได้', () => { expect(suggestArcTarget(76, 55, 0.6)).toBe(41.2) })
})
