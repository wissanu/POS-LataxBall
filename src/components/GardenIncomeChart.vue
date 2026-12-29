<script setup>
import { useArcStore } from '@/stores/arc'
// เงินของสวนพลอย (ส่วนที่หักไว้จากใบรับซื้อสวน — ไม่รวมเงินของลานรับซื้อ) จากยางที่ขายโรงงานแล้ว · ดูแบบ วัน / เดือน / ปี
import { computed, onMounted, ref, watch } from 'vue'
import ChartLabel from './ChartLabel.vue'
import { financeService } from '@/services/financeService'
import { getErrorMessage } from '@/services/http'
import { gardenSeries, shiftAnchor, sumAmount } from '@/utils/gardenIncome'
import { compactNumber, formatKg, formatMoney, fromISODate } from '@/utils/format'
import { presetRange } from '@/utils/dates'

const TABS = [{ v: 'day', label: 'วัน' }, { v: 'month', label: 'เดือน' }, { v: 'year', label: 'ปี' }]
const data = ref(null)
const loading = ref(false)
const error = ref('')
const unit = ref('month')
const thisMonth = presetRange('today')[0].slice(0, 7)
const monthAnchor = ref(thisMonth) // เดือนที่ดูแบบรายวัน
const yearAnchor = ref(thisMonth.slice(0, 4)) // ปีที่ดูแบบรายเดือน
const active = ref(-1)

async function load() {
  loading.value = true; error.value = ''
  try { data.value = await financeService.garden() } catch (e) { error.value = getErrorMessage(e, 'โหลดเงินส่วนของสวนพลอยไม่สำเร็จ') } finally { loading.value = false }
}
onMounted(load)
const arcStore = useArcStore()
watch(() => arcStore.revision, load) // สลับ arc → น้ำหนักเปลี่ยนตาม

const anchor = computed(() => (unit.value === 'day' ? monthAnchor.value : yearAnchor.value))
function move(step) {
  if (unit.value === 'day') monthAnchor.value = shiftAnchor('day', monthAnchor.value, step)
  else yearAnchor.value = shiftAnchor('month', yearAnchor.value, step)
}
watch([unit, anchor], () => { active.value = -1 })

const rows = computed(() => (data.value ? gardenSeries(data.value.days, unit.value, anchor.value) : []))
const withMoney = computed(() => rows.value.filter((r) => r.amount > 0))
const total = computed(() => sumAmount(rows.value))
const allTime = computed(() => sumAmount(data.value?.days ?? []))

const fmtDay = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtMonthShort = new Intl.DateTimeFormat('th-TH', { month: 'short' })
const fmtMonth = new Intl.DateTimeFormat('th-TH', { month: 'long', year: 'numeric' })
const full = (k) => (k.length === 10 ? fmtDay.format(fromISODate(k)) : k.length === 7 ? fmtMonth.format(fromISODate(`${k}-01`)) : `พ.ศ. ${Number(k) + 543}`)
const short = (k) => (k.length === 10 ? String(Number(k.slice(8))) : k.length === 7 ? fmtMonthShort.format(fromISODate(`${k}-01`)) : String(Number(k) + 543))
const periodName = computed(() => (unit.value === 'day' ? full(monthAnchor.value) : unit.value === 'month' ? full(yearAnchor.value) : 'ทุกปี'))

const niceCeil = (v) => {
  if (!(v > 0)) return 1
  const exp = 10 ** Math.floor(Math.log10(v)); const f = v / exp
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp
}
const yMax = computed(() => niceCeil(Math.max(0, ...rows.value.map((r) => r.amount))))
const ticks = computed(() => [1, 0.75, 0.5, 0.25, 0].map((f) => yMax.value * f))
const shown = computed(() => rows.value[active.value] ?? null)
</script>

