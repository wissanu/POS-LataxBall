<script setup>
// arc — แผงเล็กในหน้าออเดอร์ใหม่ (เห็นเฉพาะผู้ใช้ที่ได้สิทธิ์ และเมื่อเปิด arc): ช่องกรอก + บรรทัดสรุป เท่านั้น
//   ส่วนเลือกเกรด/ดูกำไร = การ์ดเกรดเดิม (เพิ่มป้าย "ราคาจริง/แนะนำ" และคิดกำไรจากราคาจริงหลังหัก)
//   ส่วนกรอกน้ำหนัก = หน้าต่างกรอกน้ำหนักเดิม (แสดงน้ำหนักที่หัก/จ่ายในแต่ละแถว) · รายการด้านขวาแสดงหัก→จ่ายต่อแถว
import { computed, onBeforeUnmount, ref, watch, watchEffect } from 'vue'
import AppIcon from './AppIcon.vue'
import { useArcStore } from '@/stores/arc'
import { useCartStore } from '@/stores/cart'
import { useFactoryDayStore } from '@/stores/factoryDay'
import { useProfitFilterStore } from '@/stores/profitFilter'
import { useArcTargetAutofill } from '@/composables/useArcTargetAutofill'
import { ARC_TARGET_MARGIN } from '@/utils/arcTarget'
import { arcService } from '@/services/arcService'
import { getErrorMessage } from '@/services/http'
import { formatNumber, toNumber } from '@/utils/format'

const arc = useArcStore(), cart = useCartStore(), factoryDay = useFactoryDayStore()

const useArc = ref(true)

// ย่อ/ขยายแผง (จำค่าที่เลือกไว้ในเครื่อง) — ย่อแล้วเหลือบรรทัดสรุปบรรทัดเดียว
const KEY = 'arc.panel.open'
const open = ref((() => { try { return localStorage.getItem(KEY) !== '0' } catch { return true } })())
watch(open, (v) => { try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* ไม่เป็นไร */ } })
// บิลที่ชะลอไว้ล็อกโหมดของตัวเอง (holdArc) · บิลปกติใช้ช่อง "ใช้กับใบนี้"
watchEffect(() => { cart.arcOn = arc.active && (cart.holdArc ?? useArc.value) })

// เลือกลูกค้า (มี DRC%) → เติมราคาจริงที่จะรับซื้อ = ราคาโรงงาน x DRC% − 0.5 และจำนวนเข่ง 1 ให้เลย · ผู้ใช้พิมพ์เองเมื่อไรก็แก้ทับได้ (ดู useArcTargetAutofill)
const pf = useProfitFilterStore()
const auto = useArcTargetAutofill({
  cart, drc: computed(() => pf.drc), price: computed(() => factoryDay.price),
  customerKey: computed(() => `${cart.customerType}|${cart.memberId ?? ''}|${cart.cleanName}`),
})

const est = ref(null), estErr = ref('')
let timer, seq = 0
// ค่าเฉลี่ยน้ำหนักยางจริงต่อตะกร้าที่ชั่งแล้ว (ถ้ามี) — ใช้แทนค่าที่คาดไว้
const realAvg = computed(() => {
  const lot = cart.arcLot
  const n = lot ? lot.rows.filter((r) => r.net > 0).length : 0
  return n ? lot.net / n : null
})
const ready = computed(() => cart.arcOn && toNumber(cart.arcTarget) > 0 && toNumber(cart.arcBaskets) > 0)
function schedule() { clearTimeout(timer); if (!ready.value) { est.value = null; cart.arcEst = null; cart.arcRate = 0; return } timer = setTimeout(run, 350) }
async function run() {
  const my = ++seq
  estErr.value = ''
  try {
    const r = await arcService.estimate({
      customer: cart.customer, targetPrice: toNumber(cart.arcTarget), baskets: Math.round(toNumber(cart.arcBaskets)),
      ...(toNumber(cart.arcAssumedKg) > 0 ? { avgBasketKg: toNumber(cart.arcAssumedKg) } : realAvg.value ? { avgBasketKg: Math.round(realAvg.value * 10) / 10 } : {}),
      ...(factoryDay.price ? { factoryPrice: factoryDay.price } : {}),
      dryness: cart.dryness ?? undefined, porosity: cart.porosity ?? undefined, knifeCount: cart.knifeCount ?? undefined, overnight: cart.arcOvernight,
    })
    if (my !== seq) return
    est.value = r; cart.arcEst = r; cart.arcMult = r.extras.multiplier; cart.arcRate = r.estimate.rate
  } catch (e) { if (my === seq) { est.value = null; cart.arcEst = null; cart.arcRate = 0; estErr.value = getErrorMessage(e, 'ประมาณการไม่สำเร็จ') } }
}
watch([() => cart.arcTarget, () => cart.arcBaskets, () => cart.arcAssumedKg, () => cart.dryness, () => cart.porosity, () => cart.knifeCount, () => cart.arcOvernight, () => JSON.stringify(cart.customer), () => factoryDay.price, () => cart.arcOn, () => Math.round((realAvg.value ?? 0) / 5)], schedule, { immediate: true })
onBeforeUnmount(() => { clearTimeout(timer); cart.arcOn = false; cart.arcRate = 0; cart.arcEst = null })

