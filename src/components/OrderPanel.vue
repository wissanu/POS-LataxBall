<script setup>
const DRYNESS = [{ v: 1, label: 'แห้งมาก' }, { v: 2, label: 'แห้ง' }, { v: 3, label: 'ปกติ' }, { v: 4, label: 'อมน้ำ' }, { v: 5, label: 'อมน้ำมาก' }, { v: 6, label: 'อมน้ำขั้นสุด' }] // ระดับความแห้ง/หมาดของยางลูกค้าใบนี้ (6 = ยางแต่ง: ยางน้ำใส่ถ้วยกวนกรด)
const POROSITY = [{ v: 1, label: 'น้อยมาก' }, { v: 2, label: 'น้อย' }, { v: 3, label: 'ปานกลาง' }, { v: 4, label: 'มาก' }, { v: 5, label: 'มากที่สุด' }]
const knife = (d) => { const n = (cart.knifeCount ?? 0) + d; cart.knifeCount = n < 1 ? null : Math.min(20, n) }
import { ref, reactive, computed, onMounted, watch, nextTick } from 'vue'
import AppIcon from './AppIcon.vue'
import BaseButton from './BaseButton.vue'
import AdditionModal from './AdditionModal.vue'
import BaseModal from './BaseModal.vue'
import PhotoPicker from './PhotoPicker.vue'
import HeldBills from './HeldBills.vue'
import { useArcStore } from '@/stores/arc'
import { useAuthStore } from '@/stores/auth'
import { useFactoryDayStore } from '@/stores/factoryDay'
import { useCartStore } from '@/stores/cart'
import { useHoldsStore } from '@/stores/holds'
import { useMemberStore } from '@/stores/members'
import { usePriceBoardStore } from '@/stores/priceBoard'
import { useToast } from '@/composables/useToast'
import { getErrorMessage } from '@/services/http'
import { formatMoney, formatNumber, formatKg, round2, sanitizeDecimal, toNumber } from '@/utils/format'
import { formatThaiDate } from '@/utils/dates'

/**
 * แผงรายการปัจจุบัน (ขวา) — แสดงผลเป็นข้อความทั้งหมด
 *   ลูกค้า (เลือกที่หน้าต่างเกรด) · ตารางรายการ · เพิ่มราคา · สรุปยอด · ปุ่ม Draft / Bill & Print
 *   กรอก/ลบแถว: กดการ์ดเกรดในหน้ารับออเดอร์ใหม่ (หน้าต่างเกรดจะแสดงแถวเดิมให้แก้ไข)
 *   แก้น้ำหนักสินค้าเร็วๆ: ปุ่ม "แก้ไข" ข้าง "ล้างทั้งหมด" → ช่องน้ำหนักทุกแถวกลายเป็นช่องกรอก · กด Enter หรือกดปุ่มอีกครั้ง ("ยืนยัน") = บันทึกและคำนวณยอดใหม่ · Esc = ยกเลิก
 *   ย่อแผง: ซ่อนแผงทั้งหมด เหลือปุ่มลอย (ไอคอนรายการ) ที่ขอบขวา — กดอีกครั้งเพื่อเปิดกลับ
 */
const cart = useCartStore()
const holds = useHoldsStore()
const arcStore = useArcStore()
const members = useMemberStore()
const board = usePriceBoardStore()
const toast = useToast()
const auth = useAuthStore()
const day = useFactoryDayStore()

// ---- แจ้งเตือนก่อน Bill & Print: ยังไม่ได้กำหนดราคาโรงงาน / ชื่อลูกค้า → หยุดไว้ก่อน (ไม่ส่งบิล) ให้ไปกำหนดแล้วกดอีกครั้ง ----
const alertKind = ref('') // '' | 'price' | 'name'
const alertOpen = computed({ get: () => !!alertKind.value, set: (v) => { if (!v) alertKind.value = '' } })
const nameDraft = ref('')
const canSetPrice = computed(() => auth.can('price.manage'))
function gotoPrice() { alertKind.value = ''; day.requestFocus() }
function saveName() {
  const n = nameDraft.value.trim().replace(/\s+/g, ' ')
  if (!n) return toast.error('กรุณากรอกชื่อลูกค้า')
  cart.customerName = n
  alertKind.value = ''
  toast.success('กรอกชื่อลูกค้าแล้ว — กด Bill & Print อีกครั้งเพื่อออกบิล')
}

const collapsed = ref(false)
const busy = ref(false)
const additionOpen = ref(false)
const editingAddition = ref(null)

// ---- แก้น้ำหนักสินค้าในแผง (ทุกแถวพร้อมกัน) ----
const editing = ref(false)
const drafts = reactive({}) // uid -> น้ำหนักที่กำลังพิมพ์ (ยังไม่เข้าตะกร้าจนกว่าจะยืนยัน)
function startEdit() {
  if (!cart.lines.length) return
  for (const k of Object.keys(drafts)) delete drafts[k]
  cart.lines.forEach((l) => { drafts[l.uid] = String(l.gross ?? '') })
  editing.value = true
  nextTick(() => document.getElementById(`pw-${cart.lines[0].uid}`)?.select())
}
function commitEdit() {
  const i = cart.lines.findIndex((l) => toNumber(drafts[l.uid]) <= cart.tareOf(l))
  if (i >= 0) {
    toast.error(`ลำดับ ${i + 1}: น้ำหนักสินค้าต้องมากกว่าน้ำหนักภาชนะ (${formatKg(cart.tareOf(cart.lines[i]))})`)
    document.getElementById(`pw-${cart.lines[i].uid}`)?.focus()
    return
  }
  cart.lines.forEach((l) => { if (String(drafts[l.uid]) !== String(l.gross)) cart.setGross(l.uid, String(drafts[l.uid])) }) // ยอดรวมทั้งหมดคำนวณใหม่จาก store เอง
  editing.value = false
}
const cancelEdit = () => { editing.value = false }
const toggleEdit = () => (editing.value ? commitEdit() : startEdit())
function onDraft(e, uid) {
  const v = sanitizeDecimal(e.target.value)
  if (v !== e.target.value) e.target.value = v
  drafts[uid] = v
}
watch(() => cart.lines.length, (n) => { if (!n) editing.value = false })

