import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref, nextTick } from 'vue'

const state = vi.fn()
vi.mock('@/services/scaleService', () => ({ scaleService: { state: (...a) => state(...a) } }))
const { useScale } = await import('./useScale')

const snap = (over = {}) => ({ enabled: true, connected: true, port: 'COM3', kg: 0, stable: true, ageMs: 10, settled: null, error: '', ...over })
const settled = (id, kg) => ({ id, kg, at: 1 })
const tick = (ms = 260) => vi.advanceTimersByTimeAsync(ms)

describe('useScale', () => {
  beforeEach(() => { vi.useFakeTimers(); state.mockReset() })
  afterEach(() => vi.useRealTimers())

  it('ข้ามการชั่งที่นิ่งอยู่ก่อนเปิด · เรียก onSettled ครั้งเดียวต่อการชั่งใหม่', async () => {
    const got = []
    const active = ref(true)
    state.mockResolvedValueOnce(snap({ settled: settled(4, 40) })) // วางค้างอยู่ก่อนเปิดหน้าต่าง
    state.mockResolvedValue(snap({ settled: settled(4, 40) }))
    useScale(active, (kg, s) => got.push([kg, s.id]))
    await tick(10)
    await tick()
    expect(got).toEqual([])

    state.mockResolvedValue(snap({ kg: 52.4, settled: settled(5, 52.4) }))
    await tick()
    await tick()
    await tick()
    expect(got).toEqual([[52.4, 5]]) // ถามซ้ำหลายรอบ ค่าเดิม → ไม่เรียกซ้ำ

    state.mockResolvedValue(snap({ kg: 61.2, settled: settled(6, 61.2) }))
    await tick()
    expect(got).toEqual([[52.4, 5], [61.2, 6]])
  })

  it('หยุดถามเมื่อ active = false และเริ่มใหม่ (baseline ใหม่) เมื่อเปิดอีกครั้ง', async () => {
    const got = []
    const active = ref(true)
    state.mockResolvedValue(snap({ settled: settled(1, 50) }))
    useScale(active, (kg) => got.push(kg))
    await tick(10)
    active.value = false
    await nextTick()
    const calls = state.mock.calls.length
    await tick(1000)
    expect(state.mock.calls.length).toBe(calls)

    state.mockResolvedValue(snap({ settled: settled(2, 55) })) // ชั่งระหว่างที่หน้าต่างปิด
    active.value = true
    await nextTick()
    await tick(10)
    await tick()
    expect(got).toEqual([]) // เปิดใหม่ → ค่าที่นิ่งไปแล้วถือเป็น baseline ไม่กรอก
  })

  it('API ไม่ได้เปิดใช้เครื่องชั่ง (enabled=false) → หยุดถาม', async () => {
    state.mockResolvedValue(snap({ enabled: false, connected: false }))
    const sc = useScale(ref(true), () => {})
    await tick(10)
    const calls = state.mock.calls.length
    await tick(2000)
    expect(state.mock.calls.length).toBe(calls)
    expect(sc.enabled.value).toBe(false)
  })

  it('ถามไม่สำเร็จ → connected = false แล้วลองใหม่ · ค่าเก่าเกิน 3 วินาทีไม่แสดงเป็นน้ำหนักสด', async () => {
    state.mockRejectedValue(new Error('network'))
    const sc = useScale(ref(true), () => {})
    await tick(10)
    expect(sc.connected.value).toBe(false)
    expect(sc.enabled.value).toBe(true) // ยังแสดงป้าย "ยังไม่เชื่อมต่อ"

    state.mockResolvedValue(snap({ kg: 12.3, stable: false }))
    await tick(2100)
    expect(sc.live.value).toEqual({ kg: 12.3, stable: false })
    state.mockResolvedValue(snap({ kg: 12.3, ageMs: 9000 }))
    await tick(300)
    expect(sc.live.value).toBeNull()
  })
})
