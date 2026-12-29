// ทดสอบการเปิด/ปิด arc ระหว่างกำลังทำออเดอร์ (pinia + store จริง, API จำลอง)   รัน: npm run test:arc
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { defaultConfig } from '@/utils/arc-calc'

const server = { enabled: false, delay: 0, fail: false }
vi.mock('@/services/arcService', () => ({
  arcService: {
    state: vi.fn(async () => ({ enabled: server.enabled, config: defaultConfig('A'), profiles: [] })),
    setEnabled: vi.fn(async (en) => { await new Promise((r) => setTimeout(r, server.delay)); if (server.fail) throw new Error('net'); server.enabled = en; return { enabled: en, config: defaultConfig('A'), profiles: [] } }),
  },
}))
vi.mock('@/services/orderService', () => ({ orderService: { create: vi.fn(async (b) => ({ id: 'x', no: '1', echo: b })) } }))
vi.mock('@/services/settingsService', () => ({ settingsService: { getContainers: async () => ({ containers: [] }) } }))

import { orderService } from '@/services/orderService'
import { arcService } from '@/services/arcService'
import { useArcStore } from './arc'
import { useAuthStore } from './auth'
import { useCartStore } from './cart'
import { useSettingsStore } from './settings'

const XXL = { id: 'xxl', short: 'XXL' }
const gradeA = { id: 'p-a', name: 'เกรด A', price: 45, productType: 'CUP_LUMP' }

function setup(owner = true) {
  setActivePinia(createPinia())
  useAuthStore().user = { arc: owner }
  const arc = useArcStore()
  arc.config = defaultConfig('A'); arc.loaded = true; arc.enabled = !!server.enabled
  useSettingsStore().containers = [{ id: 'xxl', short: 'XXL', tare: 3 }]
  const cart = useCartStore()
  return { arc, cart }
}

describe('arc store: เปิด/ปิด', () => {
  beforeEach(() => { vi.clearAllMocks(); Object.assign(server, { enabled: false, delay: 0, fail: false }) })

  it('สลับเปิด↔ปิด และเพิ่ม revision เฉพาะเมื่อสถานะเปลี่ยนจริง', async () => {
    const { arc } = setup()
    expect(arc.active).toBe(false); const r0 = arc.revision
    expect(await arc.toggle()).toBe(true); expect(arc.active).toBe(true); expect(arc.revision).toBe(r0 + 1)
    expect(await arc.toggle()).toBe(false); expect(arc.active).toBe(false); expect(arc.revision).toBe(r0 + 2)
  })
  it('กดซ้อน (เร็วเกินระหว่างรอเซิร์ฟเวอร์) = ครั้งที่สองถูกข้าม ไม่สลับกลับ', async () => {
    const { arc } = setup(); server.delay = 30
    const [a, b] = await Promise.all([arc.toggle(), arc.toggle()])
    expect(a).toBe(true); expect(b).toBeNull()
    expect(arc.enabled).toBe(true); expect(arcService.setEnabled).toHaveBeenCalledTimes(1)
    expect(arc.busy).toBe(false)
  })
  it('เซิร์ฟเวอร์ล้มเหลว: สถานะเดิมไม่เปลี่ยน และปลดล็อกให้กดใหม่ได้', async () => {
    const { arc } = setup(); server.fail = true
    await expect(arc.toggle()).rejects.toThrow(); expect(arc.enabled).toBe(false); expect(arc.busy).toBe(false)
    server.fail = false; expect(await arc.toggle()).toBe(true)
  })
  it('ผู้ใช้ที่ไม่ใช่เจ้าของ: ไม่ทำอะไรและไม่เรียก API', async () => {
    const { arc } = setup(false)
    expect(await arc.toggle()).toBeNull(); expect(arcService.setEnabled).not.toHaveBeenCalled(); expect(arc.active).toBe(false)
  })
  it('ผลโหลดสถานะเก่า (เริ่มก่อนสลับ) ไม่ไปทับสถานะใหม่', async () => {
    const { arc } = setup(); server.delay = 20
    arc.loaded = false // บังคับให้ ensure โหลด
    const slow = arc.ensure(true) // เริ่มโหลดสถานะ (ได้ค่า "ปิด")
    arc.loaded = true
    const t = arc.toggle()
    await Promise.all([slow, t])
    expect(arc.enabled).toBe(true)
  })
})

