import { describe, expect, it } from 'vitest'
import { isArcShortcut } from './arcShortcut'

const ev = (o) => ({ ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, code: '', key: '', ...o })
describe('isArcShortcut (Ctrl+Shift+K / Ctrl+Shift+า)', () => {
  it('แป้นอังกฤษ: K / k', () => {
    expect(isArcShortcut(ev({ code: 'KeyK', key: 'K' }))).toBe(true)
    expect(isArcShortcut(ev({ code: 'KeyK', key: 'k' }))).toBe(true)
  })
  it('แป้นไทย: แป้นตำแหน่ง K ได้ทั้งตัวอักษร "า" และตัวที่ได้เมื่อกด Shift', () => {
    expect(isArcShortcut(ev({ code: 'KeyK', key: 'า' }))).toBe(true)
    expect(isArcShortcut(ev({ code: 'KeyK', key: 'ษ' }))).toBe(true) // ดูจากตำแหน่งแป้น ไม่ผูกกับตัวอักษร
    expect(isArcShortcut(ev({ code: '', key: 'า' }))).toBe(true) // ไม่มี code ก็ยังรู้จัก "า"
  })
  it('ต้องกด Ctrl + Shift ครบ และห้ามมี Alt/Meta', () => {
    expect(isArcShortcut(ev({ code: 'KeyK', key: 'k', ctrlKey: false }))).toBe(false)
    expect(isArcShortcut(ev({ code: 'KeyK', key: 'k', shiftKey: false }))).toBe(false)
    expect(isArcShortcut(ev({ code: 'KeyK', key: 'k', altKey: true }))).toBe(false)
    expect(isArcShortcut(ev({ code: 'KeyK', key: 'k', metaKey: true }))).toBe(false)
  })
  it('แป้นอื่นไม่ทำงาน', () => {
    expect(isArcShortcut(ev({ code: 'KeyJ', key: 'J' }))).toBe(false)
    expect(isArcShortcut(ev({ code: 'KeyL', key: 'ส' }))).toBe(false)
    expect(isArcShortcut(null)).toBe(false)
  })
})
