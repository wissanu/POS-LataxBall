<script setup>
// ราคาตลาด จ.จันทบุรี (ประมาณการ) — แยก 2 ส่วนให้ชัด:
//   ก) ราคากลาง / ราคาอ้างอิง = ตัวเลขที่ประกาศจริง (กยท. ราคากลางก้อนถ้วย · ตลาดกลางระยอง · ยางแผ่นดิบ · แผ่นรมควัน)
//   ข) ราคาตลาดท้องถิ่น = ประมาณการจากสัญญาณหลายตัว (ไม่ใช่ราคาประกาศ) พร้อมช่วงความไม่แน่นอนและที่มาทีละขั้น
import { computed, onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import BaseInput from './BaseInput.vue'
import { factoryPriceService } from '@/services/factoryPriceService'
import { getErrorMessage } from '@/services/http'
import { useToast } from '@/composables/useToast'
import { formatThaiDate } from '@/utils/dates'
import { formatNumber, sanitizeDecimal, toNumber } from '@/utils/format'

const toast = useToast()
const data = ref(null)
const loading = ref(false)
const error = ref('')
const saving = ref(false)
const refreshing = ref(false)
const open = ref(false) // ย่อไว้ก่อน — คลิกหัวการ์ดเพื่อขยาย
const showSteps = ref(false)
const quote = ref('')
const adj = ref('')
const margin = ref('')

function apply(d) {
  data.value = d
  quote.value = d.inputs.localQuote == null ? '' : String(d.inputs.localQuote)
  adj.value = d.inputs.futuresAdj ? String(d.inputs.futuresAdj) : ''
  margin.value = String(d.inputs.yardMargin)
}
async function load() {
  loading.value = true; error.value = ''
  try { apply(await factoryPriceService.local()) } catch (e) { error.value = getErrorMessage(e, 'โหลดราคาตลาดท้องถิ่นไม่สำเร็จ') } finally { loading.value = false }
}
onMounted(load)
async function refresh() {
  refreshing.value = true
  try { apply(await factoryPriceService.localRefresh()); toast.success('ดึงราคารายตลาดใหม่แล้ว · บันทึกลงประวัติราคาของวันนี้ (ใช้ค่าล่าสุด)') } catch (e) { toast.error(getErrorMessage(e, 'ดึงราคาไม่สำเร็จ')) } finally { refreshing.value = false }
}
const dirty = computed(() => {
  if (!data.value) return false
  const i = data.value.inputs
  return (quote.value === '' ? null : toNumber(quote.value)) !== (i.localQuote ?? null) || toNumber(adj.value || '0') !== (i.futuresAdj ?? 0) || toNumber(margin.value || '0') !== i.yardMargin
})
async function save() {
  const q = quote.value === '' ? null : toNumber(quote.value)
  if (q != null && !(q >= 20 && q <= 300)) return toast.error('ราคาที่เสนอต้องอยู่ระหว่าง 20 - 300 บาท/กก.')
  const f = toNumber(adj.value || '0')
  if (!(f >= -30 && f <= 30)) return toast.error('ปรับตลาดล่วงหน้า/FOB ต้องอยู่ระหว่าง −30 ถึง 30')
  const m = toNumber(margin.value || '0')
  if (!(m >= 0 && m <= 20)) return toast.error('กำไรขั้นต่ำต้องอยู่ระหว่าง 0 - 20 บาท/กก.')
  saving.value = true
  try { apply(await factoryPriceService.setLocalInput({ localQuote: q, futuresAdj: f, yardMargin: m })); toast.success('บันทึกค่าที่กรอกแล้ว — คำนวณใหม่') } catch (e) { toast.error(getErrorMessage(e, 'บันทึกไม่สำเร็จ')) } finally { saving.value = false }
}
const dec = (v) => sanitizeDecimal(v, 2)
const decS = (v) => { const neg = String(v).trim().startsWith('-'); return (neg ? '-' : '') + sanitizeDecimal(String(v).replace('-', ''), 2) }
const n = (v) => (v == null ? '–' : formatNumber(v))
const signed = (v) => (v == null ? '–' : `${v > 0 ? '+' : ''}${formatNumber(v)}`)
const ref_ = computed(() => data.value?.reference)
const est = computed(() => data.value?.estimate)
const CONF = { high: { t: 'ความมั่นใจสูง', c: 'ok' }, mid: { t: 'ความมั่นใจปานกลาง', c: 'warn' }, low: { t: 'ความมั่นใจต่ำ', c: 'bad' } }
const dir = (t) => (t === 'up' ? '▲' : t === 'down' ? '▼' : t === 'warn' ? '⚠' : '＝')
const fetchTxt = computed(() => {
  const f = data.value?.fetch
  if (!f) return 'ยังไม่ได้ดึงราคารายตลาดในรอบนี้ (ระบบดึงให้อัตโนมัติเมื่อเปิดหน้านี้)'
  return f.ok ? `ดึงราคารายตลาดสำเร็จ ${f.count} รายการ` : `ดึงราคารายตลาดไม่สำเร็จ: ${f.error}`
})
</script>

<template>
  <section class="card lmc" aria-label="ราคาตลาดท้องถิ่นจันทบุรี">
    <header class="lmc__head">
      <button type="button" class="lmc__toggle" :aria-expanded="open" aria-controls="lmc-body" @click="open = !open">
        <AppIcon :name="open ? 'chevron-down' : 'chevron-right'" :size="16" />
        <span class="lmc__title">ราคาตลาด จ.จันทบุรี <small>ประมาณการ แยกจากราคากลาง</small></span>
        <!-- ย่อ: สรุปบรรทัดเดียว -->
        <span v-if="!open && est?.ready" class="lmc__sum">ลานท้องถิ่นจ่ายได้ ≈ <b>{{ n(est.gate100.point) }}</b> <small>(DRC 100% · {{ n(est.gate100.low) }}–{{ n(est.gate100.high) }})</small></span>
        <span v-else-if="!open && loading" class="lmc__sum lmc__sum--mute">กำลังโหลด…</span>
        <span v-else-if="!open && error" class="lmc__sum lmc__sum--mute">โหลดไม่สำเร็จ — คลิกเพื่อดู</span>
      </button>
      <span v-if="est?.ready" class="chip" :class="`chip--${CONF[est.confidence].c}`">{{ CONF[est.confidence].t }}</span>
      <button v-if="open" type="button" class="lmc__btn" :disabled="refreshing" @click="refresh"><AppIcon name="sync" :size="14" /> {{ refreshing ? 'กำลังดึง…' : 'ดึงราคาใหม่' }}</button>
    </header>

    <template v-if="open">
    <p v-if="loading && !data" class="lmc__muted">กำลังโหลด…</p>
    <p v-else-if="error" class="lmc__err">{{ error }} <button type="button" class="lnk" @click="load">ลองใหม่</button></p>

    <div v-if="data" id="lmc-body" class="lmc__body">
      <!-- ก) ราคากลาง / ราคาอ้างอิง -->
      <div class="blk blk--ref">
        <h3><AppIcon name="chart" :size="14" /> ก) ราคากลาง / ราคาอ้างอิง <small>ตัวเลขที่ประกาศจริง</small></h3>
        <dl class="ref">
          <div><dt>ราคากลาง กยท. ก้อนถ้วย (DRC 100%)</dt><dd>{{ n(ref_.central?.price) }}<small>{{ ref_.central ? `ปิดตลาด ${formatThaiDate(ref_.central.date)}${ref_.central.prev != null ? ` · ${signed(Math.round((ref_.central.price - ref_.central.prev) * 100) / 100)} จากครั้งก่อน` : ''}` : 'ยังไม่มีข้อมูล' }}</small></dd></div>
          <div><dt>ตลาดกลางระยอง ก้อนถ้วย <em>(ประมูลใกล้จันทบุรีสุด)</em></dt><dd>{{ n(ref_.rayong?.price) }}<small>{{ ref_.rayong ? `${formatThaiDate(ref_.rayong.date)}${ref_.rayong.centralSameDay != null ? ` · ${signed(Math.round((ref_.rayong.price - ref_.rayong.centralSameDay) * 100) / 100)} จากราคากลางวันเดียวกัน` : ''}` : 'ไม่มีซื้อขายใน 5 วันล่าสุด' }}</small></dd></div>
          <div><dt>ยางแผ่นดิบ (ปิดตลาด กยท.)</dt><dd>{{ n(ref_.rawSheet?.price) }}<small>{{ ref_.rawSheet ? `${formatThaiDate(ref_.rawSheet.date)}${ref_.rawSheet.prev != null ? ` · ${signed(Math.round((ref_.rawSheet.price - ref_.rawSheet.prev) * 100) / 100)} จากครั้งก่อน` : ''}` : 'ยังไม่มีข้อมูล' }}</small></dd></div>
          <div><dt>ยางแผ่นรมควัน ชั้น 3</dt><dd>{{ n(ref_.rss3?.price) }}<small>{{ ref_.rss3 ? formatThaiDate(ref_.rss3.date) : 'ยังไม่มีข้อมูล' }}</small></dd></div>
        </dl>
        <p class="lmc__muted">{{ fetchTxt }} · สะสมราคารายตลาดแล้ว {{ ref_.daysCollected }} วัน (ยิ่งสะสมนาน อัตราส่วนก้อนถ้วย÷ยางแผ่นยิ่งเชื่อถือได้) · หน่วย บาท/กก. · ราคากลางที่ใช้ในการประเมินราคาโรงงานด้านบนยังคงเดิม</p>
      </div>

      <!-- ข) ราคาตลาดท้องถิ่น -->
      <div class="blk blk--loc">
        <h3><AppIcon name="store" :size="14" /> ข) ราคาตลาดท้องถิ่น (ประมาณการ) <small>ไม่ใช่ราคาประกาศ — ประกอบจากสัญญาณหลายตัว</small></h3>
        <p v-if="!est?.ready" class="lmc__muted">{{ est?.reason ?? 'ยังคำนวณไม่ได้' }}</p>
        <template v-else>
          <div class="big">
            <div class="big__main"><small>ราคาที่ลานท้องถิ่นจ่ายได้ (DRC 100%)</small><b>{{ n(est.gate100.point) }}</b><span>ช่วงที่น่าจะเป็น {{ n(est.gate100.low) }} – {{ n(est.gate100.high) }} บาท/กก.</span></div>
            <div class="big__sub"><small>ราคาโรงงานตะวันออกที่คาด (DRC 100%)</small><b>{{ n(est.factoryPrice) }}</b><span>โรงงานในพื้นที่น่าจะรับซื้อวันนี้</span></div>
            <div v-if="est.typical" class="big__sub"><small>ราคาหน้าลานที่คาด ที่ DRC เฉลี่ยของร้าน {{ n(est.typical.drc) }}%</small><b>{{ n(est.typical.point) }}</b><span>บาท/กก. ยางสด</span></div>
          </div>

          <div class="scroll-x">
            <table class="tb">
              <thead><tr><th>ที่ DRC (ยางสดที่ลานรับซื้อ)</th><th v-for="w in est.wetByDrc" :key="w.drc" class="r">{{ w.drc }}%</th></tr></thead>
              <tbody><tr><td>ราคาหน้าลานที่คาด (บาท/กก.)</td><td v-for="w in est.wetByDrc" :key="w.drc" class="r"><b>{{ n(w.point) }}</b><small>{{ n(w.low) }}–{{ n(w.high) }}</small></td></tr></tbody>
            </table>
          </div>

          <button type="button" class="lnk" :aria-expanded="showSteps" @click="showSteps = !showSteps">{{ showSteps ? '▾' : '▸' }} ที่มาของตัวเลข (ทีละขั้น)</button>
          <ol v-if="showSteps" class="steps">
            <li v-for="s in est.steps" :key="s.key" :class="{ tot: s.label.startsWith('=') }"><span class="l">{{ s.label }}<small>{{ s.note }}</small></span><b>{{ signed(s.amount) }}</b></li>
          </ol>

          <ul v-if="est.signals.length" class="sig">
            <li v-for="g in est.signals" :key="g.key" :class="`sig--${g.tone}`"><i>{{ dir(g.tone) }}</i><span><b>{{ g.label }}</b> {{ g.value == null ? '' : `${signed(g.value)} ${g.unit}` }}<small>{{ g.note }}</small></span></li>
          </ul>
        </template>

        <!-- ค่าที่กรอกเอง -->
        <div class="inp">
          <h4>ปรับให้ตรงกับตลาดวันนี้ <small>กรอกเอง (ไม่บังคับ) — กรอกราคาที่ลานข้างเคียงเสนอจริงจะแม่นที่สุด</small></h4>
          <div class="inp__row">
            <BaseInput :model-value="quote" label="ราคาที่โรงงาน/ลานท้องถิ่นเสนอวันนี้ (DRC 100%)" inputmode="decimal" placeholder="เช่น 72.00" :format="dec" @update:model-value="quote = $event" />
            <BaseInput :model-value="adj" label="ปรับตามตลาดล่วงหน้า/FOB (บาท/กก. ใส่ − ได้)" inputmode="decimal" placeholder="เช่น 0.50 หรือ -1.00" :format="decS" @update:model-value="adj = $event" />
            <BaseInput :model-value="margin" label="กำไรขั้นต่ำที่ลานท้องถิ่นยอมรับ (บาท/กก. ยางสด)" inputmode="decimal" :format="dec" @update:model-value="margin = $event" />
            <button type="button" class="lmc__save" :disabled="!dirty || saving" @click="save">{{ saving ? '…' : 'บันทึกและคำนวณใหม่' }}</button>
          </div>
          <p class="lmc__muted">ตลาดล่วงหน้า/FOB ยังไม่ได้ดึงอัตโนมัติ (ยังไม่พบแหล่งฟรีที่เสถียร) — ถ้าคุณเห็นทิศทางตลาด ใส่ส่วนปรับเป็นบาท/กก. ได้ที่ช่องนี้</p>
        </div>

        <ul v-if="est?.caveats?.length" class="cav"><li v-for="(c, i) in est.caveats" :key="i">{{ c }}</li></ul>
      </div>
    </div>
    </template>
  </section>