<template>
  <div class="gd">
    <div class="gd__head">
      <ChartLabel
        tag="สวนพลอย" tone="amber" title="เงินของสวนพลอย (จากยางที่ขายแล้ว)"
        desc="เฉพาะส่วนของสวนที่หักไว้จากใบรับซื้อสวน — ไม่รวมเงินของลานรับซื้อ · นับเมื่อส่งโรงงานและได้ยอดบิลแล้ว ตามวันที่ขาย"
        :x="unit === 'day' ? 'วันที่ขาย' : unit === 'month' ? 'เดือนที่ขาย' : 'ปีที่ขาย'" y="จำนวนเงิน (บาท)"
      />
      <div class="gd__tools">
        <div v-if="unit !== 'year'" class="gd__nav">
          <button type="button" aria-label="ก่อนหน้า" @click="move(-1)">‹</button>
          <span>{{ periodName }}</span>
          <button type="button" aria-label="ถัดไป" @click="move(1)">›</button>
        </div>
        <div class="seg" role="group" aria-label="แสดงแบบ">
          <button v-for="t in TABS" :key="t.v" type="button" :class="{ on: unit === t.v }" :aria-pressed="unit === t.v" @click="unit = t.v">{{ t.label }}</button>
        </div>
        <button type="button" class="gd__re" :disabled="loading" @click="load">รีเฟรช</button>
      </div>
    </div>

    <p v-if="error" class="state state--error" role="alert">{{ error }} <button type="button" @click="load">ลองใหม่</button></p>
    <p v-else-if="!data" class="state">กำลังโหลด…</p>
    <template v-else>
      <div class="gd__tiles">
        <div class="gd__tile gd__tile--main"><span>สวนพลอยได้เงิน · {{ periodName }}</span><b data-test="garden-total">{{ formatMoney(total) }}</b></div>
        <div class="gd__tile"><span>รวมทั้งหมดที่ขายแล้ว</span><b>{{ formatMoney(allTime) }}</b></div>
      </div>

      <p v-if="!withMoney.length" class="state">ยังไม่มียางสวนที่ขายแล้วในช่วงนี้</p>
      <template v-else>
        <div class="gd__chart" @pointerleave="active = -1">
          <div class="gd__y" aria-hidden="true"><span v-for="t in ticks" :key="t">{{ compactNumber(t) }}</span></div>
          <div class="gd__bars">
            <button
              v-for="(r, i) in rows" :key="r.key" type="button" class="gd__col" :class="{ on: i === active }"
              :aria-label="`${full(r.key)} ${formatMoney(r.amount)}`" @pointerenter="active = i" @focus="active = i" @click="active = i"
            >
              <span class="gd__track"><i :style="{ height: `${(r.amount / yMax) * 100}%` }" /></span>
              <small>{{ short(r.key) }}</small>
            </button>
          </div>
        </div>
        <p class="gd__pick" aria-live="polite">{{ shown ? `${full(shown.key)} : ${formatMoney(shown.amount)} · ${formatKg(shown.kg)}` : 'ชี้หรือแตะที่แท่งเพื่อดูยอด' }}</p>
        <details class="gd__list">
          <summary>ดูยอดแต่ละ{{ unit === 'day' ? 'วัน' : unit === 'month' ? 'เดือน' : 'ปี' }} ({{ withMoney.length }} รายการ)</summary>
          <table>
            <tbody>
              <tr v-for="r in withMoney" :key="r.key"><td>{{ full(r.key) }}</td><td class="r">{{ formatKg(r.kg) }}</td><td class="r"><b>{{ formatMoney(r.amount) }}</b></td></tr>
            </tbody>
          </table>
        </details>
      </template>
      <p v-if="data.awaiting > 0 || data.unsold > 0" class="gd__note">ยังไม่นับ: ส่งโรงงานแล้วรอยอดบิล {{ formatMoney(data.awaiting) }} · ยางรอขาย {{ formatMoney(data.unsold) }}</p>
    </template>
  </div>
</template>

<style scoped>
.gd { display: flex; flex-direction: column; gap: 10px; }
.gd__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.gd__tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gd__nav { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: var(--slate-700); } .gd__nav span { min-width: 108px; text-align: center; }
.gd__nav button { width: 30px; height: 30px; border-radius: 9px; border: 1px solid var(--slate-200); background: #fff; font-size: 17px; }
.seg { display: inline-flex; padding: 3px; gap: 2px; border-radius: var(--radius-md); background: rgba(255, 255, 255, .75); border: 1px solid var(--slate-200); }
.seg button { padding: 5px 14px; border-radius: 9px; font-size: 12px; font-weight: 600; color: var(--slate-600); } .seg button.on { background: var(--blue-600); color: #fff; }
.gd__re { font-size: 12px; font-weight: 600; color: var(--blue-700); }
.gd__tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
.gd__tile { display: flex; flex-direction: column; gap: 2px; padding: 10px 14px; border-radius: var(--radius-md); background: #fff; border: 1px solid var(--slate-100); }
.gd__tile span { font-size: 11.5px; color: var(--slate-500); } .gd__tile b { font-size: 22px; font-weight: 800; color: var(--slate-900); font-variant-numeric: tabular-nums; }
.gd__tile--main { background: var(--amber-50); border-color: #fcd34d; } .gd__tile--main b { color: #92400e; font-size: 26px; }
.gd__chart { display: flex; gap: 8px; height: 250px; }
.gd__y { display: flex; flex-direction: column; justify-content: space-between; align-items: flex-end; min-width: 34px; padding-bottom: 18px; font-size: 11px; color: var(--slate-500); }
.gd__bars { flex: 1; min-width: 0; display: flex; gap: 2px; }
.gd__col { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; padding: 0; border-radius: 6px; }
.gd__col.on { background: var(--slate-100); }
.gd__track { flex: 1; display: flex; align-items: flex-end; justify-content: center; border-bottom: 1px solid var(--slate-400, #94a3b8); }
.gd__track i { display: block; width: 72%; max-width: 46px; border-radius: 4px 4px 0 0; background: #f59e0b; }
.gd__col small { height: 15px; font-size: 10px; color: var(--slate-500); white-space: nowrap; overflow: visible; display: flex; justify-content: center; }
.gd__pick { font-size: 12.5px; font-weight: 700; color: var(--slate-700); text-align: center; }
.gd__list summary { cursor: pointer; font-size: 12.5px; font-weight: 700; color: var(--blue-700); }
.gd__list table { margin-top: 6px; width: 100%; max-width: 520px; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
.gd__list td { padding: 6px 8px; border-bottom: 1px solid var(--slate-100); } .r { text-align: right; }
.gd__note { font-size: 11.5px; color: var(--slate-500); }
.state { font-size: 13px; color: var(--slate-500); text-align: center; padding: 16px 0; } .state--error { color: #dc2626; } .state button { color: var(--blue-600); font-weight: 600; margin-left: 8px; }
@media (max-width: 700px) { .gd__col:nth-child(even) small { visibility: hidden; } }
</style>
