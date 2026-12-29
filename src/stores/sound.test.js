// ทดสอบการตั้งค่าเสียงแจ้งชั่งเสร็จ   รัน: npm run test:arc
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { DEFAULT_SOUND, SOUNDS } from '@/utils/sound'
import { useSoundStore } from './sound'

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init))
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }
}

describe('เสียงแจ้งชั่งเสร็จ: การตั้งค่า', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('ค่าเริ่มต้น = เสียงคริสต์มาส · ความดัง 70 · รหัสเสียงไม่ซ้ำและมี "ปิดเสียง"', () => {
    vi.stubGlobal('localStorage', fakeStorage())
    const s = useSoundStore()
    expect(s.choice).toBe(DEFAULT_SOUND); expect(s.volume).toBe(70)
    expect(new Set(SOUNDS.map((x) => x.id)).size).toBe(SOUNDS.length)
    expect(SOUNDS.some((x) => x.id === 'off')).toBe(true)
  })

  it('จำค่าที่เลือกไว้ในเครื่อง (localStorage) และอ่านกลับมาได้', async () => {
    const st = fakeStorage(); vi.stubGlobal('localStorage', st)
    const s = useSoundStore()
    s.choice = 'chime'; s.volume = 40
    await nextTick()
    expect(JSON.parse(st.getItem('eatspace.sound'))).toEqual({ choice: 'chime', volume: 40 })
    setActivePinia(createPinia())
    const again = useSoundStore()
    expect(again.choice).toBe('chime'); expect(again.volume).toBe(40)
  })

  it('ค่าที่เก็บไว้เพี้ยน (รหัสเสียงไม่มี / ความดังเกินช่วง / JSON เสีย) → ใช้ค่าปลอดภัย', () => {
    vi.stubGlobal('localStorage', fakeStorage({ 'eatspace.sound': JSON.stringify({ choice: 'nope', volume: 999 }) }))
    let s = useSoundStore()
    expect(s.choice).toBe(DEFAULT_SOUND); expect(s.volume).toBe(100)
    setActivePinia(createPinia())
    vi.stubGlobal('localStorage', fakeStorage({ 'eatspace.sound': '{เสีย' }))
    s = useSoundStore()
    expect(s.choice).toBe(DEFAULT_SOUND); expect(s.volume).toBe(70)
  })
})