const n = (v) => formatNumber(v)
const pct = (v) => `${(v * 100).toFixed(1)}%`
const extrasText = computed(() => {
  const p = est.value?.extras?.parts
  if (!p) return ''
  const L = { dryness: 'อมน้ำ', porosity: 'พรุน', knife: 'มีด', overnight: 'ค้างคืน', drc: 'DRC% ลูกค้า' }
  const bits = Object.entries(p).filter(([, v]) => v).map(([k, v]) => `${L[k]} ${v > 0 ? '+' : ''}${v}%`)
  return `${est.value.extras.total > 0 ? '+' : ''}${est.value.extras.total}%${bits.length ? ` (${bits.join(' · ')})` : ''}`
})
</script>

<template>
  <section v-if="arc.active" class="arc" aria-label="arc">
    <header class="arc__head">
      <button type="button" class="arc__tg" :aria-expanded="open" aria-label="ย่อ/ขยายแผง arc" @click="open = !open">
        <AppIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="15" /><b>arc</b>
      </button>
      <small v-if="open">หักน้ำหนักรายตะกร้า · เลือกเกรดตามราคาจริงที่ตั้งใจ</small>
      <span v-else-if="cart.arcOn" class="arc__mini">
        <template v-if="est">ราคาจริง <b>{{ n(toNumber(cart.arcTarget)) }}</b> · {{ cart.arcBaskets }} ตะกร้า · หัก <b>{{ n(est.estimate.deductPerBasket) }}</b> กก./ตะกร้า ({{ pct(est.estimate.rate) }}) · แจ้ง <b>{{ n(est.estimate.needed) }}</b></template>
        <template v-else-if="estErr"><i class="arc__err">{{ estErr }}</i></template>
        <template v-else>กรอกราคาจริงและจำนวนตะกร้า</template>
      </span>
      <span v-else class="arc__mini">ไม่ใช้กับใบนี้</span>
      <label class="arc__sw" :title="cart.holdArc != null ? 'บิลที่ชะลอไว้ล็อกโหมดนี้ เปลี่ยนไม่ได้' : undefined"><input type="checkbox" :checked="cart.holdArc ?? useArc" :disabled="cart.holdArc != null" @change="useArc = $event.target.checked" /> {{ cart.holdArc != null ? 'ล็อกจากบิลชะลอ' : 'ใช้กับใบนี้' }}</label>
    </header>
    <template v-if="open && cart.arcOn">
      <div class="arc__in">
        <label>ราคาจริงที่จะรับซื้อ (บาท/กก.)<input v-model="cart.arcTarget" inputmode="decimal" placeholder="เช่น 42" @input="auto.onTargetInput" /></label>
        <label>ราคาโรงงาน<input :value="factoryDay.price ?? ''" readonly placeholder="ตั้งที่แถบราคาโรงงาน" /></label>
        <label>จำนวนตะกร้า<input v-model="cart.arcBaskets" inputmode="numeric" placeholder="เช่น 5" @input="auto.onBasketsInput" /></label>
        <label>คาดว่าตะกร้าละ (กก.)<input v-model="cart.arcAssumedKg" inputmode="decimal" :placeholder="est ? String(est.assumedBasketKg) : 'ค่าเริ่มต้น'" /></label>
        <label class="arc__chk"><input v-model="cart.arcOvernight" type="checkbox" /> ยางค้างคืน</label>
      </div>
      <p v-if="auto.autoFilled.value" class="arc__hint">ราคาจริงที่จะรับซื้อ เติมให้อัตโนมัติ = ราคาโรงงาน {{ n(factoryDay.price) }} × DRC {{ n(pf.drc) }}% − {{ n(ARC_TARGET_MARGIN) }} (พิมพ์แก้เองได้)</p>
      <p v-if="estErr" class="arc__err">{{ estErr }}</p>
      <p v-else-if="!ready" class="arc__hint">กรอกราคาจริงที่ตั้งใจและจำนวนตะกร้า — การ์ดเกรดด้านล่างจะแสดงราคาจริงหลังหักและเกรดแนะนำ</p>
      <template v-else-if="est">
        <p class="arc__hint">อมน้ำ / พรุน / จำนวนมีด ใช้ค่าที่เลือกใน panel ขวา · ปัจจัยหัก {{ extrasText }}<template v-if="est.extras.soakPct"> · <b>อมน้ำขั้นสุด: หักอย่างน้อย {{ n(est.extras.soakPct) }}% ของน้ำหนัก</b></template><template v-if="est.customerDrcPct != null"> · ลูกค้า DRC {{ n(est.customerDrcPct) }}% (ร้าน {{ n(est.shopDrcPct) }}%)</template></p>
        <p class="arc__sum">
          <span>หักตะกร้าละ <b>{{ n(est.estimate.deductPerBasket) }}</b> กก. ({{ pct(est.estimate.rate) }})</span>
          <span>เพื่อให้ราคาจริง {{ n(toNumber(cart.arcTarget)) }} ต้องแจ้ง <b>{{ n(est.estimate.needed) }}</b></span>
          <span v-if="est.estimate.ceiling">เพดาน {{ n(est.estimate.ceiling.raw) }} (หน้าร้าน {{ est.estimate.ceiling.whole }})</span>
          <span v-if="est.estimate.targetOverCeiling" class="arc__err">ราคาที่ตั้งใจเกินเพดาน</span>
        </p>
      </template>
    </template>
  </section>
