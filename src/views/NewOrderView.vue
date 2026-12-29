<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import ProductCard from '@/components/ProductCard.vue'
import OrderPanel from '@/components/OrderPanel.vue'
import FactoryStrip from '@/components/FactoryStrip.vue'
import BaseButton from '@/components/BaseButton.vue'
import BaseModal from '@/components/BaseModal.vue'
import PriceBoardModal from '@/components/PriceBoardModal.vue'
import GradeEntryModal from '@/components/GradeEntryModal.vue'
import ContainerSettingsModal from '@/components/ContainerSettingsModal.vue'
import LumpImage from '@/components/LumpImage.vue'
import { usePriceBoardStore } from '@/stores/priceBoard'
import { useAuthStore } from '@/stores/auth'
import { useCartStore } from '@/stores/cart'
import { useOrderStore } from '@/stores/orders'
import ArcPanel from '@/components/ArcPanel.vue'
import { useCustomerDisplayPublisher } from '@/composables/useCustomerDisplayPublisher'
import { useArcStore } from '@/stores/arc'
import { useFactoryDayStore } from '@/stores/factoryDay'
import { useSearchStore } from '@/stores/search'
import { useProfitFilterStore } from '@/stores/profitFilter'
import { useSettingsStore } from '@/stores/settings'
import { useToast } from '@/composables/useToast'
import { getErrorMessage } from '@/services/http'
import { addDays, formatThaiDate } from '@/utils/dates'
import { formatNumber, normalizeSearch, toNumber } from '@/utils/format'

const board = usePriceBoardStore()
const auth = useAuthStore()
const cart = useCartStore()
const arcStore = useArcStore()
const factoryDay = useFactoryDayStore()
// panel ใหญ่ "ข้อมูลบิล" ย่อ/ขยายได้ (จำสถานะไว้ในเครื่อง)
const CTL_KEY = 'neworder.ctl.open'
const ctlOpen = ref((() => { try { return localStorage.getItem(CTL_KEY) !== '0' } catch { return true } })())
watch(ctlOpen, (v) => { try { localStorage.setItem(CTL_KEY, v ? '1' : '0') } catch { /* ไม่เป็นไร */ } })
const ctlCustomer = computed(() => (cart.customerType === 'member' ? cart.member?.name : cart.cleanName) || '')
useCustomerDisplayPublisher() // ส่งข้อมูล panel ขวาไปจอลูกค้า (ถ้าเปิดไว้)
function openCustomerDisplay() {
  const href = router.resolve({ name: 'customer-display' }).href
  window.open(href, 'pos-customer-display', 'popup=yes,width=1280,height=800')
}
arcStore.ensure()
const orders = useOrderStore()
const settings = useSettingsStore()
const find = useSearchStore()
const pf = useProfitFilterStore()
const toast = useToast()
const router = useRouter()
const route = useRoute()

const canManage = computed(() => auth.can('price.manage')) // ตั้งราคา / sync / discard

const priceOpen = ref(false) // popup: ตั้ง/แก้ราคารับซื้อวันนี้ (ปุ่ม New)
const pickOpen = ref(false) // popup: เลือกภาชนะ (คลิกการ์ดสินค้า)
const settingsOpen = ref(false) // popup: ตั้งค่าน้ำหนักภาชนะ (ปุ่มฟันเฟือง)
const selected = ref(null)

onMounted(() => {
  // เปิดมาจากหน้ารายการออเดอร์ (ปุ่ม "ทำบิลย้อนหลัง") พร้อม ?date=YYYY-MM-DD → เริ่มที่วันนั้นเลย
  const q = typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date) ? route.query.date : ''
  if (q) board.selectedDate = q < board.todayStr ? q : ''
  board.start() // โหลดราคาของวันที่เลือก (ค่าเริ่มต้น = วันนี้) + เฝ้าเที่ยงคืน (รีเซ็ตอัตโนมัติ)
  settings.load() // น้ำหนักภาชนะที่ตั้งไว้ (JSON)
  if (q) router.replace({ name: 'new-order' }) // เอา ?date= ออกจาก URL (กัน refresh แล้วย้อนซ้ำ)
})
onBeforeUnmount(() => {
  board.stop()
  board.resetDate() // ออกจากหน้า = กลับโหมดวันนี้
  find.clearGrade() // ช่องค้นหาด้านบนใช้ค้นเกรดเฉพาะหน้านี้
})

