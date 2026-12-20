// ทดสอบข้อมูลที่ส่งไปจอลูกค้า   รัน: npm run test:arc
import { describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/services/arcService', () => ({ arcService: {} }))
vi.mock('@/services/orderService', () => ({ orderService: {} }))
vi.mock('@/services/settingsService', () => ({ settingsService: {} }))

import { useCartStore } from './cart'
import { useArcStore } from './arc'
import { useAuthStore } from './auth'
import { useSettingsStore } from './settings'
import { buildSnapshot } from '@/composables/useCustomerDisplayPublisher'
import { defaultConfig } from '@/utils/arc-calc'

const XXL = { id: 'xxl', short: 'XXL' }
const gradeA = { id: 'p-a', name: 'เกรด A', price: 45, productType: 'CUP_LUMP' }
const gradeB = { id: 'p-b', name: 'เกรด B', price: 44, productType: 'CUP_LUMP' }
function setup(arcOn = false) {
  setActivePinia(createPinia())
  const auth = useAuthStore(); auth.user = { arc: true }
  const arc = useArcStore(); arc.loaded = true; arc.enabled = true; arc.config = defaultConfig('A')
  useSettingsStore().containers = [{ id: 'xxl', short: 'XXL', tare: 3 }]
  const cart = useCartStore(); cart.arcOn = arcOn
  return cart
}

describe('จอลูกค้า: ข้อมูลที่ส่ง', () => {
  it('ว่าง = ไม่มีแถว (จอลูกค้าแสดงหน้าต้อนรับ)', () => {
    const cart = setup()
    expect(buildSnapshot(cart).rows).toEqual([])
  })

  it('ใบปกติ: สุทธิ = ชั่ง − เข่ง · น้ำหนักรวม = ผลรวมสุทธิ · ไม่มีหักลบ/ปรับปรุง', () => {
    const cart = setup()
    cart.customerType = 'general'; cart.customerName = '  พี่นัน  '
    cart.setGroup(gradeA, XXL, [{ gross: '73' }, { gross: '83.5' }])
    const s = buildSnapshot(cart)
    expect(s.customer).toBe('พี่นัน')
    expect(s.rows).toEqual([
      { n: 1, gross: 73, tare: 3, net: 70, price: 45, amount: 3150 },
      { n: 2, gross: 83.5, tare: 3, net: 80.5, price: 45, amount: 3622.5 },
    ])
    expect(s.totalNet).toBe(150.5); expect(s.total).toBe(6772.5); expect(s.garden).toBe(null)
    expect('adjust' in s).toBe(false)
  })

  it('เปิด arc: ชั่ง = น้ำหนักหลังหักเข่ง · สุทธิ = น้ำหนักจ่ายจริงหลังหัก arc · ไม่มีค่าที่หัก/ % · เงิน = สุทธิที่แสดง × ราคา', () => {
    const cart = setup(true)
    cart.setGroup(gradeA, XXL, [{ gross: '73' }])
    const r = buildSnapshot(cart).rows[0]
    expect(r.gross).toBe(70); expect(r.tare).toBe(3); expect(r.net).toBe(66.5)   // 73 − 3 = 70 → หัก 3.5 → 66.5
    expect(r.amount).toBe(2992.5); expect(Math.round(r.net * r.price * 100) / 100).toBe(r.amount)
    expect('cut' in r).toBe(false); expect('cutPct' in r).toBe(false)
    expect(buildSnapshot(cart).totalNet).toBe(66.5)
  })

  it('ลูกค้าสวน: แถวราคาเต็ม · "หัก 50%" · ยอดเป็นครึ่งหนึ่ง (ไม่มีบรรทัดปรับปรุง)', () => {
    const cart = setup()
    cart.customerType = 'garden'; cart.sharePct = '50'; cart.customerName = 'สวนนี้'
    cart.setGroup(gradeA, XXL, [{ gross: '73' }, { gross: '73' }])
    const s = buildSnapshot(cart)
    expect(s.rows.map((r) => r.amount)).toEqual([3150, 3150])
    expect(s.garden).toEqual({ cutPct: 50, full: 6300 }); expect(s.total).toBe(3150)
    cart.sharePct = '60'
    expect(buildSnapshot(cart).garden.cutPct).toBe(40); expect(buildSnapshot(cart).total).toBe(3780)
  })

  it('ทีละแถวที่กด Tab: แถวสดจากหน้าต่างกรอกน้ำหนักขึ้นจอก่อนบันทึก · เกรดที่กำลังแก้ไม่ซ้ำกับของเดิมในตะกร้า', () => {
    const cart = setup()
    cart.setGroup(gradeB, XXL, [{ gross: '53' }])            // เกรดอื่นที่บันทึกแล้ว
    cart.liveGroup = { productId: 'p-a', price: 45, productType: 'CUP_LUMP', rows: [] }
    expect(buildSnapshot(cart).rows).toHaveLength(1)          // ยังไม่กด Tab = ยังไม่ขึ้น
    cart.liveGroup = { productId: 'p-a', price: 45, productType: 'CUP_LUMP', rows: [{ gross: 73, tare: 3 }] }
    let s = buildSnapshot(cart)
    expect(s.rows.map((r) => [r.n, r.net, r.price])).toEqual([[1, 50, 44], [2, 70, 45]])
    cart.liveGroup = { productId: 'p-a', price: 45, productType: 'CUP_LUMP', rows: [{ gross: 73, tare: 3 }, { gross: 83, tare: 3 }] }
    s = buildSnapshot(cart)
    expect(s.rows).toHaveLength(3); expect(s.totalNet).toBe(50 + 70 + 80)
    cart.setGroup(gradeA, XXL, [{ gross: '99' }])             // เกรดเดียวกับที่แก้อยู่ในหน้าต่าง → แทนด้วยแถวสด
    expect(buildSnapshot(cart).rows).toHaveLength(3)
  })

  it('ไม่รั่วข้อมูลภายใน (กำไร/DRC/arc/ต้นทุน)', () => {
    const cart = setup(true)
    cart.arcTarget = '42'; cart.arcRate = 0.07
    cart.setGroup(gradeA, XXL, [{ gross: '73' }])
    const s = buildSnapshot(cart)
    expect(Object.keys(s).sort()).toEqual(['customer', 'garden', 'rows', 'total', 'totalNet', 'v'])
    expect(Object.keys(s.rows[0]).sort()).toEqual(['amount', 'gross', 'n', 'net', 'price', 'tare'])
    expect(JSON.stringify(s)).not.toMatch(/arc|drc|profit|cost/i)
  })
})
