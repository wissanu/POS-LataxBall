// ทดสอบการทำงานของ arc ในตะกร้า (pinia + store จริง, API จำลอง)   รัน: npm run test:arc
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/services/arcService', () => ({ arcService: {} }))
vi.mock('@/services/orderService', () => ({ orderService: { create: vi.fn(async (b) => ({ id: 'x', echo: b })) } }))
vi.mock('@/services/settingsService', () => ({ settingsService: { getContainers: async () => ({ containers: [] }) } }))

import { useCartStore } from './cart'
import { useArcStore } from './arc'
import { useAuthStore } from './auth'
import { useSettingsStore } from './settings'
import { defaultConfig } from '@/utils/arc-calc'

const XXL = { id: 'xxl', short: 'XXL' }
const gradeA = { id: 'p-a', name: 'เกรด A', price: 45, productType: 'CUP_LUMP' }
const gradeB = { id: 'p-b', name: 'เกรด B', price: 44, productType: 'CUP_LUMP' }
const foam = { id: 'p-f', name: 'ยางฟองน้ำ', price: 20, productType: 'FOAM' }
const rows = (...g) => g.map((x) => ({ gross: String(x) }))

function setup() {
  setActivePinia(createPinia())
  const auth = useAuthStore(); auth.user = { arc: true }
  const arc = useArcStore(); arc.loaded = true; arc.enabled = true; arc.config = defaultConfig('A')
  const settings = useSettingsStore(); settings.containers = [{ id: 'xxl', short: 'XXL', tare: 3 }]
  const cart = useCartStore(); cart.arcOn = true
  return { cart, arc }
}

describe('cart + arc (ใช้ร่วมกับการ์ดเกรด/หน้าต่างกรอกน้ำหนักเดิม)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('หักรายตะกร้า · ยอดบรรทัด = น้ำหนักจ่าย x ราคาแจ้ง · น้ำหนักสุทธิจริงไม่เปลี่ยน', () => {
    const { cart } = setup()
    cart.setGroup(gradeA, XXL, rows(73, 73))
    expect(cart.totalNet).toBe(140)                         // ข้อมูลจริง: (73-3) x 2
    const r = cart.arcRowOf(cart.lines[0])
    expect(r.net).toBe(70); expect(r.deduct).toBe(3.5); expect(r.payable).toBe(66.5)   // โปรไฟล์ ก ที่ 70 กก. = 3.5
    expect(cart.amountOf(cart.lines[0])).toBe(2992.5)       // 66.5 x 45
    expect(cart.arcDeduct).toBe(7); expect(cart.arcPayable).toBe(133); expect(cart.subtotal).toBe(5985)
  })

  it('ปิด arc = คิดแบบเดิม (น้ำหนักสุทธิ x ราคา)', () => {
    const { cart } = setup()
    cart.setGroup(gradeA, XXL, rows(73))
    cart.arcOn = false
    expect(cart.arcLot).toBe(null); expect(cart.amountOf(cart.lines[0])).toBe(3150); expect(cart.arcEffOf(45)).toBe(45)
  })

  it('ผสมหลายเกรดได้ — แต่ละบรรทัดใช้ราคาแจ้งของเกรดตัวเอง · ตะกร้าที่เพิ่มทีหลังหักตามกติกาเดิม', () => {
    const { cart } = setup()
    cart.setGroup(gradeA, XXL, rows(73))
    cart.setGroup(gradeB, XXL, rows(83))
    expect(cart.arcRowOf(cart.lines[1]).deduct).toBe(4)     // 80 กก. → 4.0
    expect(cart.amountOf(cart.lines[0])).toBe(2992.5)
    expect(cart.amountOf(cart.lines[1])).toBe(76 * 44)
  })

  it('ยางฟองน้ำไม่ถูกหัก (คิดแบบเดิม) และไม่ปนเข้าลำดับตะกร้า arc', () => {
    const { cart } = setup()
    cart.setGroup(foam, XXL, rows(33))
    cart.setGroup(gradeA, XXL, rows(73))
    expect(cart.arcRowOf(cart.lines[0])).toBe(null); expect(cart.amountOf(cart.lines[0])).toBe(30 * 20)
    expect(cart.arcRowOf(cart.lines[1]).deduct).toBe(3.5)
  })

  it('ตัวคูณปัจจัยใช้กับทุกตะกร้า', () => {
    const { cart } = setup()
    cart.arcMult = 1.15
    cart.setGroup(gradeA, XXL, rows(73))
    expect(cart.arcRowOf(cart.lines[0]).deduct).toBe(4)     // 3.5 x 1.15 = 4.025 → 4.0
  })

  it('ต้นทุนจริงต่อ กก. ของเกรด (ให้การ์ด/กำไร/ตัวกรองเดิมใช้)', () => {
    const { cart } = setup()
    cart.arcRate = 0.05
    expect(cart.arcEffOf(45)).toBe(42.75)
    cart.arcOn = false
    expect(cart.arcEffOf(45)).toBe(45)
  })

  it('ส่ง arc ไป API (ไม่ต้องเลือกเกรดแยก) เฉพาะเมื่อมีบรรทัดยางก้อนถ้วย', async () => {
    const { cart } = setup()
    const { orderService } = await import('@/services/orderService')
    cart.setGroup(gradeA, XXL, rows(73))
    cart.arcTarget = '42'; cart.arcBaskets = '5'; cart.arcOvernight = true
    await cart.submit('pending').catch(() => {})
    const sent = orderService.create.mock.calls.at(-1)?.[0]
    expect(sent.arc).toEqual({ targetPrice: 42, basketsPlanned: 5, overnight: true })
    expect(sent.items).toHaveLength(1)
  })
})

