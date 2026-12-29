import { describe, expect, it } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { useArcTargetAutofill } from './useArcTargetAutofill'

function mk({ arcOn = true, target = '', baskets = '', drc = null, price = 76, key = 'general||' } = {}) {
  const cart = reactive({ arcOn, arcTarget: target, arcBaskets: baskets })
  const drcR = ref(drc), priceR = ref(price), keyR = ref(key)
  const scope = effectScope()
  const auto = scope.run(() => useArcTargetAutofill({ cart, drc: drcR, price: priceR, customerKey: keyR }))
  return { cart, drcR, priceR, keyR, auto, scope }
}
const tick = async () => { await nextTick(); await nextTick() }

describe('arc: เติมราคาจริงที่จะรับซื้อให้อัตโนมัติ', () => {
  it('เลือกลูกค้า (DRC 55%) ราคาโรงงาน 76 → ช่อง 1 = 41.3 และจำนวนเข่ง = 1 ทันที', async () => {
    const t = mk(); await tick()
    expect(t.cart.arcTarget).toBe('')
    t.keyR.value = 'member|m1|'; t.drcR.value = 55; await tick()
    expect(t.cart.arcTarget).toBe('41.3'); expect(t.cart.arcBaskets).toBe('1'); expect(t.auto.autoFilled.value).toBe(true)
  })
  it('ไม่ใช้ arc กับใบนี้ = ไม่เติม · เปิดใช้ทีหลัง = เติมให้', async () => {
    const t = mk({ arcOn: false, drc: 55 }); await tick()
    expect(t.cart.arcTarget).toBe(''); expect(t.cart.arcBaskets).toBe('')
    t.cart.arcOn = true; await tick()
    expect(t.cart.arcTarget).toBe('41.3'); expect(t.cart.arcBaskets).toBe('1')
  })
  it('ยังไม่มีราคาโรงงาน/DRC% = ไม่เติม', async () => {
    const t = mk({ price: null, drc: 55 }); await tick(); expect(t.cart.arcTarget).toBe('')
    t.priceR.value = 76; t.drcR.value = null; await tick(); expect(t.cart.arcTarget).toBe('')
  })
  it('ผู้ใช้ยังไม่แตะ: ราคาโรงงานเปลี่ยน → ค่าที่เติมให้ตามไปด้วย', async () => {
    const t = mk({ drc: 55 }); await tick()
    t.priceR.value = 77; await tick(); expect(t.cart.arcTarget).toBe('41.85')
  })
  it('ผู้ใช้พิมพ์ราคาเอง: ไม่ทับอีก แม้ราคาโรงงาน/DRC% เปลี่ยน', async () => {
    const t = mk({ drc: 55 }); await tick()
    t.cart.arcTarget = '40'; t.auto.onTargetInput(); await tick()
    t.priceR.value = 80; t.drcR.value = 60; await tick()
    expect(t.cart.arcTarget).toBe('40'); expect(t.auto.autoFilled.value).toBe(false)
  })
  it('ผู้ใช้แก้จำนวนเข่งเอง: ไม่ทับ แม้ราคาถูกเติมใหม่', async () => {
    const t = mk({ drc: 55 }); await tick()
    t.cart.arcBaskets = '5'; t.auto.onBasketsInput()
    t.priceR.value = 78; await tick()
    expect(t.cart.arcBaskets).toBe('5'); expect(t.cart.arcTarget).toBe('42.4')
  })
  it('เปลี่ยนลูกค้า: ราคาที่เคยพิมพ์เองของคนก่อนถูกแทนด้วยค่าแนะนำของคนใหม่ · จำนวนเข่งที่พิมพ์เองคงเดิม', async () => {
    const t = mk({ drc: 55, key: 'a' }); await tick()
    t.cart.arcTarget = '40'; t.auto.onTargetInput(); t.cart.arcBaskets = '7'; t.auto.onBasketsInput()
    t.keyR.value = 'b'; t.drcR.value = 50; await tick()
    expect(t.cart.arcTarget).toBe('37.5'); expect(t.cart.arcBaskets).toBe('7')
  })
  it('กลับเข้าหน้าแล้วช่องมีค่าอยู่ก่อน (ผู้ใช้เคยกรอก): ไม่ทับ', async () => {
    const t = mk({ drc: 55, target: '39', baskets: '3' }); await tick()
    expect(t.cart.arcTarget).toBe('39'); expect(t.cart.arcBaskets).toBe('3')
  })
  it('ล้างลูกค้า: ล้างเฉพาะค่าที่ระบบเติมให้เอง (ค่าที่ผู้ใช้พิมพ์ไม่ถูกลบ)', async () => {
    const t = mk({ drc: 55, key: 'a' }); await tick()
    expect(t.cart.arcTarget).toBe('41.3')
    t.keyR.value = 'general||'; t.drcR.value = null; await tick()
    expect(t.cart.arcTarget).toBe('')
    const u = mk({ drc: 55, key: 'a' }); await tick()
    u.cart.arcTarget = '40'; u.auto.onTargetInput(); u.keyR.value = 'general||'; u.drcR.value = null; await tick()
    expect(u.cart.arcTarget).toBe('40')
  })
  it('หลังบันทึกบิล (ตะกร้าถูกรีเซ็ตและลูกค้าถูกล้าง) → ใบถัดไปเลือกลูกค้า เติมให้ใหม่', async () => {
    const t = mk({ drc: 55, key: 'a' }); await tick()
    t.cart.arcTarget = ''; t.cart.arcBaskets = ''; t.keyR.value = 'general||'; t.drcR.value = null; await tick()
    t.keyR.value = 'a'; t.drcR.value = 55; await tick()
    expect(t.cart.arcTarget).toBe('41.3'); expect(t.cart.arcBaskets).toBe('1')
  })
})
