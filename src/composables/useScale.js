import { ref, computed, watch, onBeforeUnmount, getCurrentInstance, toValue } from 'vue'
import { scaleService } from '@/services/scaleService'

const POLL_MS = 250 // ถามเครื่องชั่งทุกกี่มิลลิวินาที (เฉพาะตอน active)
const RETRY_MS = 2000 // ถามไม่สำเร็จ (API ล่ม/ออฟไลน์) รอก่อนลองใหม่
const FRESH_MS = 3000 // ค่าที่เก่ากว่านี้ไม่แสดงเป็นน้ำหนักสด (เครื่องที่ส่งเฉพาะตอนกดปุ่มจะเงียบเป็นปกติ)

/**
 * อ่านน้ำหนักจากเครื่องชั่งผ่าน API ขณะ `active` เป็น true (เช่น หน้าต่างกรอกน้ำหนักเปิดอยู่)
 *   - onSettled(kg, settled) ถูกเรียก "ครั้งเดียวต่อการชั่ง" เมื่อได้น้ำหนักนิ่งใหม่ — การชั่งที่นิ่งไปแล้วก่อนเริ่ม (active) จะถูกข้าม
 *   - ถ้า API ตอบว่าไม่ได้เปิดใช้เครื่องชั่ง (enabled=false) จะหยุดถามและ `enabled` เป็น false (หน้าเว็บซ่อนป้ายสถานะ)
 */
export function useScale(active, onSettled) {
  const state = ref(null)
  const failed = ref(false)
  const enabled = computed(() => failed.value || state.value?.enabled !== false)
  const connected = computed(() => !failed.value && !!state.value?.connected)
  const live = computed(() => {
    const s = state.value
    if (!connected.value || !s || s.kg == null || s.ageMs == null || s.ageMs > FRESH_MS) return null
    return { kg: s.kg, stable: !!s.stable }
  })

  let timer = null
  let baseline = null // id ของการชั่งที่นิ่งอยู่ก่อนเริ่ม — ไม่เอามากรอก
  let running = false

  async function tick() {
    if (!running) return
    let next = POLL_MS
    try {
      const s = await scaleService.state()
      if (!running) return
      failed.value = false
      state.value = s
      if (s.enabled === false) { running = false; return } // ไม่ได้เปิดใช้ → ไม่ต้องถามต่อ
      const id = s.settled?.id ?? 0
      if (baseline === null) baseline = id
      else if (id > baseline) {
        baseline = id
        try { onSettled?.(s.settled.kg, s.settled) } catch (e) { console.error('scale onSettled', e) }
      }
    } catch {
      if (!running) return
      failed.value = true
      next = RETRY_MS
    }
    timer = setTimeout(tick, next)
  }

  function start() {
    if (running) return
    running = true
    baseline = null
    tick()
  }
  function stop() {
    running = false
    clearTimeout(timer)
    timer = null
  }

  watch(() => toValue(active), (on) => (on ? start() : stop()), { immediate: true })
  if (getCurrentInstance()) onBeforeUnmount(stop)

  return { state, enabled, connected, live }
}
