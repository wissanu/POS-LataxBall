// อมน้ำขั้นสุด + ชะลอบิล ในตะกร้า   รัน: npm run test:arc
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, computed, reactive } from 'vue'

vi.mock('@/services/arcService', () => ({ arcService: {} }))
vi.mock('@/services/orderService', () => ({ orderService: { create: vi.fn(async (b) => b) } }))
vi.mock('@/services/settingsService', () => ({ settingsService: { getContainers: async () => ({ containers: [] }) } }))

import { useCartStore } from './cart'
import { useArcStore } from './arc'
import { useAuthStore } from './auth'
import { useSettingsStore } from './settings'
import { defaultConfig } from '@/utils/arc-calc'
import { useArcTargetAutofill } from '@/composables/useArcTargetAutofill'

const XXL = { id: 'xxl', short: 'XXL' }
const gradeA = { id: 'p-a', name: 'เกรด A', price: 45, productType: 'CUP_LUMP' }
const rows = (...g) => g.map((x) => ({ gross: String(x) }))

function setup() {
  setActivePinia(createPinia())
  useAuthStore().user = { arc: true }
  const arc = useArcStore(); arc.loaded = true; arc.enabled = true; arc.config = defaultConfig('B')
  useSettingsStore().containers = [{ id: 'xxl', short: 'XXL', tare: 3 }]
  const cart = useCartStore(); cart.arcOn = true
  return { cart, arc }
}

describe('อมน้ำขั้นสุด (ยางแต่ง)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('หัก 15% ของน้ำหนักจริงทุกตะกร้า แม้เกินเพดาน maxPct ตามปกติ', () => {
    const { cart } = setup()
    cart.setGroup(gradeA, XXL, rows(73, 36.5))
    cart.dryness = 6
    expect(cart.arcRowOf(cart.lines[0]).deduct).toBe(10.5)   // 70 กก.
    expect(cart.arcRowOf(cart.lines[1]).deduct).toBe(5)      // 33.5 กก. = 5.025 → 5.0
    expect(cart.subtotal).toBe((59.5 + 28.5) * 45)
  })

  it('ตะกร้าเล็กยังหักไม่น้อยกว่าขั้นต่ำ และ arc ปิด = ไม่หัก', () => {
    const { cart, arc } = setup()
    cart.setGroup(gradeA, XXL, rows(13))
    cart.dryness = 6
    expect(cart.arcRowOf(cart.lines[0]).deduct).toBe(3)
    arc.enabled = false
    expect(cart.arcLot).toBeNull()
    expect(cart.subtotal).toBe(450)
  })
})

describe('ชะลอบิล', () => {
  beforeEach(() => vi.clearAllMocks())

  const filled = () => {
    const s = setup(), { cart } = s
    cart.setGroup(gradeA, XXL, rows(73, 53))
    cart.customerName = 'ลุงดำ'; cart.dryness = 6; cart.porosity = 4; cart.knifeCount = 8; cart.holdStatus = 'OVERNIGHT'; cart.comment = 'รอเที่ยว 2'
    cart.addAddition({ scope: cart.lines[1].uid, mode: 'perKg', value: 1 })
    cart.photos.push({ id: 1, image: 'data:a', thumb: 'data:b' })
    cart.arcTarget = '40'; cart.arcBaskets = '5'; cart.arcAssumedKg = '60'
    return s
  }
  const back = (cart, data) => cart.restore(data, data.lines, 'h1', data.summary.arc)

  it('เก็บแล้วเรียกกลับได้ครบ ยอดเท่าเดิม และเพิ่มราคายังผูกกับแถวเดิม', () => {
    const { cart } = filled()
    const total = cart.total
    const data = JSON.parse(JSON.stringify(cart.snapshot({ billDate: '2026-12-28', gradeOf: () => 'A' })))
    expect(data.summary).toMatchObject({ name: 'ลุงดำ', arc: true, rows: 2, net: 120 })
    cart.reset()
    back(cart, data)
    cart.arcOn = true
    expect(cart.total).toBe(total)
    expect(cart.additions[0].scope).toBe(cart.lines[1].uid)
    expect([cart.customerName, cart.dryness, cart.porosity, cart.knifeCount, cart.holdStatus, cart.comment]).toEqual(['ลุงดำ', 6, 4, 8, 'OVERNIGHT', 'รอเที่ยว 2'])
    expect([cart.arcTarget, cart.arcBaskets, cart.arcAssumedKg, cart.photos.length, cart.holdId, cart.holdArc]).toEqual(['40', '5', '60', 1, 'h1', true])
    expect(cart.lines[0]).not.toHaveProperty('grade')
  })

  it('บิลที่ไม่ใช้ arc ไม่เก็บข้อมูล arc และล็อกว่าไม่ใช้', () => {
    const { cart } = filled()
    cart.arcOn = false
    const data = cart.snapshot()
    expect(data.summary.arc).toBe(false)
    expect(data).not.toHaveProperty('arc')
  })

  it('ออกบิลส่ง holdId · ลบจนว่างหรือล้าง = หลุดจากบิลชะลอ', async () => {
    const { cart } = filled()
    const data = cart.snapshot()
    back(cart, data)
    cart.arcOn = true
    const sent = await cart.submit()
    expect(sent.holdId).toBe('h1'); expect(cart.holdId).toBeNull()
    back(cart, data)
    await nextTick()
    cart.photos = []
    for (const l of [...cart.lines]) cart.removeLine(l.uid)
    await nextTick()
    expect(cart.holdId).toBeNull(); expect(cart.holdArc).toBeNull()
  })

  it('ค่าที่เติมอัตโนมัติไม่ทับราคาที่จำไว้ในบิลชะลอ', async () => {
    const cart = reactive({ arcOn: true, arcTarget: '', arcBaskets: '', restoreSeq: 0, name: '' })
    useArcTargetAutofill({ cart, drc: computed(() => 55), price: computed(() => 76), customerKey: computed(() => cart.name) })
    expect(cart.arcTarget).not.toBe('')
    Object.assign(cart, { name: 'ลุงดำ', arcTarget: '39', arcBaskets: '4', restoreSeq: 1 })
    await nextTick()
    expect([cart.arcTarget, cart.arcBaskets]).toEqual(['39', '4'])
  })
})