// ---- ทำบิลย้อนหลัง: เลือกวันที่ลงบิล (ใช้ราคาและลงวันที่ของวันนั้น) ----
const dayWord = computed(() => (board.isBackdated ? `ของวันที่ ${formatThaiDate(board.date)}` : 'ของวันนี้'))
const dateConfirmOpen = ref(false)
const pendingDate = ref('')
const minDate = computed(() => addDays(board.todayStr, -366))
function onPickDate(e) {
  const v = e.target.value
  e.target.value = board.selectedDate || board.todayStr // กลับเป็นค่าเดิมไว้ก่อน (เปลี่ยนจริงเมื่อ board โหลดแล้ว)
  if (!v || v === (board.selectedDate || board.todayStr)) return
  changeDate(v > board.todayStr ? board.todayStr : v)
}
function changeDate(v) {
  if (cart.lines.length) { pendingDate.value = v; dateConfirmOpen.value = true; return }
  applyDate(v)
}
function applyDate(v) {
  dateConfirmOpen.value = false
  closeSelect()
  cart.clear()
  board.setDate(v)
}

// ---- ช่องค้นหาด้านบน: กรองรายการเกรด (ชื่อ / รหัสเกรด / ราคา) ----
const query = computed(() => normalizeSearch(find.gradeQuery))
// การ์ดแยกกลุ่มตามประเภทสินค้า (ยางก้อนถ้วย / ขี้ฟอง) — แต่ละกลุ่มมีหัวข้อกำกับ
const groups = computed(() => {
  const labels = new Map((board.productTypes ?? []).map((t) => [t.code, t.label]))
  const order = [...labels.keys()]
  const by = new Map()
  for (const p of products.value) {
    const code = p.productType ?? 'CUP_LUMP'
    if (!by.has(code)) by.set(code, [])
    by.get(code).push(p)
  }
  return [...by.entries()].sort((a, b) => (order.indexOf(a[0]) + 99) % 99 - (order.indexOf(b[0]) + 99) % 99).map(([code, items]) => ({ code, label: labels.get(code) ?? 'ยางก้อนถ้วย', total: items.length, items: code === 'FOAM' || !profitOn.value ? items : items.filter((p) => pf.gradeProfit(p.price)?.ok) }))
})
// เลือกลูกค้าแล้ว → ยางก้อนถ้วยแสดงเฉพาะราคาที่กำไร ≥ เกณฑ์ขั้นต่ำ (ค่าประมาณ DRC) (ปิดได้ด้วยปุ่ม "แสดงทั้งหมด" · โหมดเลือกเพื่อ discard แสดงครบเสมอ)
// arc: ป้ายบนการ์ดเกรด (ราคาจริงหลังหัก · แนะนำ · เกินเพดาน) จากการประมาณการล่าสุด
const arcRows = computed(() => new Map((cart.arcEst?.estimate?.rows ?? []).map((r) => [r.id, r])))
const arcTag = (p) => { const r = cart.arcOn && arcStore.active ? arcRows.value.get(p.id) : null; return r ? { eff: r.eff, rec: r.recommended, over: r.over } : null }
const profitOn = computed(() => pf.filtering && !selecting.value)
const products = computed(() => {
  const q = query.value
  if (!q) return board.products
  return board.products.filter((p) => normalizeSearch(`${p.name} ${p.grade} ${formatNumber(p.price)} ${p.price}`).includes(q))
})

