import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { targetPriceService } from '@/services/targetPriceService'
import { bangkokDate } from '@/utils/dates'
import { useAuthStore } from './auth'

/**
 * ราคารับซื้อที่ควรซื้อ — สถานะ "วันธรรมดาที่ยังไม่ได้จด" ใช้ร่วมกันระหว่างป๊อปอัปเตือน (PosLayout) และแผงในหน้าประเมินราคา
 *   เด้งเตือนตอนเปิดโปรแกรมของวันที่เปิดร้าน (และตอนกลับมาที่หน้าต่างหลังข้ามวัน) · "ไว้ทีหลัง" = ไม่เด้งซ้ำอีกในวันนั้น (เครื่องนี้)
 */
export const useTargetPriceStore = defineStore('targetPrice', () => {
  const auth = useAuthStore()
  const enabled = computed(() => auth.can('report.view'))
  const missing = ref({ dates: [], count: 0, todayDone: false, todayIsWeekday: false })
  const loaded = ref(false)
  const popupOpen = ref(false)
  let checkedDay = ''

  const snoozeKey = () => `tp.snooze.${auth.user?.id ?? ''}`
  const snoozed = () => { try { return localStorage.getItem(snoozeKey()) === bangkokDate() } catch { return false } }

  async function refresh() {
    if (!enabled.value) return missing.value
    try {
      missing.value = await targetPriceService.missing()
      loaded.value = true
    } catch { /* ตรวจไม่ได้ก็ไม่รบกวนการทำงาน */ }
    return missing.value
  }
  /** ตอนเปิดโปรแกรม/ข้ามวัน: โหลดรายการวันที่ขาด แล้วเด้งเตือนถ้ามี (และไม่ได้กด "ไว้ทีหลัง" ของวันนี้) */
  async function checkOnOpen() {
    if (!enabled.value) return
    const today = bangkokDate()
    if (checkedDay === today) return
    checkedDay = today
    await refresh()
    if (missing.value.count > 0 && !snoozed()) popupOpen.value = true
  }
  function snoozeToday() {
    try { localStorage.setItem(snoozeKey(), bangkokDate()) } catch { /* ไม่เป็นไร */ }
    popupOpen.value = false
  }
  async function skipDates(dates) {
    await targetPriceService.skip(dates)
    await refresh()
    if (!missing.value.count) popupOpen.value = false
  }
  return { enabled, missing, loaded, popupOpen, refresh, checkOnOpen, snoozeToday, skipDates }
})