onMounted(() => members.load())

// เปอร์เซ็นต์: 50 → "50" · 33.5 → "33.5" (ไม่แสดง .00)
const pct = (v) => String(Math.round(toNumber(v) * 100) / 100)
const badge = computed(() => (cart.customerType === 'member' ? cart.member?.no ?? '—' : null))
const customerText = computed(() => {
  if (cart.customerType === 'general') return { tag: 'ลูกค้าทั่วไป', name: cart.cleanName || '(ไม่ระบุชื่อ)', ok: true }
  if (cart.customerType === 'garden') return { tag: 'สวน', name: `${cart.cleanName ? `${cart.cleanName} · ` : ''}${cart.sharePctValid ? `จ่ายลูกจ้าง ${pct(cart.sharePct)}% ของผลผลิต` : 'ใส่เปอร์เซ็นต์ส่วนแบ่งให้ถูกต้อง'}`, ok: cart.sharePctValid }
  return cart.member
    ? { tag: 'ลูกค้าประจำ', name: `${cart.member.no} ${cart.member.name}`, ok: true }
    : { tag: 'ลูกค้าประจำ', name: 'ยังไม่ได้เลือกลูกค้า', ok: false }
})

// ตาราง: แถวของเกรด+ภาชนะเดียวกันอยู่ติดกัน (cart.setGroup รับประกัน) — แทรกหัวกลุ่มเมื่อเปลี่ยนเกรด/ภาชนะ
const table = computed(() => {
  const out = []
  let prev = ''
  cart.lines.forEach((l, i) => {
    const key = `${l.productId}|${l.containerId}`
    if (key !== prev) { out.push({ head: true, key: `h-${key}-${i}`, text: `${l.name} · ${l.containerLabel}` }); prev = key }
    out.push({ head: false, key: l.uid, no: i + 1, l })
  })
  return out
})
// ยอดรวมแยกตามประเภทสินค้า → เกรด+ราคา: ไว้เทียบกับใบที่ลูกน้องจด (double check ก่อนพิมพ์บิล)
const TYPE_LABEL = { CUP_LUMP: 'ยางก้อนถ้วย', FOAM: 'ขี้ฟอง' }
const breakdown = computed(() => {
  const types = new Map()
  for (const l of cart.lines) {
    const t = l.productType ?? 'CUP_LUMP'
    if (!types.has(t)) types.set(t, { type: t, label: TYPE_LABEL[t] ?? t, kg: 0, amount: 0, rows: new Map() })
    const g = types.get(t)
    const net = cart.netOf(l); const amt = cart.amountOf(l)
    g.kg += net; g.amount += amt
    if (!g.rows.has(l.productId)) g.rows.set(l.productId, { key: l.productId, name: l.name, price: l.pricePerKg, count: 0, kg: 0, amount: 0 })
    const r = g.rows.get(l.productId)
    r.count += 1; r.kg += net; r.amount += amt
  }
  return [...types.values()]
    .sort((a, b) => (a.type === 'CUP_LUMP' ? 0 : 1) - (b.type === 'CUP_LUMP' ? 0 : 1))
    .map((g) => ({ ...g, kg: round2(g.kg), amount: round2(g.amount), rows: [...g.rows.values()].map((r) => ({ ...r, kg: round2(r.kg), amount: round2(r.amount) })) }))
})
const lineNo = (uid) => cart.lines.findIndex((l) => l.uid === uid) + 1

function addAddition() { editingAddition.value = null; additionOpen.value = true }
function editAddition(id) { editingAddition.value = id; additionOpen.value = true }
const scopeLabel = (r) => (r.scope === 'all' ? 'ทุกตะกร้า' : `ลำดับ ${lineNo(r.scope)} ${r.line?.name ?? ''}`)
const modeLabel = (r) => (r.mode === 'perKg' ? `เพิ่ม ${formatNumber(toNumber(r.value))} บาท/กก.` : 'เพิ่มเป็นเงิน')

// ---- ชะลอบิล ----
// สลับ/ปิดใบ = ออกจากโหมดแก้น้ำหนัก (ค่าที่พิมพ์ค้างไว้เป็นของใบเดิม)
watch(() => [cart.holdId, holds.working], cancelEdit)
function clearAll() {
  if (cart.holdId) { cart.reset(); toast.info('ปิดบิลนี้จากแผงแล้ว — ข้อมูลที่ชะลอไว้ล่าสุดยังอยู่ในรายการ') } else cart.clear()
}
// อมน้ำขั้นสุดหักน้ำหนักเฉพาะเมื่อ arc ใช้กับใบนี้ — เจ้าของ arc ต้องรู้ถ้ายังไม่ได้หัก
const soakState = computed(() => {
  if (cart.dryness !== 6 || !arcStore.owner) return ''
  return cart.arcOn && arcStore.active ? 'on' : 'off'
})

