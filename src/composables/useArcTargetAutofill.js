import { computed, ref, watch } from 'vue'
import { ARC_DEFAULT_BASKETS, suggestArcTarget } from '@/utils/arcTarget'

/**
 * arc: เติม "ราคาจริงที่จะรับซื้อ" (ช่อง 1) ให้อัตโนมัติจาก ราคาโรงงาน x DRC% ของลูกค้า − 0.5 พร้อมจำนวนเข่งเริ่มต้น 1
 *   - ทำเฉพาะเมื่อใช้ arc กับใบนี้ (cart.arcOn) และมีทั้งราคาโรงงานและ DRC% ของลูกค้าที่เลือก
 *   - ผู้ใช้พิมพ์ช่องไหนเอง (onTargetInput/onBasketsInput) = ระบบเลิกยุ่งกับช่องนั้น (จนกว่าจะเปลี่ยนลูกค้า — เฉพาะช่องราคา)
 *   - ยังไม่พิมพ์เอง: ราคาโรงงาน/DRC% เปลี่ยน → ค่าที่เติมให้ตามไปด้วย
 *   - เข้าหน้า/เปิดใช้ใหม่แล้วช่องมีค่าอยู่ก่อน = ถือเป็นค่าของผู้ใช้ ไม่ทับ
 * @param cart  ตะกร้า (arcOn, arcTarget, arcBaskets)
 * @param drc   ref/computed DRC% ของลูกค้าที่เลือก (null = ยังไม่มี)
 * @param price ref/computed ราคาโรงงานวันนี้ (null = ยังไม่ตั้ง)
 * @param customerKey ref/computed ที่เปลี่ยนค่าเมื่อเปลี่ยน/ล้างลูกค้า
 */
export function useArcTargetAutofill({ cart, drc, price, customerKey }) {
  const suggested = computed(() => suggestArcTarget(price.value, drc.value))
  const ownTarget = ref(cart.arcTarget === '') // ระบบเป็นผู้กรอกช่องราคาได้อยู่
  const ownBaskets = ref(cart.arcBaskets === '')
  const autoTarget = ref('') // ค่าที่ระบบเติมให้ล่าสุด (ว่าง = ยังไม่ได้เติม)
  let autoBaskets = ''
  let lastKey = customerKey.value
  let lastRestore = cart.restoreSeq

  watch([suggested, () => cart.arcOn, customerKey, () => cart.restoreSeq], ([s, on, key, restored]) => {
    if (restored !== lastRestore) { // เรียกบิลชะลอกลับมา: ค่าที่จำไว้ถือเป็นค่าของผู้ใช้ ห้ามเขียนทับ
      lastRestore = restored
      lastKey = key
      ownTarget.value = cart.arcTarget === ''
      ownBaskets.value = cart.arcBaskets === ''
      autoTarget.value = ''
    } else if (key !== lastKey) { // เปลี่ยน/ล้างลูกค้า = ใบใหม่หรือคนใหม่ → ให้ระบบเสนอราคาใหม่
      lastKey = key
      ownTarget.value = true
      if (cart.arcBaskets === '') ownBaskets.value = true
    }
    if (!on) return
    if (s == null) {
      // ไม่มีค่าแนะนำแล้ว (เช่น ล้างลูกค้า): ล้างเฉพาะค่าที่ระบบเติมเองและผู้ใช้ยังไม่แตะ
      if (ownTarget.value && autoTarget.value && cart.arcTarget === autoTarget.value) cart.arcTarget = ''
      autoTarget.value = ''
      return
    }
    if (ownTarget.value) {
      const v = String(s)
      if (cart.arcTarget !== v) cart.arcTarget = v
      autoTarget.value = v
      if (ownBaskets.value && (cart.arcBaskets === '' || cart.arcBaskets === autoBaskets)) { cart.arcBaskets = ARC_DEFAULT_BASKETS; autoBaskets = ARC_DEFAULT_BASKETS }
    }
  }, { immediate: true })

  return {
    suggested,
    /** ค่าที่ระบบเติมให้และยังไม่ถูกแก้ (ไว้แสดงคำอธิบายใต้ช่อง) */
    autoFilled: computed(() => !!autoTarget.value && ownTarget.value && cart.arcTarget === autoTarget.value),
    onTargetInput() { ownTarget.value = false },
    onBasketsInput() { ownBaskets.value = false },
  }
}
