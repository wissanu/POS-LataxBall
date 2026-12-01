import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useCartStore } from './cart'
import { useFactoryDayStore } from './factoryDay'
import { usePriceBoardStore } from './priceBoard'
import { orderService } from '@/services/orderService'
import { round2, toNumber } from '@/utils/format'

/**
 * หน้ารับออเดอร์ใหม่: คาดการณ์ DRC% ของลูกค้าที่เลือก (ค่าเดียวกับหน้า "ข้อมูลลูกค้า" ปรับตามลักษณะยางที่จด) แล้วคิดกำไรรายเกรด
 *   กำไร/กก. = ราคาโรงงาน x DRC% − ราคาเกรด (ยางก้อนถ้วยเท่านั้น · ไม่รวมเพิ่มราคา · สวนคิดเฉพาะส่วนที่ร้านจ่ายตาม sharePct%)
 *   เกณฑ์สี: ใช้ DRC "ค่าประมาณ" (ตรงกับหน้าประเมินราคา) — กำไร/กก. ≥ MIN_PROFIT_PER_KG (0.50) = เขียว · ต่ำกว่านั้น/ติดลบ = แดง · ปกติแสดงเฉพาะเขียว (แดงโผล่เมื่อกด "แสดงทั้งหมด")
 *   กำไรสุทธิคาดการณ์ = กำไร/กก. x น้ำหนักยางก้อนถ้วยในตะกร้า (ยังไม่ชั่ง = น้ำหนักเฉลี่ยต่อบิลของลูกค้า)
 */
/** เกณฑ์กำไรขั้นต่ำต่อ กก. ที่ "คุ้มเสียเวลา" (บาท/กก.) — กำไร/กก. ≥ ค่านี้ = เขียว · ต่ำกว่านี้ (รวมติดลบ) = แดง ซ่อนไว้จนกด "แสดงทั้งหมด" */
export const MIN_PROFIT_PER_KG = 0.5

export const useProfitFilterStore = defineStore('profitFilter', () => {
  const cart = useCartStore()
  const day = useFactoryDayStore()
  const board = usePriceBoardStore()

  const est = ref(null) // ผลจาก POST /orders/estimate ของลูกค้าที่เลือก
  const error = ref('')
  const showAll = ref(false) // ผู้ใช้เลือกแสดงทุกเกรด (ปิดการกรอง)
  let req = 0
  let timer = null

  const customerReady = computed(() => (cart.customerType === 'member' ? !!cart.member : !!cart.cleanName))

  async function fetchEst() {
    const id = ++req
    try {
      const r = await orderService.estimate({
        customer: cart.customer, ...(board.isBackdated ? { billDate: board.date } : {}),
        ...(cart.dryness ? { dryness: cart.dryness } : {}), ...(cart.porosity ? { porosity: cart.porosity } : {}), ...(cart.knifeCount ? { knifeCount: cart.knifeCount } : {}),
      })
      if (id === req) { est.value = r; error.value = '' }
    } catch { if (id === req) { est.value = null; error.value = 'คาดการณ์ DRC ไม่สำเร็จ' } }
  }
  // เลือก/เปลี่ยนลูกค้า หรือจดลักษณะยาง → คำนวณใหม่ (หน่วงเล็กน้อยตอนพิมพ์ชื่อ)
  watch(() => [customerReady.value, cart.customerType, cart.memberId, cart.cleanName, cart.dryness, cart.porosity, cart.knifeCount, board.date], () => {
    clearTimeout(timer)
    if (!customerReady.value) { est.value = null; error.value = ''; return }
    timer = setTimeout(fetchEst, 350)
  }, { immediate: true })
  watch(() => [cart.customerType, cart.memberId, cart.cleanName], () => { showAll.value = false }) // เปลี่ยนลูกค้า → กลับมากรองตามเดิม

  const cupKg = computed(() => round2(cart.lines.filter((l) => (l.productType ?? 'CUP_LUMP') !== 'FOAM').reduce((a, l) => a + cart.netOf(l), 0)))
  const kgBasis = computed(() => (cupKg.value > 0 ? { kg: cupKg.value, from: 'cart' } : est.value?.avgKg > 0 ? { kg: est.value.avgKg, from: 'avg' } : { kg: null, from: null }))
  const shareRatio = computed(() => (cart.customerType === 'garden' && cart.sharePctValid ? toNumber(cart.sharePct) / 100 : 1))
  const price = computed(() => day.price)
  const drc = computed(() => est.value?.drcPct ?? null)
  const ownHistory = computed(() => est.value?.basis === 'CUSTOMER') // ลูกค้ามีประวัติ DRC ของตัวเอง
  /** เปิดการกรอง/แสดงกำไรรายเกรด: ต้องมีลูกค้า + DRC + ราคาโรงงาน */
  const active = computed(() => customerReady.value && drc.value != null && price.value != null)
  const filtering = computed(() => active.value && !showAll.value)

  /** คิดกำไรของเกรดที่ราคา p (บาท/กก.) — null ถ้ายังคิดไม่ได้ */
  function gradeProfit(p) {
    if (!active.value) return null
    const cost = p * shareRatio.value
    const perKg = (price.value * drc.value) / 100 - cost
    const kg = kgBasis.value.kg
    const p2 = round2(perKg)
    return { perKg: p2, ok: p2 >= MIN_PROFIT_PER_KG, low: p2 >= 0 && p2 < MIN_PROFIT_PER_KG, net: kg == null ? null : round2(perKg * kg), kg } // เขียว = ถึงเกณฑ์ขั้นต่ำ (ตามค่าที่แสดงบนป้าย)
  }
  return { MIN: MIN_PROFIT_PER_KG, est, error, showAll, customerReady, cupKg, kgBasis, price, drc, ownHistory, active, filtering, gradeProfit, fetchEst }
})
