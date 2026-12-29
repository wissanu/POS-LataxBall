<script setup>
// ราคารับซื้อจริงที่ควรซื้อ (ย่อ/ขยายได้) — จดช่วงราคารายวัน เช่น "42.5 - 40" (บาท/กก.) ไว้เทียบกับราคาที่ซื้อจริงในหน้ารายงานภาพรวม
//  - จันทร์–ศุกร์ ควรจดทุกวัน · เสาร์–อาทิตย์ จดหรือไม่ก็ได้
//  - วันที่ลืมจด: เลือกวันนั้นแล้วกรอกย้อนหลังได้ (ติดธง "ย้อนหลัง") หรือกด "ไม่ต้องจด" ถ้าร้านหยุด
//  - วันธรรมดาที่ขาด จะเด้งเตือนเมื่อเปิดโปรแกรมในวันที่เปิดร้านถัดไป (ดู MissingTargetPriceModal)
import { computed, onMounted, ref, watch } from 'vue'
import BaseButton from './BaseButton.vue'
import BaseInput from './BaseInput.vue'
import AppIcon from './AppIcon.vue'
import { targetPriceService } from '@/services/targetPriceService'
import { useTargetPriceStore } from '@/stores/targetPrice'
import { useToast } from '@/composables/useToast'
import { getErrorMessage } from '@/services/http'
import { addDays, bangkokDate, formatThaiDate } from '@/utils/dates'
import { isWeekday, parseRange, rangeInput, rangeText, sanitizeRangeInput, weekdayName } from '@/utils/targetPrice'

const props = defineProps({ startOpen: Boolean })
const store = useTargetPriceStore()
const toast = useToast()

const open = ref(props.startOpen)
const today = bangkokDate()
const DAYS = 21 // รายการย้อนหลังที่แสดง (วัน)
const date = ref(today)
const text = ref('')
const note = ref('')
const rows = ref(new Map()) // date -> row (ช่วง DAYS วันล่าสุด + วันที่เลือก)
const loadError = ref('')
const busy = ref(false)
const formError = ref('')

const parsed = computed(() => parseRange(text.value))
const cur = computed(() => rows.value.get(date.value) ?? null)
const weekend = computed(() => !isWeekday(date.value))
const isBackfill = computed(() => date.value < today)

async function load() {
  loadError.value = ''
  try {
    const from = addDays(today, -(DAYS - 1))
    const res = await targetPriceService.list(from, today)
    rows.value = new Map(res.rows.map((r) => [r.date, r]))
  } catch (e) { loadError.value = getErrorMessage(e, 'โหลดราคาที่จดไว้ไม่สำเร็จ') }
  await store.refresh()
}
// เปลี่ยนวัน → เติมค่าที่เคยจดไว้ในช่อง (ถ้ามี) · วันที่เก่ากว่าช่วงที่โหลดไว้ ดึงมาเพิ่ม
async function fillForDate() {
  formError.value = ''
  let r = rows.value.get(date.value)
  if (!r && date.value < addDays(today, -(DAYS - 1))) {
    try { const x = (await targetPriceService.list(date.value, date.value)).rows[0]; if (x) { rows.value = new Map(rows.value).set(x.date, x); r = x } } catch { /* ไม่เป็นไร */ }
  }
  text.value = r && !r.skipped ? rangeInput(r.low, r.high) : ''
  note.value = r?.note ?? ''
}
watch(date, fillForDate)
onMounted(async () => {
  await load()
  // เปิดมาจากป๊อปอัปเตือน: เริ่มที่วันธรรมดาที่ขาดวันเก่าสุด
  if (props.startOpen && store.missing.dates.length) date.value = store.missing.dates[0]
  else await fillForDate()
})
watch(() => props.startOpen, (v) => { if (v) { open.value = true; if (store.missing.dates.length) date.value = store.missing.dates[0] } })