// ---- เที่ยงคืน: ราคาเก่าใช้ไม่ได้แล้ว ล้างรายการที่ค้างอยู่ในตะกร้า ----
watch(() => board.dayChanges, () => {
  closeSelect()
  if (cart.lines.length) {
    cart.clear()
    toast.info('ขึ้นวันใหม่แล้ว ราคาถูกรีเซ็ต รายการที่ค้างในตะกร้าถูกล้าง')
  } else {
    toast.info('ขึ้นวันใหม่แล้ว ยังไม่มีข้อมูลของวันนี้')
  }
})
// ตะกร้าที่ค้างสินค้าซึ่งไม่อยู่ในราคาวันนี้ (ถูก discard / ไม่ใช่ของวันนี้) -> เอาออก
watch(() => board.items, (items) => {
  if (!board.loaded || !board.exists) return // no board at all = a new day: the midnight watcher above handles the cart
  const ids = new Set(items.map((i) => i.id))
  const stale = cart.lines.filter((l) => !ids.has(l.productId))
  if (stale.length) {
    stale.forEach((l) => cart.removeLine(l.uid))
    toast.info(`นำ ${stale.length} รายการที่ไม่มีในราคาวันนี้ออกจากตะกร้าแล้ว`)
  }
})
// ไม่แสดงข้อความ error ในพื้นที่รายการ — แจ้งด้วย toast ครั้งเดียวตอนมีปัญหา
watch(() => board.error, (m) => m && toast.error(m))

// ---- sync: เมื่อวาน (ถ้าเมื่อวานร้านหยุด = วันเปิดทำการล่าสุด) ใช้ได้เมื่อยังไม่มีข้อมูลวันนี้ หรือ discard ทิ้งทั้งหมดแล้ว ----
const syncLabel = computed(() =>
  !board.syncSource || board.syncSource.isYesterday ? (board.isBackdated ? 'sync ข้อมูลวันก่อนหน้า' : 'sync ข้อมูลเมื่อวาน') : `sync ข้อมูลล่าสุด (${formatThaiDate(board.syncSource.date)})`,
)
async function doSync() {
  try {
    await board.syncYesterday()
    toast.success(`sync ข้อมูลของ ${formatThaiDate(board.board?.copiedFrom)} แล้ว`)
  } catch (e) {
    toast.error(getErrorMessage(e, 'sync ไม่สำเร็จ'))
    board.load({ silent: true })
  }
}

// ---- เลือกรายการเพื่อ discard ----
const selecting = ref(false)
const picked = ref(new Set())
const confirmOpen = ref(false)
const discarding = ref(false)
function startSelect() { picked.value = new Set(); selecting.value = true }
function closeSelect() { selecting.value = false; picked.value = new Set(); confirmOpen.value = false }
function toggleAll() {
  // เลือก/ล้าง เฉพาะรายการที่มองเห็นอยู่ (ถ้ากำลังค้นหาอยู่ จะไม่ discard รายการที่ถูกซ่อน)
  const ids = products.value.map((i) => i.id)
  const all = ids.length > 0 && ids.every((id) => picked.value.has(id))
  const next = new Set(picked.value)
  ids.forEach((id) => (all ? next.delete(id) : next.add(id)))
  picked.value = next
}
const allPicked = computed(() => products.value.length > 0 && products.value.every((i) => picked.value.has(i.id)))
async function doDiscard() {
  discarding.value = true
  try {
    const n = picked.value.size
    await board.discard([...picked.value])
    toast.success(`discard ${n} รายการแล้ว`)
    closeSelect()
  } catch (e) {
    toast.error(getErrorMessage(e, 'discard ไม่สำเร็จ'))
  } finally {
    discarding.value = false
  }
}

function onCard(product) {
  if (selecting.value) {
    const next = new Set(picked.value)
    next.has(product.id) ? next.delete(product.id) : next.add(product.id)
    picked.value = next
    return
  }
  selected.value = product
  pickOpen.value = true
}
function openDrafts() {
  orders.statusFilter = 'draft'
  router.push({ name: 'orders' })
}
</script>