describe('สลับ arc ระหว่างกรอกออเดอร์: ข้อมูลที่กรอกไว้ไม่หาย ยอดเปลี่ยนตามโหมดและย้อนกลับได้', () => {
  beforeEach(() => { vi.clearAllMocks(); Object.assign(server, { enabled: true, delay: 0, fail: false }) })

  it('เปิด→ปิด→เปิด กลางออเดอร์: น้ำหนัก/ภาชนะ/ลูกค้า/ค่า arc ที่กรอกไว้คงเดิม ยอดสลับตามโหมด แล้วกลับมาเท่าเดิม', async () => {
    const { arc, cart } = setup(); cart.arcOn = true
    cart.arcTarget = '42'; cart.arcBaskets = '5'; cart.customerName = 'สมชาย'
    cart.setGroup(gradeA, XXL, [{ gross: '73' }, { gross: '73' }])
    const arcTotal = cart.subtotal
    expect(arcTotal).toBe(5985) // หักตามตาราง: (66.5 x 45) x 2

    await arc.toggle() // ปิด (เหมือนกดคีย์ลัดเผลอ ๆ)
    cart.arcOn = false // ArcPanel ตั้งตาม arc.active
    expect(arc.active).toBe(false)
    expect(cart.subtotal).toBe(6300) // คิดแบบปกติ: (73-3) x 45 x 2
    expect(cart.lines.length).toBe(2); expect(cart.arcTarget).toBe('42'); expect(cart.arcBaskets).toBe('5'); expect(cart.customerName).toBe('สมชาย')
    expect(cart.arcRowOf(cart.lines[0])).toBeNull()

    await arc.toggle() // เปิดกลับ
    cart.arcOn = true
    expect(arc.active).toBe(true); expect(cart.subtotal).toBe(arcTotal)
    expect(cart.arcTarget).toBe('42'); expect(cart.arcBaskets).toBe('5')
  })
  it('ปิด arc แล้วส่งบิล: ไม่มี payload arc (ส่งเป็นบิลปกติ) · เปิดอยู่: มี', async () => {
    const { arc, cart } = setup(); cart.arcOn = true; cart.arcTarget = '42'; cart.arcBaskets = '5'
    cart.setGroup(gradeA, XXL, [{ gross: '73' }])
    await arc.toggle(); cart.arcOn = false
    await cart.submit('pending')
    expect(orderService.create.mock.calls[0][0].arc).toBeUndefined()

    server.enabled = true; arc.enabled = true; cart.arcOn = true; cart.arcTarget = '42'; cart.arcBaskets = '5'
    cart.setGroup(gradeA, XXL, [{ gross: '73' }])
    await cart.submit('pending')
    expect(orderService.create.mock.calls[1][0].arc).toMatchObject({ targetPrice: 42, basketsPlanned: 5 })
  })
  it('cart.submitting เป็น true ระหว่างส่งบิล และกลับเป็น false เมื่อเสร็จ/ล้มเหลว', async () => {
    const { cart } = setup(); cart.setGroup(gradeA, XXL, [{ gross: '73' }])
    let during
    orderService.create.mockImplementationOnce(async () => { during = cart.submitting; return { id: 'x', no: '1' } })
    await cart.submit('pending'); expect(during).toBe(true); expect(cart.submitting).toBe(false)
    cart.setGroup(gradeA, XXL, [{ gross: '73' }])
    orderService.create.mockImplementationOnce(async () => { throw new Error('x') })
    await expect(cart.submit('pending')).rejects.toThrow(); expect(cart.submitting).toBe(false); expect(cart.lines.length).toBe(1) // ล้มเหลว = ข้อมูลที่กรอกไม่หาย
  })
})