async function send(status, message) {
  if (!cart.lines.length || busy.value || holds.working) return
  if (arcStore.busy) return toast.info('กำลังบันทึก รอสักครู่แล้วลองอีกครั้ง') // กำลังสลับ arc อยู่ — รอให้สถานะนิ่งก่อนส่งบิล
  if (status !== 'draft') {
    if (cart.customerType === 'member' && !cart.member) return toast.error('กรุณาเลือกลูกค้าประจำ (เลือกได้ที่หน้าต่างเกรด)')
    if (cart.customerType === 'garden' && !cart.sharePctValid) return toast.error('เปอร์เซ็นต์ส่วนแบ่งลูกจ้างสวนต้องมากกว่า 0 และไม่เกิน 100 (ตั้งได้ที่หน้าต่างเกรด)')
    if (cart.lines.some((l) => cart.netOf(l) <= 0)) return toast.error('น้ำหนักสินค้าต้องมากกว่าน้ำหนักภาชนะทุกแถว')
    if (day.price == null) { alertKind.value = 'price'; return }
    if (cart.customerType !== 'member' && !cart.cleanName) { nameDraft.value = ''; alertKind.value = 'name'; return }
  }
  busy.value = true
  const billDate = board.isBackdated ? board.date : undefined // ย้อนหลัง: ลงบิลเป็นวันที่ที่เลือก (จำไว้ก่อน — ออกบิลชะลอข้ามวันแล้วหน้าจอจะกลับเป็นวันนี้)
  try {
    const order = await cart.submit(status, billDate)
    toast.success(`${message} · #${order.no}${billDate ? ` (ลงบิลวันที่ ${formatThaiDate(billDate)})` : ''}`)
  } catch (e) {
    toast.error(getErrorMessage(e, 'บันทึกรายการไม่สำเร็จ'))
    arcStore.ensure(true) // เผื่อสถานะ arc ถูกสลับจากอีกแท็บ/เครื่อง → ให้หน้าจอตรงกับเซิร์ฟเวอร์ แล้วตรวจรายการก่อนบันทึกอีกครั้ง
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <aside v-if="!collapsed" class="panel glass" aria-label="รายการปัจจุบัน">
    <header class="head">
      <div class="who">
        <span class="badge" :class="{ 'badge--member': badge }">
          <template v-if="badge">{{ badge }}</template>
          <AppIcon v-else name="user" :size="18" />
        </span>
        <div>
          <h2>รายการใหม่ <i class="dot" /></h2>
          <p>{{ cart.lines.length ? `${cart.lines.length} แถว · น้ำหนักสุทธิ ${formatKg(cart.totalNet)}` : 'ยังไม่มีรายการ' }}</p>
        </div>
      </div>
      <button class="toggle" type="button" aria-expanded="true" aria-label="ซ่อนแผงรายการ" title="ซ่อนแผงรายการ" @click="collapsed = true">
        <AppIcon name="chevron-right" />
      </button>
    </header>

      <HeldBills />

      <div class="pscroll">
      <p v-if="cart.holdId" class="resumed" role="status">
        <i v-if="cart.holdArc" class="resumed__a" role="img" aria-label="ใช้ arc">A</i>กำลังทำต่อจากบิลที่ชะลอไว้<template v-if="arcStore.owner"> · {{ cart.holdArc ? 'ใช้ arc' : 'ไม่ใช้ arc' }} (ล็อก)</template>
      </p>
      <p v-if="board.isBackdated" class="backbill" role="status"><AppIcon name="clock" :size="13" /> บิลย้อนหลัง · ลงวันที่ <b>{{ formatThaiDate(board.date) }}</b></p>

      <!-- ลูกค้า: ข้อความอย่างเดียว (เลือกที่หน้าต่างเกรด) -->
      <section class="customer" aria-label="ลูกค้า">
        <span class="customer__tag">{{ customerText.tag }}</span>
        <b v-if="customerText.name" :class="{ 'customer__name--warn': !customerText.ok }">{{ customerText.name }}</b>
      </section>

      <div class="list-head">
        <h3>รายการสินค้า <span>{{ cart.lines.length }}</span></h3>
        <button v-if="cart.lines.length" type="button" class="edit" :class="{ on: editing }" :aria-pressed="editing" :title="editing ? 'ยืนยันการแก้ไข (Enter)' : 'แก้ไขน้ำหนักสินค้า'" @click="toggleEdit">
          <AppIcon :name="editing ? 'check' : 'edit'" :size="13" /> {{ editing ? 'ยืนยัน' : 'แก้ไข' }}
        </button>
        <button v-if="cart.lines.length" type="button" class="clear" :disabled="editing" @click="clearAll">ล้างทั้งหมด</button>
      </div>

      <div class="tbl scroll-y">
        <p v-if="!cart.lines.length" class="empty">ยังไม่มีรายการ กดเลือกเกรดด้านซ้ายเพื่อกรอกน้ำหนัก</p>
        <table v-else>
          <thead>
            <tr><th>ลำดับ</th><th>น้ำหนักภาชนะ</th><th>น้ำหนักสินค้า</th><th>ราคาต่อ กก.</th><th>ยอดรวม</th></tr>
          </thead>
          <tbody>
            <template v-for="row in table" :key="row.key">
              <tr v-if="row.head" class="grp"><th colspan="5" scope="colgroup">{{ row.text }}</th></tr>
              <tr v-else>
                <td class="c">{{ row.no }}</td>
                <td>{{ formatNumber(cart.tareOf(row.l)) }}</td>
                <td :class="{ 'is-edit': editing }">
                  <input
                    v-if="editing" :id="`pw-${row.l.uid}`" class="winput" :value="drafts[row.l.uid]" inputmode="decimal" maxlength="9" autocomplete="off"
                    :aria-label="`น้ำหนักสินค้า ลำดับ ${row.no}`" @input="onDraft($event, row.l.uid)" @keydown.enter.prevent="commitEdit" @keydown.esc.prevent="cancelEdit"
                  />
                  <template v-else>{{ formatNumber(toNumber(row.l.gross)) }}</template>
                  <small v-if="cart.arcRowOf(row.l)" class="arcsub">หัก {{ formatNumber(cart.arcRowOf(row.l).deduct) }} → จ่าย {{ formatNumber(cart.arcRowOf(row.l).payable) }}</small>
                </td>
                <td>{{ formatNumber(row.l.pricePerKg) }}</td>
                <td class="amt">
                  {{ formatNumber(cart.amountOf(row.l)) }}
                  <small v-if="cart.lineAdditionOf(row.l.uid) > 0">+{{ formatNumber(cart.lineAdditionOf(row.l.uid)) }}</small>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>

      <!-- เพิ่มราคา: หลายรายการต่อลูกค้า 1 คน (ร้านรับซื้อ = จ่ายลูกค้าเพิ่ม) -->
      <section class="add" aria-label="เพิ่มราคา">
        <div class="add__head">
          <h3><AppIcon name="tag" :size="14" /> เพิ่มราคา <span v-if="cart.additions.length">{{ cart.additions.length }}</span></h3>
          <button type="button" class="add__btn" :disabled="!cart.lines.length" @click="addAddition"><AppIcon name="plus" :size="13" /> เพิ่มราคา</button>
        </div>
        <ul v-if="cart.additionRows.length" class="add__list scroll-y">
          <li v-for="r in cart.additionRows" :key="r.id" class="arow">
            <button type="button" class="arow__main" :aria-label="`แก้ไขเพิ่มราคา ${scopeLabel(r)} ${modeLabel(r)}`" @click="editAddition(r.id)">
              <span class="arow__scope" :class="{ 'arow__scope--all': r.scope === 'all' }">{{ scopeLabel(r) }}</span>
              <span class="arow__text">{{ modeLabel(r) }}</span>
              <span class="arow__amt">+{{ formatMoney(r.amount) }}</span>
            </button>
            <button type="button" class="arow__del" :aria-label="`ลบเพิ่มราคา ${scopeLabel(r)}`" @click="cart.removeAddition(r.id)"><AppIcon name="x" :size="13" /></button>
          </li>
        </ul>
      </section>

      <label class="cmt">
        <span><AppIcon name="message" :size="13" /> comment เฝ้าระวังลูกค้า <small>(ไม่บังคับ · ไปแสดงที่หน้าข้อมูลลูกค้าและบิลขายโรงงาน)</small></span>
        <textarea v-model="cart.comment" rows="2" maxlength="500" placeholder="เช่น ยางเปียกกว่าปกติ / มีเศษดินปน — ไว้เช็คย้อนหลังเมื่อส่งโรงงานแล้ว" />
      </label>

      <PhotoPicker />

      <div class="hold" role="radiogroup" aria-label="สถานะยาง">
        <span class="hold__lbl">สถานะยาง</span>
        <button type="button" role="radio" :aria-checked="cart.holdStatus === 'SAME_DAY'" :class="{ on: cart.holdStatus === 'SAME_DAY' }" @click="cart.holdStatus = 'SAME_DAY'">ขายต่อวัน</button>
        <button type="button" role="radio" :aria-checked="cart.holdStatus === 'OVERNIGHT'" :class="{ on: cart.holdStatus === 'OVERNIGHT', night: true }" @click="cart.holdStatus = 'OVERNIGHT'">ค้างคืน</button>
      </div>

      <div class="dry" role="radiogroup" aria-label="ความแห้งของยาง">
        <span class="hold__lbl">ความแห้ง <small>(ไม่บังคับ · ไว้คำนวณ DRC% ลูกค้า)</small></span>
        <button v-for="d in DRYNESS" :key="d.v" type="button" role="radio" :aria-checked="cart.dryness === d.v" :class="[`dry--${d.v}`, { on: cart.dryness === d.v }]" @click="cart.dryness = cart.dryness === d.v ? null : d.v">{{ d.label }}</button>
        <p v-if="soakState === 'on'" class="soak" role="status">ยางแต่ง: หักอย่างน้อย <b>{{ formatNumber(arcStore.config.soakPct) }}%</b> ของน้ำหนักทุกตะกร้า<template v-if="cart.arcLot"> · หักจริง <b>{{ formatNumber(cart.arcDeduct) }}</b> กก.</template></p>
        <p v-else-if="soakState === 'off'" class="soak soak--off" role="alert">ยังไม่ได้หักน้ำหนัก — ใบนี้ไม่ได้ใช้ arc (เปิดด้วย Ctrl+Shift+K หรือติ๊ก “ใช้กับใบนี้”)</p>
      </div>

      <div class="dry" role="radiogroup" aria-label="ความพรุนของยาง">
        <span class="hold__lbl">ความพรุน <small>(ไม่บังคับ)</small></span>
        <button v-for="d in POROSITY" :key="d.v" type="button" role="radio" :aria-checked="cart.porosity === d.v" :class="[`por--${d.v}`, { on: cart.porosity === d.v }]" @click="cart.porosity = cart.porosity === d.v ? null : d.v">{{ d.label }}</button>
      </div>
      <div class="dry" aria-label="จำนวนมีด">
        <span class="hold__lbl">ยางกี่มีด <small>(จำนวนมีดที่กรีดต่อก้อน/ต่อต้น · ไม่บังคับ)</small></span>
        <button type="button" class="step" aria-label="ลดจำนวนมีด" :disabled="!cart.knifeCount" @click="knife(-1)">−</button>
        <b class="kv">{{ cart.knifeCount ?? '–' }}</b>
        <button type="button" class="step" aria-label="เพิ่มจำนวนมีด" :disabled="cart.knifeCount >= 20" @click="knife(1)">+</button>
        <button v-if="cart.knifeCount" type="button" class="step clr" @click="cart.knifeCount = null">ล้าง</button>
      </div>

      <!-- ยอดรวมแยกเกรด: ผู้กรอกเทียบกับยอดของผู้จดได้ทันที -->
      <section v-if="cart.lines.length" class="bd" aria-label="ยอดรวมแยกเกรด">
        <h3>ยอดรวมแยกเกรด <small>{{ cart.customerType === 'garden' ? 'ยอดผลผลิตก่อนหักส่วนของสวน · ไว้เทียบกับใบจด' : 'ไว้เทียบกับใบจด' }}</small></h3>
        <div class="bd__list scroll-y">
          <div v-for="g in breakdown" :key="g.type" class="bd__grp">
            <p class="bd__type" :class="{ 'bd__type--foam': g.type === 'FOAM' }"><span>{{ g.label }}</span><span>{{ formatNumber(g.kg) }} กก. · <b>{{ formatMoney(g.amount) }}</b></span></p>
            <p v-for="r in g.rows" :key="r.key" class="bd__row">
              <span class="bd__name">{{ r.name }} <i>@{{ formatNumber(r.price) }}</i></span>
              <span class="bd__n">{{ r.count }} แถว</span>
              <span class="bd__kg">{{ formatNumber(r.kg) }} กก.</span>
              <b class="bd__amt">{{ formatMoney(r.amount) }}</b>
            </p>
          </div>
        </div>
      </section>

      <dl class="summary">
        <div><dt>น้ำหนักสุทธิรวม</dt><dd>{{ formatKg(cart.totalNet) }}</dd></div>
        <div v-if="cart.arcLot" class="arcsum"><dt>arc: หัก / น้ำหนักจ่าย</dt><dd>−{{ formatNumber(cart.arcDeduct) }} / {{ formatKg(cart.arcPayable) }}</dd></div>
        <div><dt>{{ cart.customerType === 'garden' ? 'ยอดผลผลิต' : 'ยอดรวม' }}</dt><dd>{{ formatMoney(cart.subtotal) }}</dd></div>
        <div><dt>เพิ่มราคา</dt><dd :class="{ plus: cart.additionAmount > 0 }">{{ cart.additionAmount > 0 ? '+' : '' }}{{ formatMoney(cart.additionAmount) }}</dd></div>
        <div v-if="cart.customerType === 'garden'" class="garden"><dt>ส่วนของสวน (หัก {{ pct(100 - toNumber(cart.sharePct)) }}%)</dt><dd class="minus">−{{ formatMoney(cart.shareDeduction) }}</dd></div>
        <div class="total"><dt>{{ cart.customerType === 'garden' ? `ยอดจ่ายลูกจ้างสวน (${pct(cart.sharePct)}%)` : 'ยอดสุทธิ' }}</dt><dd>{{ formatMoney(cart.total) }}</dd></div>
      </dl>
      </div>

      <div class="actions">
        <button type="button" class="holdbtn" :disabled="!cart.hasContent || editing || busy || holds.working" title="พักบิลนี้ไว้ก่อน เพื่อรับลูกค้าคนอื่น (ยังไม่ออกเลขที่บิล)" @click="holds.hold()">
          <AppIcon name="clock" :size="14" /> {{ cart.holdId ? 'ชะลอต่อ' : 'ชะลอบิล' }}
        </button>
        <BaseButton variant="soft" :disabled="!cart.lines.length || editing" @click="send('draft', 'บันทึกฉบับร่างแล้ว')"><AppIcon name="file" :size="14" /> Draft</BaseButton>
        <BaseButton variant="success" :loading="busy" :disabled="!cart.lines.length || editing || busy" @click="send('pending', 'พิมพ์บิลแล้ว')"><AppIcon name="printer" /> Bill &amp; Print</BaseButton>
      </div>

    <AdditionModal v-model="additionOpen" :edit-id="editingAddition" />

    <BaseModal v-model="alertOpen" :title="alertKind === 'price' ? 'ยังไม่ได้กำหนดราคาโรงงาน' : 'ยังไม่ได้กำหนดชื่อลูกค้า'" width="420px">
      <template v-if="alertKind === 'price'">
        <p class="alert">ยังไม่ได้กำหนด<b>ราคาโรงงาน</b>{{ board.isBackdated ? `ของวันที่ ${formatThaiDate(board.date)}` : 'ของวันนี้' }} — ระบบหยุดการออกบิลไว้ก่อน (รายการในตะกร้ายังอยู่ครบ)<br />กำหนดราคาที่ช่อง “ราคาโรงงาน” ด้านบน แล้วกด Bill &amp; Print อีกครั้ง</p>
        <p v-if="!canSetPrice" class="alert alert--sub">บัญชีนี้ไม่มีสิทธิ์ตั้งราคา กรุณาแจ้งผู้จัดการ/ผู้ดูแลระบบ</p>
      </template>
      <template v-else>
        <p class="alert">ยังไม่ได้กำหนด<b>ชื่อลูกค้า</b> — ระบบหยุดการออกบิลไว้ก่อน กรอกชื่อแล้วกด Bill &amp; Print อีกครั้ง</p>
        <input v-model="nameDraft" class="alert__in" maxlength="80" placeholder="ชื่อลูกค้า" autocomplete="off" @keydown.enter.prevent="saveName" />
      </template>
      <template #footer>
        <BaseButton variant="soft" @click="alertKind = ''">ปิด</BaseButton>
        <BaseButton v-if="alertKind === 'price'" variant="dark" :disabled="!canSetPrice" @click="gotoPrice">ไปกำหนดราคาโรงงาน</BaseButton>
        <BaseButton v-else variant="dark" @click="saveName">บันทึกชื่อลูกค้า</BaseButton>
      </template>
    </BaseModal>
  </aside>

  <!-- ย่อแผง: ปุ่มลอยติดขอบขวา (fixed) ไอคอนรายการ + จำนวนแถว — กดเพื่อเปิดแผงกลับ -->
  <Teleport to="body">
    <button v-if="collapsed" type="button" class="fab" aria-label="แสดงแผงรายการ" title="แสดงรายการ" @click="collapsed = false">
      <AppIcon name="list" :size="22" />
      <i v-if="cart.lines.length" class="fab__n">{{ cart.lines.length }}</i>
      <i v-if="holds.items.length" class="fab__h" :title="`บิลชะลอ ${holds.items.length} ใบ`">{{ holds.items.length }}</i>
    </button>
  </Teleport>
</template>

<style scoped>
.holdbtn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; padding: 0 12px; border-radius: var(--radius-md); border: 1px solid #fcd34d; background: var(--amber-50); color: var(--amber-700); font-size: 13px; font-weight: 700; }
.holdbtn:hover:not(:disabled) { background: #fef3c7; }
.holdbtn:disabled { opacity: .45; cursor: not-allowed; }
.resumed { display: flex; align-items: center; gap: 6px; margin: 10px 0 0; padding: 7px 10px; border-radius: var(--radius-md); background: var(--blue-50); border: 1px solid var(--blue-100); color: var(--blue-700); font-size: 12px; font-weight: 700; }
.resumed__a { flex: none; width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; font-style: normal; font-weight: 800; font-size: 14px; color: #fff; background: #7c3aed; }
.soak { flex-basis: 100%; grid-column: 1 / -1; margin: 2px 0 0; font-size: 11.5px; line-height: 1.6; color: #6d28d9; }
.soak--off { color: #b91c1c; font-weight: 700; }
.fab__h { position: absolute; left: -6px; top: -6px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; background: #f59e0b; color: #fff; font-style: normal; font-size: 11px; font-weight: 700; display: grid; place-items: center; }
.arcsub { display: block; font-size: 10px; color: #7c3aed; font-weight: 600; }
.arcsum dt, .arcsum dd { color: #6d28d9; }
.cmt { display: flex; flex-direction: column; gap: 4px; margin: 8px 0; padding: 8px 10px; border: 1px dashed var(--slate-200); border-radius: var(--radius-md); background: #fff; }
.cmt > span { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 700; color: var(--slate-800); } .cmt small { font-weight: 500; color: var(--slate-400); }
.cmt textarea { width: 100%; padding: 6px 9px; border: 1px solid var(--slate-200); border-radius: 9px; font: inherit; font-size: 13px; resize: vertical; }
.alert { font-size: 13px; line-height: 1.7; color: var(--slate-700); } .alert--sub { margin-top: 6px; color: #b45309; font-weight: 600; }
.alert__in { margin-top: 10px; width: 100%; height: 38px; padding: 0 12px; border: 1px solid var(--slate-200); border-radius: 10px; font: inherit; font-size: 14px; }
.panel { width: 384px; flex: none; padding: 17px; display: flex; flex-direction: column; background: var(--glass-strong); min-height: 0; }
.head { display: flex; align-items: center; justify-content: space-between; padding-bottom: 13px; border-bottom: 1px solid rgba(226, 232, 240, .6); }
.who { display: flex; gap: 10px; align-items: center; min-width: 0; }
.badge { width: 36px; height: 36px; flex: none; border-radius: var(--radius-md); background: var(--slate-100); color: var(--slate-500); display: grid; place-items: center; font-weight: 700; font-size: 12px; }
.badge--member { background: var(--blue-100); color: var(--blue-700); }
h2 { font-size: 13px; font-weight: 700; color: var(--slate-900); display: flex; align-items: center; gap: 6px; line-height: 1.5; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #10b981; display: inline-block; }
.who p { font-size: 11px; line-height: 1.5; color: var(--slate-500); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 240px; }
.toggle { flex: none; width: 28px; height: 28px; border-radius: var(--radius-sm); background: var(--slate-100); display: grid; place-items: center; color: var(--slate-600); }

.customer { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; margin: 12px 0 4px; padding: 10px 12px; border-radius: var(--radius-md); background: var(--slate-50); border: 1px solid var(--slate-100); font-size: 13px; line-height: 1.5; }
.customer__tag { font-size: 11px; font-weight: 700; padding: 1px 9px; border-radius: 9999px; background: var(--blue-100); color: var(--blue-700); }
.customer b { color: var(--slate-900); overflow-wrap: anywhere; }
.customer__name--warn { color: var(--amber-700) !important; font-weight: 600; }

.list-head { display: flex; align-items: center; gap: 8px; padding: 8px 0; }
.list-head h3 { font-size: 12px; font-weight: 700; color: var(--slate-700); line-height: 1.5; margin-right: auto; }
.list-head h3 span, .add__head h3 span { display: inline-block; min-width: 18px; padding: 0 5px; margin-left: 4px; border-radius: 9px; background: var(--blue-100); color: var(--blue-700); font-size: 11px; text-align: center; }
.clear { font-size: 11px; font-weight: 600; color: var(--slate-500); }
.clear:hover:not(:disabled) { color: #dc2626; }
.clear:disabled { opacity: .4; cursor: not-allowed; }
.edit { display: inline-flex; align-items: center; gap: 5px; padding: 4px 12px; border-radius: 9999px; font-size: 11px; font-weight: 700; color: var(--blue-700); background: var(--blue-50); border: 1px solid var(--blue-100); transition: background .15s, color .15s; }
.edit:hover { background: var(--blue-100); }
.edit.on { background: #dcfce7; border-color: #86efac; color: #15803d; }
.winput { width: 100%; min-width: 0; height: 28px; padding: 0 6px; text-align: right; font: inherit; font-weight: 700; color: var(--slate-900); background: #fff; border: 1px solid var(--slate-300); border-radius: 8px; outline: none; font-variant-numeric: tabular-nums; }
.winput:focus { border-color: var(--blue-600); box-shadow: 0 0 0 3px rgba(37, 99, 235, .15); }
.fab { position: fixed; right: 22px; top: 50%; transform: translateY(-50%); z-index: 30; width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; color: #fff; background: var(--blue-600); box-shadow: 0 8px 20px rgba(37, 99, 235, .35); transition: filter .15s, transform .15s; }
.fab:hover { filter: brightness(1.08); }
.fab:active { transform: translateY(-50%) scale(.96); }
.fab__n { position: absolute; top: -6px; left: -6px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; display: grid; place-items: center; font-style: normal; font-size: 11px; font-weight: 700; color: var(--blue-700); background: #fff; border: 1px solid var(--blue-100); box-shadow: 0 1px 3px rgba(15, 23, 42, .2); }

.pscroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; padding-right: 4px; margin-right: -4px; scrollbar-gutter: stable; } /* ส่วนกลางทั้งหมดเลื่อนด้วยลูกกลิ้งเมาส์ — ไม่ล้นจอ · หัวแผงกับปุ่มล่างตรึงอยู่ */
.tbl { flex: none; max-height: 260px; min-height: 90px; padding-right: 2px; }
.empty { text-align: center; color: var(--slate-400); font-size: 12px; line-height: 1.6; padding: 28px 12px; }
table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
thead th { position: sticky; top: 0; z-index: 1; padding: 7px 4px; background: var(--slate-100); color: var(--slate-600); font-size: 10.5px; font-weight: 700; line-height: 1.3; text-align: right; }
thead th:first-child { text-align: center; border-radius: 8px 0 0 8px; }
thead th:last-child { border-radius: 0 8px 8px 0; }
tbody td { padding: 7px 4px; text-align: right; color: var(--slate-800); font-weight: 600; border-bottom: 1px solid var(--slate-100); }
tbody td.c { text-align: center; color: var(--slate-500); }
.grp th { padding: 9px 4px 3px; text-align: left; font-size: 11.5px; font-weight: 700; color: var(--blue-700); background: none; position: static; }
.amt { color: var(--blue-600) !important; font-weight: 700 !important; }
.amt small { display: block; font-size: 10px; font-weight: 600; color: #15803d; }

.add { padding: 10px 0 4px; border-top: 1px solid rgba(226, 232, 240, .8); }
.add__head { display: flex; align-items: center; justify-content: space-between; }
.add__head h3 { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; line-height: 1.5; color: var(--slate-700); }
.add__btn { display: inline-flex; align-items: center; gap: 4px; padding: 5px 11px; border-radius: 9px; font-size: 11px; font-weight: 700; color: var(--blue-700); background: var(--blue-50); border: 1px solid var(--blue-100); transition: background .15s; }
.add__btn:hover:not(:disabled) { background: var(--blue-100); }
.add__btn:disabled { opacity: .5; cursor: not-allowed; }
.add__list { list-style: none; margin: 8px 0 0; padding: 0 2px 0 0; max-height: 108px; display: flex; flex-direction: column; gap: 5px; }
.arow { display: flex; align-items: stretch; background: #fff; border: 1px solid var(--slate-100); border-radius: 10px; overflow: hidden; }
.arow:hover { border-color: #bfdbfe; }
.arow__main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 7px 4px 7px 10px; text-align: left; font-size: 12px; line-height: 1.5; }
.arow__scope { flex: none; max-width: 46%; overflow: hidden; text-overflow: ellipsis; padding: 0 8px; border-radius: 6px; font-size: 11px; font-weight: 700; background: var(--blue-100); color: var(--blue-700); white-space: nowrap; }
.arow__scope--all { background: var(--slate-100); color: var(--slate-600); }
.arow__text { flex: 1; min-width: 0; color: var(--slate-600); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.arow__amt { flex: none; font-weight: 700; color: #15803d; }
.arow__del { flex: none; width: 28px; display: grid; place-items: center; color: var(--slate-400); }
.arow__del:hover { background: var(--red-50); color: #dc2626; }

.summary .garden dt { color: var(--amber-700); } .summary .minus { color: var(--amber-700); }
.hold { display: flex; align-items: center; gap: 6px; margin-top: 6px; }
.dry { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
.dry .hold__lbl small { font-weight: 500; color: var(--slate-400, #94a3b8); font-size: 10px; }
.dry button { padding: 4px 10px; border-radius: 9999px; border: 1px solid var(--slate-200); background: #fff; font-size: 11px; font-weight: 700; color: var(--slate-500); }
.dry button.on.dry--1, .dry button.on.dry--2 { background: #ecfdf5; border-color: #6ee7b7; color: #047857; }
.dry button.on.dry--3 { background: var(--blue-50); border-color: var(--blue-100); color: var(--blue-700); }
.dry button.on.dry--4, .dry button.on.dry--5 { background: #fffbeb; border-color: #fcd34d; color: #b45309; }
.dry button.on.dry--6 { background: #fef2f2; border-color: #f87171; color: #b91c1c; }
.dry button.on.por--1, .dry button.on.por--2 { background: #ecfdf5; border-color: #6ee7b7; color: #047857; }
.dry button.on.por--3 { background: var(--blue-50); border-color: var(--blue-100); color: var(--blue-700); }
.dry button.on.por--4, .dry button.on.por--5 { background: #fffbeb; border-color: #fcd34d; color: #b45309; }
.dry .step { min-width: 30px; padding: 3px 8px; font-size: 14px; } .dry .step:disabled { opacity: .35; } .dry .clr { font-size: 11px; } .dry .kv { min-width: 22px; text-align: center; font-size: 14px; color: var(--slate-900); }
.hold__lbl { margin-right: auto; font-size: 11px; font-weight: 700; color: var(--slate-600); }
.hold button { padding: 4px 12px; border-radius: 9999px; border: 1px solid var(--slate-200); background: #fff; font-size: 11px; font-weight: 700; color: var(--slate-500); }
.hold button.on { background: var(--blue-50); border-color: var(--blue-100); color: var(--blue-700); } .hold button.on.night { background: #f5f3ff; border-color: #c4b5fd; color: #6d28d9; }
.bd { margin-top: 6px; padding: 8px 10px; border-radius: var(--radius-md); background: var(--slate-50); border: 1px solid var(--slate-100); }
.bd h3 { font-size: 12px; font-weight: 700; color: var(--slate-700); line-height: 1.5; } .bd h3 small { font-weight: 500; font-size: 10px; color: var(--slate-400); margin-left: 4px; }
.bd__list { max-height: 150px; margin-top: 4px; display: flex; flex-direction: column; gap: 6px; }
.bd__grp { display: flex; flex-direction: column; gap: 1px; }
.bd__type { display: flex; justify-content: space-between; gap: 8px; padding: 2px 6px; border-radius: 6px; background: var(--blue-50); font-size: 11px; font-weight: 700; color: var(--blue-700); font-variant-numeric: tabular-nums; }
.bd__type--foam { background: var(--amber-50); color: var(--amber-700); } .bd__type b { font-size: 12px; color: inherit; }
.bd__row { display: grid; grid-template-columns: 1fr auto auto auto; gap: 0 8px; align-items: baseline; padding: 1px 6px; font-size: 11px; color: var(--slate-600); font-variant-numeric: tabular-nums; }
.bd__name { font-weight: 600; color: var(--slate-800); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .bd__name i { font-style: normal; font-weight: 500; color: var(--slate-400); }
.bd__n { color: var(--slate-400); } .bd__amt { min-width: 64px; text-align: right; font-weight: 700; color: var(--slate-900); }
.summary { margin: 0; padding-top: 8px; display: flex; flex-direction: column; gap: 4px; }
.summary div { display: flex; justify-content: space-between; align-items: baseline; font-size: 12px; line-height: 1.6; }
.summary dt { color: var(--slate-500); }
.summary dd { margin: 0; font-weight: 600; color: var(--slate-800); }
.summary .plus { color: #15803d; }
.summary .total { border-top: 1px dashed var(--slate-200); padding-top: 6px; margin-top: 2px; }
.summary .total dt { font-size: 14px; font-weight: 700; color: var(--slate-900); }
.summary .total dd { font-size: 20px; font-weight: 700; color: var(--blue-600); }
.actions { display: grid; grid-template-columns: auto 1fr 1.5fr; gap: 8px; padding-top: 12px; }
.backbill { display: flex; align-items: center; gap: 6px; margin: 0 0 8px; padding: 6px 12px; border-radius: var(--radius-md); background: var(--amber-50); border: 1px solid #fcd34d; font-size: 12px; font-weight: 600; color: var(--amber-700); } .backbill b { color: var(--amber-700); font-weight: 800; }
</style>