async function save() {
  formError.value = ''
  const p = parsed.value
  if (!p) { formError.value = 'กรอกเป็นตัวเลข เช่น 42.5 - 40 (หรือค่าเดียว เช่น 41) — ราคาต้องมากกว่า 0 และไม่เกิน 499'; return }
  busy.value = true
  try {
    await targetPriceService.save(date.value, { low: p.low, high: p.high, note: note.value.trim() })
    toast.success(`${isBackfill.value ? 'บันทึกย้อนหลัง' : 'บันทึก'} ${formatThaiDate(date.value)} · ${rangeText(p.low, p.high)} บาท/กก. แล้ว`)
    await load(); await fillForDate()
    gotoNextMissing()
  } catch (e) { formError.value = getErrorMessage(e, 'บันทึกไม่สำเร็จ') } finally { busy.value = false }
}
async function skip() {
  formError.value = ''; busy.value = true
  try {
    await targetPriceService.skip([date.value])
    toast.info(`${formatThaiDate(date.value)} · ทำเครื่องหมาย "ไม่ต้องจด" แล้ว`)
    await load(); await fillForDate()
    gotoNextMissing()
  } catch (e) { formError.value = getErrorMessage(e, 'ทำเครื่องหมายไม่สำเร็จ') } finally { busy.value = false }
}
async function remove() {
  formError.value = ''; busy.value = true
  try { await targetPriceService.remove(date.value); toast.info(`ลบรายการของ ${formatThaiDate(date.value)} แล้ว`); await load(); await fillForDate() }
  catch (e) { formError.value = getErrorMessage(e, 'ลบไม่สำเร็จ') } finally { busy.value = false }
}
// กรอกย้อนหลังต่อเนื่อง: บันทึกเสร็จแล้วกระโดดไปวันที่ขาดวันถัดไป (ถ้ามี)
function gotoNextMissing() {
  const next = store.missing.dates.find((d) => d !== date.value)
  if (next && isBackfill.value) date.value = next
}

// ---------- รายการย้อนหลัง ----------
const missingSet = computed(() => new Set(store.missing.dates))
const history = computed(() => {
  const out = []
  for (let i = 0; i < DAYS; i++) {
    const d = addDays(today, -i)
    const r = rows.value.get(d)
    let st, label
    if (r && !r.skipped) { st = 'done'; label = rangeText(r.low, r.high) }
    else if (r?.skipped) { st = 'skip'; label = 'ไม่ต้องจด' }
    else if (d === today) { st = 'today'; label = isWeekday(d) ? 'ยังไม่ได้จด' : 'จดหรือไม่ก็ได้' }
    else if (missingSet.value.has(d)) { st = 'miss'; label = 'ขาด — ยังไม่ได้จด' }
    else if (!isWeekday(d)) { st = 'off'; label = 'เสาร์/อาทิตย์ — ไม่บังคับ' }
    else { st = 'off'; label = 'ก่อนเริ่มใช้งาน' } // วันธรรมดาก่อนวันเริ่มตรวจ ไม่นับเป็นวันขาด
    out.push({ d, st, label, back: !!r?.backfilled })
  }
  return out
})
const missCount = computed(() => store.missing.count)
const summary = computed(() => {
  const t = rows.value.get(today)
  const base = t && !t.skipped ? `วันนี้ ${rangeText(t.low, t.high)} บาท/กก.` : t?.skipped ? 'วันนี้ไม่ต้องจด' : isWeekday(today) ? 'วันนี้ยังไม่ได้จด' : 'วันนี้ (เสาร์/อาทิตย์) ไม่บังคับ'
  return missCount.value ? `${base} · ขาด ${missCount.value} วัน` : base
})
const warnSummary = computed(() => missCount.value > 0 || (isWeekday(today) && !rows.value.get(today)))
</script>