</template>

<style scoped>
.arc__tg { display: inline-flex; align-items: center; gap: 4px; color: #5b21b6; cursor: pointer; } .arc__mini { font-size: 12px; color: var(--slate-700); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .arc__mini b { color: #5b21b6; } .arc__mini i { font-style: normal; }
.arc { display: flex; flex-direction: column; gap: 8px; padding: 10px 14px; border: 1px solid #ddd6fe; background: #faf8ff; border-radius: var(--radius-lg); min-width: 0; max-width: 100%; overflow: hidden; }
.arc__head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; } .arc__head b { font-size: 15px; color: #5b21b6; letter-spacing: .5px; } .arc__head small { color: var(--slate-500); font-size: 11.5px; min-width: 0; }
.arc__sw { margin-left: auto; font-size: 12px; color: var(--slate-600); display: inline-flex; gap: 5px; align-items: center; cursor: pointer; white-space: nowrap; }
.arc__in { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; align-items: end; min-width: 0; } .arc__in label { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--slate-600); font-weight: 600; min-width: 0; }
.arc__in input:not([type='checkbox']) { padding: 6px 9px; border: 1px solid var(--slate-200); border-radius: 8px; background: #fff; font-size: 13.5px; font-variant-numeric: tabular-nums; width: 100%; min-width: 0; } .arc__chk { flex-direction: row !important; align-items: center; gap: 6px !important; padding-bottom: 6px; }
.arc__hint { font-size: 11.5px; color: var(--slate-500); line-height: 1.6; overflow-wrap: anywhere; } .arc__err { font-size: 12px; color: #dc2626; font-weight: 600; }
.arc__sum { display: flex; flex-wrap: wrap; gap: 2px 16px; font-size: 12.5px; color: var(--slate-700); margin: 0; } .arc__sum b { color: #5b21b6; }
/* จอเตี้ย: ช่องกรอกเรียงให้ได้แถวเดียวมากที่สุด + ลดระยะ เพื่อให้แผงอยู่ในจอ */
@media (max-height: 860px) {
  .arc { gap: 5px; padding: 7px 10px; }
  .arc__in { grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); gap: 6px; }
  .arc__in input:not([type='checkbox']) { padding: 4px 8px; }
  .arc__hint { line-height: 1.45; margin: 0; }
}
</style>