<template>
  <section class="center glass">
    <!-- ส่วนที่ 1 -->
    <header class="title">
      <div class="title__main">
        <div class="title__row">
          <h1>รับออเดอร์ใหม่</h1>
          <span class="live">Live</span>
        </div>
        <p class="crumbs">Dashboard <i>•</i> <b>รับออเดอร์ใหม่</b></p>
        <!-- panel ใหญ่: ปุ่มวันที่/เมนู + ราคาโรงงาน/ลูกค้า + การ์ดสรุป + arc — ย่อ/ขยายได้ (จำค่าไว้ในเครื่อง) -->
        <div class="ctl">
          <button type="button" class="ctl__tg" :aria-expanded="ctlOpen" aria-label="ย่อ/ขยายข้อมูลบิล" @click="ctlOpen = !ctlOpen">
            <AppIcon :name="ctlOpen ? 'chevron-down' : 'chevron-right'" :size="15" /><b>ข้อมูลบิล</b>
          </button>
          <span v-if="!ctlOpen" class="ctl__sum">
            <span>วันที่ลงบิล <b>{{ formatThaiDate(board.selectedDate || board.todayStr) }}</b></span>
            <span :class="{ 'ctl__warn': factoryDay.loaded && factoryDay.price == null }">ราคาโรงงาน <b>{{ factoryDay.price == null ? 'ยังไม่ตั้ง' : formatNumber(factoryDay.price) }}</b></span>
            <span v-if="ctlCustomer">ลูกค้า <b>{{ ctlCustomer }}</b><template v-if="pf.est?.drcPct != null"> · DRC <b>{{ formatNumber(pf.est.drcPct) }}%</b></template></span>
            <span v-if="cart.arcOn && arcStore.active && cart.arcEst">arc: ราคาจริง <b>{{ formatNumber(toNumber(cart.arcTarget)) }}</b> · หัก <b>{{ formatNumber(cart.arcEst.estimate.deductPerBasket) }}</b> กก./ตะกร้า · แจ้ง <b>{{ formatNumber(cart.arcEst.estimate.needed) }}</b></span>
          </span>
        </div>
        <div v-show="ctlOpen" class="ctl__body">
        <div class="quick">
          <label class="billdate" :class="{ 'billdate--past': board.isBackdated }" title="วันที่ลงบิล — เลือกวันที่ผ่านมาแล้วเพื่อทำบิลย้อนหลัง">
            <span>วันที่ลงบิล</span>
            <input type="date" :value="board.selectedDate || board.todayStr" :max="board.todayStr" :min="minDate" aria-label="วันที่ลงบิล" @change="onPickDate" />
          </label>
          <button v-if="board.isBackdated" type="button" class="backtoday" @click="changeDate(board.todayStr)">กลับเป็นวันนี้</button>
          <BaseButton size="sm" :disabled="!canManage || undefined" :title="canManage ? undefined : 'ต้องมีสิทธิ์ตั้งราคา (ผู้จัดการ/ผู้ดูแลระบบ)'" @click="priceOpen = true"><AppIcon name="plus" :size="14" /> New</BaseButton>
          <BaseButton variant="outline" size="sm" title="เปิดหน้าต่างจอลูกค้า แล้วลากไปจอที่ 2" @click="openCustomerDisplay"><AppIcon name="eye" :size="14" /> จอลูกค้า</BaseButton>
        </div>
        <!-- ราคาโรงงานของวัน (กำหนดเอง) + แผงคาดการณ์กำไรก่อนกด Bill & Print -->
        <FactoryStrip />
        <ArcPanel />
        </div>
      </div>
      <!-- ปุ่มฟันเฟือง: ตั้งค่าน้ำหนักภาชนะ (ตัวเลขที่ใช้หักในส่วนที่ 4) -->
      <button type="button" class="gear" title="ตั้งค่าน้ำหนักภาชนะ" aria-label="ตั้งค่าน้ำหนักภาชนะ" @click="settingsOpen = true"><AppIcon name="gear" :size="20" /></button>
    </header>

    <!-- แถบข้อมูลราคาของวันนี้ + เลือกเพื่อ discard (แสดงเมื่อมีข้อมูลของวันนี้แล้ว) -->
    <div v-if="board.exists" class="bar">
      <span class="bar__date">ราคารับซื้อ ประจำวันที่ <b>{{ formatThaiDate(board.date) }}</b></span>
      <span v-if="board.isBackdated" class="bar__back" role="status"><AppIcon name="clock" :size="12" /> ทำบิลย้อนหลัง — บิลที่ออกจะลงเป็นวันที่นี้</span>
      <span v-if="board.board?.copiedFrom" class="bar__sync"><AppIcon name="sync" :size="12" /> sync จาก {{ formatThaiDate(board.board.copiedFrom) }}</span>
      <span v-if="board.missingGrades.length" class="bar__warn" role="status">ยังไม่มีราคาเกรด {{ board.missingGrades.join(', ') }}{{ canManage ? ' — กดปุ่ม New เพื่อตั้งราคา' : ' — แจ้งผู้จัดการให้ตั้งราคา' }}</span>
      <span class="bar__grow" />
      <template v-if="canManage && board.items.length">
        <template v-if="!selecting">
          <BaseButton variant="outline" size="sm" @click="startSelect"><AppIcon name="check" :size="14" /> เลือกเพื่อ discard</BaseButton>
        </template>
        <template v-else>
          <span class="bar__count" aria-live="polite">เลือกแล้ว {{ picked.size }} / {{ board.items.length }}</span>
          <BaseButton variant="soft" size="sm" @click="toggleAll">{{ allPicked ? 'ล้างที่เลือก' : find.gradeQuery ? 'เลือกที่แสดงอยู่' : 'เลือกทั้งหมด' }}</BaseButton>
          <button type="button" class="danger" :disabled="!picked.size" @click="confirmOpen = true"><AppIcon name="trash" :size="14" /> Discard ({{ picked.size }})</button>
          <BaseButton variant="soft" size="sm" @click="closeSelect">ยกเลิก</BaseButton>
        </template>
      </template>
    </div>

    <!-- ส่วนที่ 3 -->
    <div class="grid scroll-y">
      <p v-if="!board.loaded" class="state">กำลังโหลดรายการ…</p>

      <!-- ยังไม่มีข้อมูลของวันนี้ (รวมถึงหลังเที่ยงคืน) -->
      <div v-else-if="!board.exists" class="empty">
        <span class="empty__img"><LumpImage /></span>
        <h2>ยังไม่มีข้อมูล{{ dayWord }}</h2>
        <p class="empty__or">หรือ</p>
        <button type="button" class="syncbtn" :disabled="!canManage || !board.canSync || board.busy" @click="doSync">
          <AppIcon name="sync" :size="16" :class="{ spin: board.busy }" /> {{ syncLabel }}
        </button>
        <small v-if="!canManage" class="empty__note">ต้องให้ผู้จัดการหรือผู้ดูแลระบบเป็นผู้ตั้งราคาประจำวัน</small>
        <small v-else-if="!board.canSync" class="empty__note">ไม่มีข้อมูลย้อนหลังให้ sync — กดปุ่ม New เพื่อตั้งราคา{{ dayWord }}</small>
        <small v-else-if="!board.syncSource.isYesterday" class="empty__note">{{ board.isBackdated ? 'วันก่อนหน้า' : 'เมื่อวาน' }}ร้านหยุด จะ sync จากวันเปิดทำการล่าสุด ({{ formatThaiDate(board.syncSource.date) }})</small>
      </div>

      <!-- มีกลุ่มของวันที่เลือก แต่ถูก discard จนหมด: sync ใหม่ได้ -->
      <div v-else-if="!board.items.length" class="empty">
        <span class="empty__img"><LumpImage /></span>
        <h2>ไม่มีรายการเหลืออยู่</h2>
        <p class="empty__note">รายการ{{ dayWord }}ถูก discard ทั้งหมดแล้ว กดปุ่ม New เพื่อตั้งราคาใหม่</p>
        <template v-if="board.canSync">
          <p class="empty__or">หรือ</p>
          <button type="button" class="syncbtn" :disabled="!canManage || board.busy" @click="doSync">
            <AppIcon name="sync" :size="16" :class="{ spin: board.busy }" /> {{ syncLabel }}
          </button>
          <small v-if="!canManage" class="empty__note">ต้องให้ผู้จัดการหรือผู้ดูแลระบบเป็นผู้ sync</small>
          <small v-else-if="!board.syncSource.isYesterday" class="empty__note">เมื่อวานร้านหยุด จะ sync จากวันเปิดทำการล่าสุด ({{ formatThaiDate(board.syncSource.date) }})</small>
        </template>
      </div>

      <p v-else-if="!products.length" class="state">ไม่พบเกรดที่ตรงกับ “{{ find.gradeQuery }}” <button type="button" @click="find.clearGrade()">ล้างคำค้นหา</button></p>

      <template v-else>
        <template v-for="grp in groups" :key="grp.code">
          <h2 class="grp">{{ grp.label }} <small>{{ new Set(grp.items.map((x) => x.grade)).size }} เกรด · {{ grp.items.length }} ราคา<template v-if="grp.items.length !== grp.total"> (จากทั้งหมด {{ grp.total }})</template></small></h2>
          <!-- สรุปกำไรของลูกค้าที่เลือก (เฉพาะยางก้อนถ้วย) -->
          <div v-if="grp.code !== 'FOAM' && !selecting && pf.customerReady" class="gprofit" :class="{ 'gprofit--warn': !pf.active }" role="status">
            <template v-if="pf.price == null"><b>กำหนดราคาโรงงานของวันนี้ก่อน</b> จึงจะคิดกำไรรายเกรดและกรองราคาที่ได้กำไรให้ได้</template>
            <template v-else-if="pf.drc == null">กำลังคำนวณ DRC% ของลูกค้า…</template>
            <template v-else>
              <span>ราคาโรงงาน <b>{{ formatNumber(pf.price) }}</b> × DRC <b>{{ formatNumber(pf.drc) }}%</b> = รับคืนได้ <b>{{ formatNumber((pf.price * pf.drc) / 100) }}</b> บาท/กก.</span>
              <span>{{ profitOn ? (pf.maxBuyPrice != null ? `แสดงเฉพาะเกรดที่ผ่านเกณฑ์รายคน (ราคา ≤ ${formatNumber(pf.maxBuyPrice)} บาท/กก.) · ${grp.items.length}/${grp.total}` : `แสดงเฉพาะราคาที่กำไร ≥ ${formatNumber(pf.MIN)} บาท/กก. ตามค่าประมาณ DRC · ${grp.items.length}/${grp.total}`) : `แสดงทุกเกรด (สีแดง = กำไรต่ำกว่า ${formatNumber(pf.MIN)} บาท/กก. หรือขาดทุน)` }}</span>
              <span v-if="!pf.ownHistory" class="gprofit__warn">ลูกค้ารายนี้ยังไม่มีประวัติ DRC ของตัวเอง — คิดจากค่าเฉลี่ยร้าน</span>
              <span class="gprofit__kg">กำไรสุทธิคิดจาก {{ pf.kgBasis.kg == null ? '— (ยังไม่มีน้ำหนัก)' : `${formatNumber(pf.kgBasis.kg)} กก. ${pf.kgBasis.from === 'cart' ? 'ในตะกร้า' : '(เฉลี่ยต่อบิลของลูกค้า)'}` }}</span>
              <button type="button" class="gprofit__btn" @click="pf.showAll = !pf.showAll">{{ pf.showAll ? 'กรองเฉพาะที่ได้กำไร' : 'แสดงทั้งหมด' }}</button>
            </template>
          </div>
          <p v-if="profitOn && grp.code !== 'FOAM' && !grp.items.length" class="gprofit gprofit--warn gprofit--empty">ไม่มีเกรดที่กำไรถึงเกณฑ์ขั้นต่ำสำหรับลูกค้ารายนี้ที่ราคาโรงงานวันนี้ — ลองปรับราคาโรงงาน หรือกด “แสดงทั้งหมด”</p>
          <ProductCard v-for="p in grp.items" :key="p.id" :product="p" :selectable="selecting" :selected="picked.has(p.id)" :profit="grp.code !== 'FOAM' && !selecting ? pf.gradeProfit(p.price) : null" :arc="grp.code !== 'FOAM' ? arcTag(p) : null" @select="onCard" />
        </template>
      </template>
    </div>
  </section>

  <!-- ส่วนที่ 4 -->
  <OrderPanel />

  <PriceBoardModal v-model="priceOpen" />
  <ContainerSettingsModal v-model="settingsOpen" />
  <GradeEntryModal v-model="pickOpen" :product="selected" />

  <BaseModal v-model="dateConfirmOpen" title="เปลี่ยนวันที่ลงบิล" width="420px">
    <p class="confirm">เปลี่ยนไปลงบิลวันที่ <b>{{ formatThaiDate(pendingDate) }}</b> — ราคาจะเปลี่ยนเป็นของวันนั้น จึงต้องล้างรายการที่ค้างอยู่ในตะกร้า ({{ cart.lines.length }} แถว) ต้องการดำเนินการต่อไหม?</p>
    <template #footer>
      <BaseButton variant="soft" @click="dateConfirmOpen = false">ไม่เปลี่ยน</BaseButton>
      <BaseButton variant="dark" @click="applyDate(pendingDate)">ล้างตะกร้าและเปลี่ยนวัน</BaseButton>
    </template>
  </BaseModal>

  <BaseModal v-model="confirmOpen" title="Discard รายการที่เลือก" width="420px">
    <p class="confirm">ต้องการ discard <b>{{ picked.size }}</b> รายการออกจากราคา{{ dayWord }}ใช่ไหม? รายการที่ discard จะไม่แสดงและใช้รับซื้อ{{ board.isBackdated ? 'ในวันนั้น' : 'ในวันนี้' }}ไม่ได้ (กลับมาได้โดยกรอกราคาใหม่ด้วยปุ่ม New)</p>
    <template #footer>
      <BaseButton variant="soft" @click="confirmOpen = false">ยกเลิก</BaseButton>
      <BaseButton variant="dark" :loading="discarding" @click="doDiscard">Discard</BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
