import { describe, expect, it } from 'vitest'
import { buyAdvice, lossLabel } from './buyAdvice'

describe('lossLabel', () => {
  it('แบ่งช่วง แห้งดี / ปกติ / อมน้ำ', () => {
    expect([7.99, 8, 12, 12.01].map((v) => lossLabel(v).code)).toEqual(['dry', 'normal', 'normal', 'wet'])
    expect(lossLabel(null)).toBeNull()
  })
})

describe('buyAdvice', () => {
  const products = [{ price: 37 }, { price: 36 }, { price: 35 }, { price: 36.2, productType: 'FOAM' }]
  it('เลือกการ์ดยางก้อนถ้วยราคาสูงสุดที่กำไรถึงเกณฑ์', () => {
    const a = buyAdvice({ factoryPrice: 72, drcPct: 50.44, minProfit: 0.5, products })
    expect(a.max).toBe(35.81)
    expect(a.card.price).toBe(35)
    expect(a.profit).toBe(1.32)
  })
  it('ไม่มีการ์ดที่คุ้ม / ข้อมูลไม่ครบ', () => {
    expect(buyAdvice({ factoryPrice: 60, drcPct: 50, minProfit: 0.5, products }).card).toBeNull()
    expect(buyAdvice({ factoryPrice: null, drcPct: 50, minProfit: 0.5, products })).toBeNull()
  })
})