describe('ปิด arc / ผู้ใช้อื่น = ใช้งานปกติเหมือนเดิมทุกอย่าง', () => {
  it('arc ปิดอยู่ (เจ้าของ): คิดเงินแบบเดิม ไม่ส่ง arc ไป API แม้ยังมีค่าค้าง', async () => {
    const { cart, arc } = setup()
    arc.enabled = false
    cart.arcTarget = '42'; cart.arcBaskets = '5'; cart.arcMult = 1.2; cart.arcRate = 0.1
    cart.setGroup(gradeA, XXL, rows(73, 83))
    expect(cart.arcLot).toBe(null); expect(cart.arcRowOf(cart.lines[0])).toBe(null)
    expect(cart.amountOf(cart.lines[0])).toBe(70 * 45); expect(cart.amountOf(cart.lines[1])).toBe(80 * 45)
    expect(cart.arcEffOf(45)).toBe(45); expect(cart.subtotal).toBe(150 * 45)
    const { orderService } = await import('@/services/orderService')
    await cart.submit('pending').catch(() => {})
    const sent = orderService.create.mock.calls.at(-1)?.[0]
    expect(sent.arc).toBeUndefined(); expect(sent.items).toHaveLength(2)
  })

  it('ผู้ใช้อื่น (ไม่มีธง arc): arc ไม่ทำงานเลย แม้ store ถูกตั้งค่าผิดปกติ', () => {
    setActivePinia(createPinia())
    const auth = useAuthStore(); auth.user = { permissions: [] }
    const arc = useArcStore(); arc.loaded = true; arc.enabled = true
    const settings = useSettingsStore(); settings.containers = [{ id: 'xxl', short: 'XXL', tare: 3 }]
    const cart = useCartStore(); cart.arcOn = true; cart.arcRate = 0.1
    cart.setGroup(gradeA, XXL, rows(73))
    expect(arc.active).toBe(false)
    expect(cart.arcLot).toBe(null); expect(cart.amountOf(cart.lines[0])).toBe(70 * 45); expect(cart.arcEffOf(45)).toBe(45)
  })

  it('เปิด arc แล้วติ๊ก "ไม่ใช้กับใบนี้": คิดแบบเดิมในใบนั้น', () => {
    const { cart } = setup()
    cart.setGroup(gradeA, XXL, rows(73))
    cart.arcOn = false
    expect(cart.amountOf(cart.lines[0])).toBe(70 * 45)
  })
})
