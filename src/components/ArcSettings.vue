<script setup>
// arc — ตั้งค่า (ตารางหักตามน้ำหนักตะกร้า · ปัจจัย · เพดาน) + รายงานการหัก — แสดงเฉพาะผู้ใช้ที่ได้สิทธิ์ เมื่อเปิด arc
import { onMounted, ref, watch } from 'vue'
import BaseButton from './BaseButton.vue'
import { useArcStore } from '@/stores/arc'
import { arcService } from '@/services/arcService'
import { getErrorMessage } from '@/services/http'
import { useToast } from '@/composables/useToast'
import { PROFILES, defaultConfig, deductFor, extrasFor } from '@/utils/arc-calc'
import { formatNumber } from '@/utils/format'

const arc = useArcStore(), toast = useToast()
const cfg = ref(structuredClone(arc.config))
watch(() => arc.config, (c) => { cfg.value = structuredClone(c) })
const saving = ref(false)
const num = (v) => (v === '' || v == null ? null : Number(v))
function pickProfile(id) {
  const d = defaultConfig(id)
  cfg.value.anchors = d.anchors; cfg.value.profile = id
}
async function save() {
  saving.value = true
  try { await arc.saveConfig(cfg.value); toast.success('บันทึกแล้ว') } catch (e) { toast.error(getErrorMessage(e, 'บันทึกไม่สำเร็จ')) } finally { saving.value = false }
}
const preview = [40, 60, 70, 80, 90].map((w) => ({ w }))
const prevRows = () => preview.map((p) => { const d = deductFor(p.w, 1, cfg.value); return { w: p.w, kg: d.deduct, pct: d.deduct / p.w } })
const prevAll = () => { const m = extrasFor({ dryness: 4, knifeCount: 8 }, cfg.value).multiplier; return { m, kg: deductFor(70, m, cfg.value).deduct } }

// ---- รายงาน ----
const iso = (d) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10)
const to = ref(iso(new Date())), from = ref(iso(new Date(Date.now() - 29 * 86400e3)))
const rep = ref(null), repErr = ref('')
async function loadReport() { repErr.value = ''; try { rep.value = await arcService.report(from.value, to.value) } catch (e) { repErr.value = getErrorMessage(e, 'โหลดรายงานไม่สำเร็จ') } }
onMounted(loadReport)
const n = (v) => formatNumber(v)
</script>