.ctl { display: flex; align-items: center; gap: 12px; min-width: 0; margin-top: 2px; } .ctl__tg { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px 3px 6px; border-radius: 9999px; background: var(--slate-50); border: 1px solid var(--slate-200); color: var(--slate-700); font-size: 12.5px; flex: none; } .ctl__tg:hover { background: var(--blue-50); color: var(--blue-700); }
.ctl__sum { display: flex; flex-wrap: wrap; gap: 2px 16px; font-size: 12.5px; color: var(--slate-600); min-width: 0; } .ctl__sum b { color: var(--slate-900); } .ctl__warn, .ctl__warn b { color: var(--amber-700); }
.ctl__body { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.gprofit { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; padding: 8px 14px; border-radius: var(--radius-md); background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; font-size: 12px; line-height: 1.5; }
.gprofit b { font-weight: 800; font-variant-numeric: tabular-nums; } .gprofit--warn { background: var(--amber-50); border-color: #fcd34d; color: #92400e; } .gprofit--empty { margin: 0; }
.gprofit__warn { color: #b45309; font-weight: 600; } .gprofit__kg { color: var(--slate-600); } .gprofit__btn { margin-left: auto; padding: 4px 12px; border-radius: 9px; background: #fff; border: 1px solid currentColor; font-size: 12px; font-weight: 700; color: inherit; }
/* จอเตี้ย (โน้ตบุ๊ก/แท็บเล็ต): ถ้าข้อมูลบิล + arc สูงเกินจอ ให้เลื่อนทั้งคอลัมน์ได้ ไม่ตัดตกขอบ · การ์ดเกรดยังมีพื้นที่อย่างน้อย 260px */
.center { flex: 1; min-width: 0; min-height: 0; padding: 21px; display: flex; flex-direction: column; overflow-y: auto; }
.center > .title, .center > .bar { flex: none; }
.title { padding-bottom: 17px; border-bottom: 1px solid rgba(226, 232, 240, .6); display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.title__main { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.gear { flex: none; width: 42px; height: 42px; border-radius: 14px; display: grid; place-items: center; color: var(--slate-600); background: var(--glass-strong); border: 1px solid rgba(226, 232, 240, .9); box-shadow: 0 1px 2px rgba(0, 0, 0, .05); transition: color .15s, border-color .15s, transform .3s; }
.gear:hover { color: var(--blue-600); border-color: #93c5fd; transform: rotate(45deg); }
@media (prefers-reduced-motion: reduce) { .gear:hover { transform: none; } }
.title__row { display: flex; align-items: center; gap: 8px; }
h1 { font-size: 20px; font-weight: 700; letter-spacing: -.2px; color: var(--slate-900); line-height: 1.5; }
.live { background: var(--green-100); color: var(--green-700); font-size: 10px; font-weight: 600; padding: 2px 8px; border-radius: 9999px; }
.crumbs { font-size: 12px; color: var(--slate-400); margin-top: -10px; }
.crumbs i { font-style: normal; margin: 0 4px; }
.crumbs b { color: var(--blue-600); font-weight: 500; }
.quick { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.billdate { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 10px; border-radius: var(--radius-md); background: #fff; border: 1px solid var(--slate-200); font-size: 12px; font-weight: 600; color: var(--slate-600); }
.billdate input { height: 24px; border: 0; background: transparent; font: inherit; font-size: 12px; color: var(--slate-800); }
.billdate input:focus { outline: none; }
.billdate--past { background: var(--amber-50); border-color: #fcd34d; color: var(--amber-700); }
.billdate--past input { color: var(--amber-700); font-weight: 700; }
.backtoday { height: 32px; padding: 0 12px; border-radius: var(--radius-md); font-size: 12px; font-weight: 600; color: var(--blue-700); background: var(--blue-50); border: 1px solid var(--blue-100); }
.backtoday:hover { background: var(--blue-100); }
.bar__back { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border-radius: 9999px; background: var(--amber-50); color: var(--amber-700); font-weight: 700; border: 1px solid #fcd34d; }

.grid { flex: 1 0 260px; min-height: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(184px, 1fr)); gap: 14px; align-content: start; padding: 16px 4px 16px 0; }
.grp { grid-column: 1 / -1; display: flex; align-items: baseline; gap: 8px; margin-top: 6px; padding-bottom: 6px; border-bottom: 1px solid var(--slate-200); font-size: 14px; font-weight: 800; color: var(--slate-800); }
.grp:first-child { margin-top: 0; }
.grp small { font-size: 11px; font-weight: 500; color: var(--slate-400); }
.state { grid-column: 1 / -1; text-align: center; color: var(--slate-500); font-size: 13px; padding: 48px 0; }
.state--error { color: #dc2626; }
.state button { color: var(--blue-600); font-weight: 600; margin-left: 8px; }
.empty { grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; padding: 48px 16px; }
.empty__img { width: 150px; height: 112px; }
.empty h2 { font-size: 16px; font-weight: 700; line-height: 1.5; color: var(--slate-800); }
.empty p { max-width: 340px; font-size: 13px; line-height: 1.6; color: var(--slate-500); margin-bottom: 6px; }


.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 12px 0 0; font-size: 12px; color: var(--slate-500); }
.bar b { color: var(--slate-800); font-weight: 600; }
.bar__sync { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border-radius: 9999px; background: var(--blue-50); color: var(--blue-700); font-weight: 600; }
.bar__warn { padding: 2px 9px; border-radius: 9999px; background: var(--amber-50); color: var(--amber-700); font-weight: 600; }
.bar__grow { flex: 1; }
.bar__count { font-weight: 600; color: var(--slate-700); }
.danger { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: var(--radius-md); background: #dc2626; color: #fff; font-size: 12px; font-weight: 600; }
.danger:hover:not(:disabled) { background: #b91c1c; }
.danger:disabled { opacity: .45; cursor: not-allowed; }
.confirm { font-size: 13px; line-height: 1.7; color: var(--slate-700); }

.empty__or { margin: 0; font-size: 13px; color: var(--slate-400); }
.empty__note { max-width: 360px; font-size: 12px; line-height: 1.6; color: var(--slate-500); }
.syncbtn { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 18px; border-radius: var(--radius-md); background: var(--blue-50); border: 1px solid var(--blue-100); color: var(--blue-700); font-size: 13px; font-weight: 600; transition: background .15s, border-color .15s; }
.syncbtn:hover:not(:disabled) { background: var(--blue-100); border-color: #93c5fd; }
.syncbtn:disabled { opacity: .5; cursor: not-allowed; }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
@media (max-height: 860px) {
  .center { padding: 12px 16px; }
  .center .title { padding-bottom: 10px; }
  .center .crumbs { display: none; }
  .center .ctl__body { gap: 8px; }
}
</style>