<template>
  <section class="card tp" aria-label="ราคารับซื้อจริงที่ควรซื้อ">
    <button type="button" class="tp__head" :aria-expanded="open" @click="open = !open">
      <span class="chev" :class="{ up: open }">▸</span>
      <b>ราคารับซื้อจริงที่ควรซื้อ</b>
      <span v-if="missCount" class="tp__badge" title="วันธรรมดาที่ยังไม่ได้จด">ขาด {{ missCount }} วัน</span>
      <span v-if="!open" class="tp__sum" :class="{ warn: warnSummary }">{{ summary }}</span>
    </button>

    <div v-show="open" class="tp__body">
      <p class="hint">จดช่วงราคาที่ควรซื้อของแต่ละวัน (บาท/กก.) เช่น <b>42.5 - 40</b> — เก็บไว้เทียบกับราคาที่ซื้อจริงในหน้ารายงานภาพรวม · วันจันทร์–ศุกร์ควรจดทุกวัน เสาร์–อาทิตย์จดหรือไม่ก็ได้</p>
      <p v-if="loadError" class="err" role="alert">{{ loadError }} <button type="button" class="lnk" @click="load">ลองใหม่</button></p>

      <div v-if="missCount" class="warnbox" role="alert">
        <AppIcon name="clock" :size="15" />
        <div>
          <b>มีวันธรรมดาที่ยังไม่ได้จด {{ missCount }} วัน</b>
          <div class="chips">
            <button v-for="d in store.missing.dates" :key="d" type="button" class="chip" :class="{ on: d === date }" @click="date = d">{{ weekdayName(d, true) }} {{ formatThaiDate(d) }}</button>
          </div>
          <small>กดวันที่เพื่อกรอกย้อนหลัง · หรือกด "ไม่ต้องจด" ถ้าวันนั้นร้านหยุด</small>
        </div>
      </div>

      <div class="form">
        <label class="date"><span>วันที่</span><input v-model="date" type="date" :max="today" /></label>
        <span class="dow">{{ weekdayName(date) }}<template v-if="weekend"> · จดหรือไม่ก็ได้</template></span>
        <span v-if="isBackfill" class="back">กรอกย้อนหลัง</span>
        <button v-if="date !== today" type="button" class="lnk" @click="date = today">วันนี้</button>
      </div>
      <div class="fields">
        <BaseInput v-model="text" label="ช่วงราคาที่ควรซื้อ (บาท/กก.)" inputmode="decimal" placeholder="เช่น 42.5 - 40" :format="sanitizeRangeInput" :error="text && !parsed ? 'รูปแบบไม่ถูกต้อง เช่น 42.5 - 40' : ''" @keydown.enter.prevent="save" />
        <BaseInput v-model="note" label="หมายเหตุ (ไม่บังคับ)" placeholder="เช่น ราคาโรงงานตก" :maxlength="200" />
      </div>
      <p v-if="parsed" class="prev">ต่ำสุด <b>{{ rangeText(parsed.low, parsed.low) }}</b> – สูงสุด <b>{{ rangeText(parsed.high, parsed.high) }}</b> บาท/กก.<template v-if="cur && !cur.skipped"> · มีรายการของวันนี้อยู่แล้ว จะถูกแทนที่</template></p>
      <p v-if="formError" class="err" role="alert">{{ formError }}</p>
      <div class="acts">
        <BaseButton :loading="busy" size="sm" @click="save">{{ isBackfill ? 'บันทึกย้อนหลัง' : 'บันทึก' }}</BaseButton>
        <BaseButton v-if="!cur" variant="soft" size="sm" :loading="busy" @click="skip">ไม่ต้องจดวันนี้ (ร้านหยุด)</BaseButton>
        <BaseButton v-if="cur" variant="outline" size="sm" :loading="busy" @click="remove">ลบรายการของวันนี้</BaseButton>
      </div>

      <h3 class="h3">ย้อนหลัง {{ DAYS }} วัน <small>กดแถวเพื่อแก้/กรอกย้อนหลัง</small></h3>
      <ul class="hist">
        <li v-for="h in history" :key="h.d">
          <button type="button" class="row" :class="[`row--${h.st}`, { cur: h.d === date }]" @click="date = h.d">
            <span class="row__d">{{ weekdayName(h.d, true) }} {{ formatThaiDate(h.d) }}</span>
            <span class="row__v">{{ h.label }}<em v-if="h.back"> · ย้อนหลัง</em></span>
          </button>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.card { background: #fff; border: 1px solid var(--slate-100); border-radius: var(--radius-lg, 14px); }
.tp { padding: 0; }
.tp__head { width: 100%; display: flex; align-items: center; gap: 10px; padding: 14px 16px; text-align: left; font-size: 15px; color: var(--slate-900); }
.tp__head b { font-weight: 800; }
.chev { display: inline-block; transition: transform .15s; color: var(--slate-500); } .chev.up { transform: rotate(90deg); }
.tp__badge { padding: 2px 10px; border-radius: 9999px; font-size: 11.5px; font-weight: 700; background: #fef3c7; color: #b45309; }
.tp__sum { margin-left: auto; padding: 3px 12px; border-radius: 9999px; font-size: 12px; font-weight: 700; background: var(--slate-100); color: var(--slate-600); }
.tp__sum.warn { background: #fef3c7; color: #b45309; }
.tp__body { padding: 0 16px 16px; display: flex; flex-direction: column; gap: 12px; }
.hint { font-size: 12px; color: var(--slate-500); line-height: 1.6; }
.err { font-size: 13px; color: var(--red-700); } .lnk { font-size: 12px; font-weight: 600; color: var(--blue-700); } .lnk:hover { text-decoration: underline; }
.warnbox { display: flex; gap: 10px; padding: 10px 12px; border: 1px solid #fcd34d; background: #fffbeb; border-radius: var(--radius-md); color: #92400e; font-size: 13px; }
.warnbox small { display: block; margin-top: 6px; font-size: 11.5px; color: #b45309; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.chip { padding: 3px 10px; border-radius: 9999px; border: 1px solid #fcd34d; background: #fff; font-size: 12px; font-weight: 600; color: #92400e; }
.chip.on, .chip:hover { background: #f59e0b; border-color: #f59e0b; color: #fff; }
.form { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
.date { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--slate-500); }
.date input { height: 36px; padding: 0 10px; border: 1px solid var(--slate-200); border-radius: var(--radius-md); background: #fff; font: inherit; font-size: 13px; color: var(--slate-800); }
.dow { font-size: 12.5px; font-weight: 600; color: var(--slate-600); }
.back { padding: 2px 10px; border-radius: 9999px; font-size: 11.5px; font-weight: 700; background: #ede9fe; color: #6d28d9; }
.fields { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
@media (max-width: 640px) { .fields { grid-template-columns: 1fr; } }
.prev { font-size: 12.5px; color: var(--slate-600); } .prev b { color: var(--slate-900); }
.acts { display: flex; flex-wrap: wrap; gap: 8px; }
.h3 { font-size: 13px; font-weight: 800; color: var(--slate-900); margin-top: 4px; } .h3 small { font-weight: 500; font-size: 11px; color: var(--slate-500); margin-left: 6px; }
.hist { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 6px; }
.row { width: 100%; display: flex; justify-content: space-between; gap: 8px; padding: 7px 10px; border: 1px solid var(--slate-100); border-radius: var(--radius-md); background: #fff; font-size: 12.5px; text-align: left; }
.row:hover { border-color: var(--blue-100); background: var(--blue-50); } .row.cur { border-color: var(--blue-600); }
.row__d { color: var(--slate-700); font-weight: 600; } .row__v { color: var(--slate-600); font-variant-numeric: tabular-nums; } .row__v em { font-style: normal; color: #6d28d9; font-size: 11px; }
.row--done .row__v { color: var(--green-700); font-weight: 700; }
.row--miss { background: #fffbeb; border-color: #fcd34d; } .row--miss .row__v { color: #b45309; font-weight: 700; }
.row--today .row__v { color: var(--blue-700); font-weight: 700; }
.row--skip .row__v, .row--off .row__v { color: var(--slate-400); }
</style>
