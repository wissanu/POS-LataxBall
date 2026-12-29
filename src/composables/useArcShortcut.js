import { onBeforeUnmount, onMounted } from 'vue'
import { useArcStore } from '@/stores/arc'
import { useCartStore } from '@/stores/cart'
import { useToast } from '@/composables/useToast'
import { isArcShortcut } from '@/utils/arcShortcut'

/**
 * คีย์ลัดเปิด/ปิด arc (Ctrl+Shift+K หรือ Ctrl+Shift+า) — ใช้ได้ทุกหน้า (ผูกที่ PosLayout ครั้งเดียว)
 * ผู้ใช้ที่ไม่ใช่เจ้าของ arc: กดแล้วไม่เกิดอะไรเลย (ไม่แม้แต่ preventDefault จึงไม่รบกวนคีย์ลัดของเบราว์เซอร์)
 * ความปลอดภัยระหว่างกรอกออเดอร์:
 *   - ไม่ทำงานถ้าเป็นการกดค้าง (repeat) หรือกำลังพิมพ์ด้วย IME (ไทย/จีน…) เพื่อไม่ให้สลับรัว ๆ
 *   - ไม่ทำงานระหว่างกำลังสลับอยู่ / กำลังส่งบิล / มีหน้าต่าง (modal) เปิดอยู่ — แจ้งข้อความกลาง ๆ ให้ลองใหม่
 *   - สลับแล้วข้อมูลที่กรอกไว้ในออเดอร์ (น้ำหนัก ภาชนะ ลูกค้า ราคาจริงที่ตั้งใจ จำนวนตะกร้า) ไม่หายและไม่ถูกแก้ · เปิดกลับมาจะได้ค่าเดิมต่อ
 *   - กลับมาที่หน้าต่าง/แท็บนี้ → โหลดสถานะ arc จากเซิร์ฟเวอร์ใหม่ (กรณีสลับจากอีกแท็บ/เครื่องหนึ่ง)
 */
/** ตัวจัดการคีย์ (แยกออกมาเพื่อทดสอบได้โดยไม่ต้องมีเบราว์เซอร์) */
export function makeArcKeyHandler({ arc, cart, toast, doc = document }) {
  return async function onKey(e) {
    if (!isArcShortcut(e)) return
    if (!arc.owner) return
    e.preventDefault(); e.stopPropagation() // อย่าให้ช่องกรอก/หน้าต่างอื่นเห็นคีย์นี้
    if (e.repeat || e.isComposing || e.keyCode === 229) return
    if (arc.busy || cart.submitting) { toast.info('กำลังบันทึก รอสักครู่แล้วลองอีกครั้ง'); return }
    if (doc.querySelector('[role="dialog"][aria-modal="true"]')) { toast.info('ปิดหน้าต่างที่เปิดอยู่ก่อน แล้วลองอีกครั้ง'); return }
    if (cart.holdArc != null && arc.enabled === cart.holdArc) { toast.info('บิลที่ชะลอไว้ล็อกโหมดนี้อยู่ ออกบิลหรือกดชะลอบิลก่อน'); return }
    try { await arc.toggle(); toast.success('บันทึกแล้ว') } catch { toast.error('บันทึกไม่สำเร็จ') }
  }
}

export function useArcShortcut() {
  const arc = useArcStore(), cart = useCartStore(), toast = useToast()
  const onKey = makeArcKeyHandler({ arc, cart, toast })
  const onVisible = () => { if (document.visibilityState === 'visible' && arc.owner && !arc.busy) arc.ensure(true) }

  onMounted(() => {
    window.addEventListener('keydown', onKey, true) // capture: ทำงานก่อนตัวจัดการของช่องกรอก
    document.addEventListener('visibilitychange', onVisible)
    arc.ensure()
  })
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKey, true)
    document.removeEventListener('visibilitychange', onVisible)
  })
}