<template>
  <div class="as">
    <h3>ตารางหักน้ำหนักตามน้ำหนักตะกร้า <small>หักกี่ กก. ต่อตะกร้า · เชื่อมเป็นเส้นตรงระหว่างจุด</small></h3>
    <div class="as__row">
      <span class="as__lab">โปรไฟล์</span>
      <button v-for="(p, id) in PROFILES" :key="id" type="button" class="as__pf" :class="{ on: cfg.profile === id }" @click="pickProfile(id)">{{ p.label }}</button>
    </div>
    <div class="as__grid">
      <label v-for="a in cfg.anchors" :key="a.w">ตะกร้า {{ a.w }} กก.<input v-model.number="a.kg" inputmode="decimal" /></label>
      <label>ขั้นต่ำ (กก./ตะกร้า)<input v-model.number="cfg.minKg" inputmode="decimal" /></label>
      <label>หักไม่เกิน (% ของน้ำหนัก)<input v-model.number="cfg.maxPct" inputmode="decimal" /></label>
    </div>
    <p class="as__pv">ตัวอย่าง: <template v-for="r in prevRows()" :key="r.w">{{ r.w }} กก. → หัก {{ n(r.kg) }} ({{ (r.pct * 100).toFixed(1) }}%) · </template>เมื่อมีปัจจัย +{{ ((prevAll().m - 1) * 100).toFixed(0) }}% (อมน้ำ/มีด) ที่ 70 กก. หัก {{ n(prevAll().kg) }}</p>

    <h3>ส่วนเพิ่มการหัก (%) <small>คูณเพิ่มจากตาราง</small></h3>
    <div class="as__grid">
      <div class="as__grp"><b>ความอมน้ำ 1–5</b><span><input v-for="(_, i) in cfg.dryness" :key="i" v-model.number="cfg.dryness[i]" inputmode="decimal" /></span><small>1 แห้งมาก … 5 อมน้ำมาก</small></div>
      <label>อมน้ำขั้นสุด (ยางแต่ง): หักอย่างน้อย % ของน้ำหนัก<input v-model.number="cfg.soakPct" inputmode="decimal" /></label>
      <div class="as__grp"><b>ความพรุน 1–5</b><span><input v-for="(_, i) in cfg.porosity" :key="i" v-model.number="cfg.porosity[i]" inputmode="decimal" /></span><small>1 น้อยมาก … 5 มากที่สุด</small></div>
      <div class="as__grp"><b>จำนวนมีด (ตั้งแต่ … มีด)</b>
        <span v-for="(k, i) in cfg.knife" :key="i" class="as__kn">≥ <input v-model.number="k.min" inputmode="numeric" /> มีด → +<input v-model.number="k.extra" inputmode="decimal" />%</span>
      </div>
      <label>ยางค้างคืน (+%)<input v-model.number="cfg.overnight" inputmode="decimal" /></label>
      <label>DRC% ลูกค้าต่ำกว่าร้าน: ความไว<input v-model.number="cfg.drc.sensitivity" inputmode="decimal" /></label>
      <label>… ไม่เกิน (+%)<input v-model.number="cfg.drc.cap" inputmode="decimal" /></label>
      <label>… ต้องมีประวัติ (ล็อต)<input v-model.number="cfg.drc.minLots" inputmode="numeric" /></label>
      <label>ส่วนเพิ่มรวมต่ำสุด (%)<input v-model.number="cfg.extraMin" inputmode="decimal" /></label>
      <label>ส่วนเพิ่มรวมสูงสุด (%)<input v-model.number="cfg.extraMax" inputmode="decimal" /></label>
    </div>

    <h3>เพดานราคา และการเลือกเกรด</h3>
    <div class="as__grid">
      <label>DRC% มาตรฐาน<input v-model.number="cfg.stdDrcPct" inputmode="decimal" /></label>
      <label>ส่วนเพิ่มของสูตร (+บาท)<input v-model.number="cfg.margin" inputmode="decimal" /></label>
      <label>ค่าเผื่อราคาจริงเกินที่ตั้งใจ (บาท)<input v-model.number="cfg.tolerance" inputmode="decimal" /></label>
      <label>ตะกร้าละประมาณ (กก.) เมื่อไม่รู้<input v-model.number="cfg.assumeBasketKg" inputmode="decimal" /></label>
    </div>
    <div class="as__act"><BaseButton :loading="saving" @click="save">บันทึกค่า</BaseButton></div>

    <h3>รายงานการหัก <small>ใบรับซื้อที่ทำด้วย arc (ไม่นับฉบับร่างและใบที่ยกเลิก)</small></h3>
    <div class="as__row"><input v-model="from" type="date" /><span>ถึง</span><input v-model="to" type="date" /><BaseButton variant="outline" @click="loadReport">ดู</BaseButton></div>
    <p v-if="repErr" class="as__err">{{ repErr }}</p>
    <template v-if="rep">
      <p class="as__pv">รวม {{ rep.total.orders }} ใบ · ยางจริง {{ n(rep.total.realKg) }} กก. · หัก {{ n(rep.total.deductKg) }} กก. · น้ำหนักจ่าย {{ n(rep.total.payableKg) }} กก. · เงินค่ายาง {{ n(rep.total.amount) }} · มูลค่ายางส่วนที่หัก ≈ {{ n(rep.total.deductValue) }} บาท (ตามราคาแจ้ง)</p>
      <div class="scroll-x">
        <table class="as__tb">
          <thead><tr><th>วันที่</th><th class="r">ใบ</th><th class="r">ยางจริง</th><th class="r">หัก (กก.)</th><th class="r">น้ำหนักจ่าย</th><th class="r">เงินค่ายาง</th><th class="r">มูลค่าส่วนหัก</th></tr></thead>
          <tbody><tr v-for="d in rep.days" :key="d.date"><td>{{ d.date }}</td><td class="r">{{ d.orders }}</td><td class="r">{{ n(d.realKg) }}</td><td class="r">{{ n(d.deductKg) }}</td><td class="r">{{ n(d.payableKg) }}</td><td class="r">{{ n(d.amount) }}</td><td class="r">{{ n(d.deductValue) }}</td></tr><tr v-if="!rep.days.length"><td colspan="7" class="as__mut">ยังไม่มีใบที่ทำด้วย arc ในช่วงนี้</td></tr></tbody>
        </table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.as { display: flex; flex-direction: column; gap: 12px; padding-top: 6px; } .as h3 { font-size: 14px; font-weight: 800; color: #5b21b6; margin-top: 6px; } .as h3 small { font-weight: 500; color: var(--slate-500); font-size: 11.5px; margin-left: 6px; }
.as__row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; } .as__lab { font-size: 12px; color: var(--slate-600); }
.as__pf { padding: 4px 14px; border-radius: 9999px; border: 1px solid #ddd6fe; background: #fff; font-size: 12.5px; font-weight: 600; color: #6d28d9; } .as__pf.on { background: #7c3aed; border-color: #7c3aed; color: #fff; }
.as__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; align-items: start; } .as__grid label, .as__grp { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; color: var(--slate-600); font-weight: 600; }
.as input { padding: 6px 9px; border: 1px solid var(--slate-200); border-radius: 8px; font-size: 13.5px; background: #fff; width: 100%; font-variant-numeric: tabular-nums; }
.as__grp span { display: flex; gap: 4px; } .as__grp span input { width: 100%; min-width: 0; text-align: right; padding: 6px 4px; } .as__grp small { font-weight: 400; color: var(--slate-500); font-size: 10.5px; }
.as__kn { display: flex; align-items: center; gap: 4px; font-weight: 500; } .as__kn input { width: 56px; }
.as__pv { font-size: 12px; color: var(--slate-600); line-height: 1.7; } .as__act { display: flex; justify-content: flex-end; } .as__err { color: #dc2626; font-size: 12px; } .as__mut { color: var(--slate-500); }
.as__tb { width: 100%; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; } .as__tb th { text-align: left; font-size: 11px; color: var(--slate-500); padding: 5px 10px; border-bottom: 1px solid var(--slate-200); } .as__tb td { padding: 6px 10px; border-bottom: 1px solid var(--slate-100); } .r { text-align: right !important; }
</style>
