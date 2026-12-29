import { describe, expect, it, vi } from 'vitest'
import { makeArcKeyHandler } from './useArcShortcut'

const key = (o = {}) => ({ ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, code: 'KeyK', key: 'K', repeat: false, isComposing: false, keyCode: 75, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...o })
function mk({ owner = true, busy = false, submitting = false, modal = false, toggle = vi.fn(async () => true) } = {}) {
  const arc = { owner, busy, toggle }, cart = { submitting }, toast = { info: vi.fn(), success: vi.fn(), error: vi.fn() }
  const doc = { querySelector: vi.fn(() => (modal ? {} : null)) }
  return { arc, cart, toast, doc, onKey: makeArcKeyHandler({ arc, cart, toast, doc }) }
}

describe('คีย์ลัด arc: เงื่อนไขความปลอดภัย', () => {
  it('Ctrl+Shift+K และ Ctrl+Shift+า (แป้นไทย) สลับ arc ได้ทั้งคู่', async () => {
    const t = mk()
    await t.onKey(key()); await t.onKey(key({ key: 'า' }))
    expect(t.arc.toggle).toHaveBeenCalledTimes(2); expect(t.toast.success).toHaveBeenCalledTimes(2)
  })
  it('กดขณะโฟกัสอยู่ในช่องกรอก: ถูกดักไว้ ไม่ส่งต่อให้ช่องกรอก/เบราว์เซอร์', async () => {
    const t = mk(), e = key()
    await t.onKey(e)
    expect(e.preventDefault).toHaveBeenCalled(); expect(e.stopPropagation).toHaveBeenCalled()
  })
  it('ผู้ใช้ที่ไม่ใช่เจ้าของ: ไม่เกิดอะไรเลย (ไม่แม้แต่ preventDefault)', async () => {
    const t = mk({ owner: false }), e = key()
    await t.onKey(e)
    expect(t.arc.toggle).not.toHaveBeenCalled(); expect(e.preventDefault).not.toHaveBeenCalled(); expect(t.toast.success).not.toHaveBeenCalled()
  })
  it('คีย์อื่น/ไม่ครบ Ctrl+Shift: ไม่ทำงาน', async () => {
    const t = mk()
    await t.onKey(key({ key: 'j', code: 'KeyJ' })); await t.onKey(key({ shiftKey: false })); await t.onKey(key({ ctrlKey: false }))
    expect(t.arc.toggle).not.toHaveBeenCalled()
  })
  it('กดค้าง (repeat) และพิมพ์ด้วย IME: ไม่สลับ', async () => {
    const t = mk()
    await t.onKey(key({ repeat: true })); await t.onKey(key({ isComposing: true })); await t.onKey(key({ keyCode: 229 }))
    expect(t.arc.toggle).not.toHaveBeenCalled()
  })
  it('กำลังสลับอยู่ / กำลังส่งบิล: ไม่สลับ แจ้งให้รอ', async () => {
    const a = mk({ busy: true }); await a.onKey(key())
    const b = mk({ submitting: true }); await b.onKey(key())
    for (const t of [a, b]) { expect(t.arc.toggle).not.toHaveBeenCalled(); expect(t.toast.info).toHaveBeenCalledTimes(1) }
  })
  it('มีหน้าต่าง (modal) เปิดอยู่ เช่น หน้าต่างกรอกน้ำหนัก: ไม่สลับ', async () => {
    const t = mk({ modal: true }); await t.onKey(key())
    expect(t.arc.toggle).not.toHaveBeenCalled(); expect(t.toast.info).toHaveBeenCalledTimes(1)
  })
  it('บันทึกไม่สำเร็จ: แจ้ง error', async () => {
    const t = mk({ toggle: vi.fn(async () => { throw new Error('x') }) }); await t.onKey(key())
    expect(t.toast.error).toHaveBeenCalledTimes(1); expect(t.toast.success).not.toHaveBeenCalled()
  })
})
