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
  let inflight = null

  const active = computed(() => owner.value && loaded.value && enabled.value)

  function apply(s) {
    enabled.value = !!s.enabled
    config.value = s.config
    profiles.value = s.profiles ?? []
    loaded.value = true
  }
  async function ensure(force = false) {
    if (!owner.value) return
    if (loaded.value && !force) return
    inflight ??= arcService.state().then(apply).catch(() => {}).finally(() => { inflight = null })
    await inflight
  }
  async function toggle() {
    if (!owner.value) return null
    await ensure()
    apply(await arcService.setEnabled(!enabled.value))
    return enabled.value
  }
  async function saveConfig(cfg) { apply(await arcService.saveConfig(cfg)) }

  return { owner, enabled, config, profiles, loaded, active, ensure, toggle, saveConfig }
})
