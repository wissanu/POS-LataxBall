import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { arcService } from '@/services/arcService'
import { useAuthStore } from './auth'
import { defaultConfig } from '@/utils/arc-calc'

/**
 * arc — สถานะเปิด/ปิด + ค่าตั้งค่า (เฉพาะผู้ใช้ที่ API ส่งธง arc มาให้ตอนล็อกอิน; ผู้ใช้อื่นไม่เรียก API เลย)
 *   active = เป็นผู้ใช้ที่ถูกต้อง + เปิดอยู่  → ทุกส่วนของหน้าเว็บที่เกี่ยวกับ arc ใช้ active ตัวเดียว
 */
export const useArcStore = defineStore('arc', () => {
  const auth = useAuthStore()
  const owner = computed(() => auth.user?.arc === true)
  const enabled = ref(false)
  const config = ref(defaultConfig())
  const profiles = ref([])
  const loaded = ref(false)
  const busy = ref(false) // กำลังเปิด/ปิดอยู่ (กันกดซ้ำ/กดซ้อนระหว่างรอเซิร์ฟเวอร์)
  const revision = ref(0) // เพิ่มทุกครั้งที่สถานะเปิด/ปิดเปลี่ยนจริง → หน้าที่ข้อมูลมาจากเซิร์ฟเวอร์ตามสถานะ arc (รายการออเดอร์/รายงาน) ใช้โหลดใหม่
  let inflight = null
  let stateSeq = 0 // ผลโหลดสถานะที่เริ่มก่อนการเปิด/ปิดจะถูกทิ้ง (กันค่าเก่าไปทับค่าใหม่)

  const active = computed(() => owner.value && loaded.value && enabled.value)

  function apply(s) {
    if (loaded.value && enabled.value !== !!s.enabled) revision.value++
    enabled.value = !!s.enabled
    config.value = s.config
    profiles.value = s.profiles ?? []
    loaded.value = true
  }
  async function ensure(force = false) {
    if (!owner.value) return
    if (loaded.value && !force) return
    const my = stateSeq
    inflight ??= arcService.state().then((st) => { if (my === stateSeq) apply(st) }).catch(() => {}).finally(() => { inflight = null })
    await inflight
  }
  /** สลับเปิด/ปิด — คืนสถานะใหม่ · null = ไม่ได้ทำ (ไม่ใช่ผู้ใช้ที่ถูกต้อง หรือกำลังสลับอยู่) · ผิดพลาด = โยน error และสถานะเดิมไม่เปลี่ยน */
  async function toggle() {
    if (!owner.value || busy.value) return null
    busy.value = true
    stateSeq++
    try {
      await ensure()
      const next = !enabled.value
      const st = await arcService.setEnabled(next)
      stateSeq++
      apply(st)
      return enabled.value
    } finally {
      busy.value = false
    }
  }
  async function saveConfig(cfg) { apply(await arcService.saveConfig(cfg)) }

  return { owner, enabled, config, profiles, loaded, busy, revision, active, ensure, toggle, saveConfig }
})
