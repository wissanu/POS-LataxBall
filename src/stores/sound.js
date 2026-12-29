import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { DEFAULT_SOUND, isSoundId, playSound } from '@/utils/sound'

const KEY = 'eatspace.sound'
const DEFAULT_VOLUME = 70

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? {} } catch { return {} }
}
const clampVolume = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : DEFAULT_VOLUME }

/**
 * เสียงแจ้ง "ชั่งเสร็จแล้ว" — เก็บในเบราว์เซอร์ของเครื่องนี้ (localStorage) เพราะลำโพงเป็นของแต่ละเครื่อง
 * (เครื่องที่ต่อเครื่องชั่งตั้งเสียง/ความดังได้ไม่ซ้ำกับเครื่องอื่น) — ตั้งค่าได้ที่หน้า จัดแต่งระบบ › เสียง
 */
export const useSoundStore = defineStore('sound', () => {
  const saved = read()
  const choice = ref(isSoundId(saved.choice) ? saved.choice : DEFAULT_SOUND)
  const volume = ref(saved.volume === undefined ? DEFAULT_VOLUME : clampVolume(saved.volume))

  watch([choice, volume], () => {
    try { localStorage.setItem(KEY, JSON.stringify({ choice: choice.value, volume: volume.value })) } catch { /* เต็ม/ปิดไว้ ไม่เป็นไร */ }
  })

  /** เล่นเสียงที่ตั้งไว้ (ตอนชั่งเสร็จ) */
  const notify = () => playSound(choice.value, volume.value / 100)
  /** ลองฟังเสียงใดเสียงหนึ่งด้วยความดังปัจจุบัน (หน้าตั้งค่า) */
  const preview = (id = choice.value) => playSound(id, volume.value / 100)

  return { choice, volume, notify, preview }
})