</template>

<style scoped>
.lmc { display: flex; flex-direction: column; gap: 12px; padding: 12px 18px; }
.lmc__body { display: flex; flex-direction: column; gap: 12px; }
.lmc__toggle { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; text-align: left; flex-wrap: wrap; } .lmc__toggle:hover .lmc__title { color: var(--blue-700); }
.lmc__sum { font-size: 13px; color: var(--slate-700); } .lmc__sum b { font-size: 16px; font-weight: 800; color: #14532d; font-variant-numeric: tabular-nums; } .lmc__sum small { font-size: 11px; color: var(--slate-500); margin: 0; } .lmc__sum--mute { color: var(--slate-400); }
.lmc__head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .lmc__title { font-size: 16px; font-weight: 800; color: var(--slate-900); } .lmc__title small { font-weight: 500; color: var(--slate-500); margin-left: 8px; font-size: 12px; }
.chip { font-size: 11px; font-weight: 700; padding: 1px 10px; border-radius: 9999px; background: var(--slate-100); } .chip--ok { background: #f0fdf4; color: #15803d; } .chip--warn { background: var(--amber-50); color: #b45309; } .chip--bad { background: #fef2f2; color: #b91c1c; }
.lmc__btn { display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; border-radius: 9px; background: var(--blue-50); color: var(--blue-700); border: 1px solid var(--blue-100); font-size: 12px; font-weight: 700; } .lmc__btn:disabled { opacity: .5; }
.lmc__muted { font-size: 11.5px; color: var(--slate-500); line-height: 1.6; } .lmc__err { color: #dc2626; font-size: 12px; } .lnk { color: var(--blue-700); font-weight: 600; font-size: 12.5px; text-align: left; }
.blk { padding: 12px 14px; border-radius: 14px; display: flex; flex-direction: column; gap: 10px; } .blk h3 { font-size: 13px; font-weight: 800; color: var(--slate-800); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; } .blk h3 small { font-weight: 500; color: var(--slate-500); font-size: 11.5px; }
.blk--ref { background: var(--slate-50); border: 1px solid var(--slate-100); } .blk--loc { background: #f0fdf4; border: 1px solid #bbf7d0; }
.ref { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; } .ref > div { padding: 8px 10px; border-radius: 10px; background: #fff; border: 1px solid var(--slate-100); display: flex; flex-direction: column; gap: 2px; }
.ref dt { font-size: 11px; font-weight: 700; color: var(--slate-600); } .ref dt em { font-style: normal; font-weight: 500; color: var(--slate-400); } .ref dd { margin: 0; font-size: 20px; font-weight: 800; color: var(--slate-900); font-variant-numeric: tabular-nums; display: flex; flex-direction: column; } .ref dd small { font-size: 10.5px; font-weight: 500; color: var(--slate-500); }
.big { display: flex; flex-wrap: wrap; gap: 8px 12px; } .big > div { flex: 1 1 200px; padding: 10px 14px; border-radius: 12px; background: #fff; border: 1px solid #bbf7d0; display: flex; flex-direction: column; gap: 2px; }
.big small { font-size: 11px; font-weight: 700; color: #166534; } .big b { font-size: 26px; font-weight: 800; color: #14532d; font-variant-numeric: tabular-nums; } .big span { font-size: 11px; color: var(--slate-500); } .big__sub b { font-size: 20px; }
.scroll-x { overflow-x: auto; } .tb { width: 100%; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; } .tb th { text-align: left; font-size: 11px; font-weight: 700; color: var(--slate-500); padding: 5px 10px; border-bottom: 1px solid #bbf7d0; white-space: nowrap; } .tb td { padding: 6px 10px; background: #fff; } .tb td small { display: block; font-size: 10px; color: var(--slate-500); } .r { text-align: right !important; }
.steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; } .steps li { display: flex; justify-content: space-between; gap: 12px; padding: 6px 10px; border-radius: 8px; background: #fff; } .steps li.tot { background: #dcfce7; font-weight: 700; } .steps .l { display: flex; flex-direction: column; font-size: 12.5px; } .steps .l small { font-size: 10.5px; font-weight: 400; color: var(--slate-500); } .steps b { font-variant-numeric: tabular-nums; white-space: nowrap; }
.sig { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; } .sig li { display: flex; gap: 8px; align-items: flex-start; padding: 6px 10px; border-radius: 8px; background: #fff; font-size: 12.5px; } .sig i { font-style: normal; width: 16px; text-align: center; } .sig span { display: flex; flex-direction: column; } .sig small { font-size: 10.5px; color: var(--slate-500); }
.sig--up i { color: #15803d; } .sig--down i { color: #dc2626; } .sig--warn i { color: #d97706; }
.inp { padding: 10px 12px; border-radius: 12px; background: #fff; border: 1px dashed #86efac; display: flex; flex-direction: column; gap: 8px; } .inp h4 { font-size: 12.5px; font-weight: 800; color: var(--slate-800); } .inp h4 small { font-weight: 500; color: var(--slate-500); }
.inp__row { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; align-items: end; }
.lmc__save { height: 40px; padding: 0 16px; border-radius: 10px; background: var(--blue-600); color: #fff; font-size: 13px; font-weight: 700; } .lmc__save:disabled { opacity: .4; cursor: not-allowed; }
.cav { margin: 0; padding-left: 18px; font-size: 11px; color: #92400e; line-height: 1.6; }
</style>
