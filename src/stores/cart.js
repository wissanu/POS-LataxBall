import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { orderService } from '@/services/orderService'
import { useMemberStore } from './members'
import { useSettingsStore } from './settings'
import { toNumber, round2 } from '@/utils/format'
import { calcLot } from '@/utils/arc-calc'
import { useArcStore } from './arc'

let lineSeq = 0
let additionSeq = 0

/**
 * ตะกร้ารายการรับซื้อ (แผงขวา — แสดงผลเป็นข้อความอย่างเดียว; กรอก/แก้ไขที่หน้าต่างเกรด GradeEntryModal)
 *  - 1 บรรทัด = การชั่ง 1 ครั้ง · แถวของเกรดเดียวกันและภาชนะเดียวกันอยู่ติดกันเสมอ
 *  - น้ำหนักสุทธิ = น้ำหนักที่ชั่งได้ (น้ำหนักสินค้า) − น้ำหนักภาชนะ (อ่านจากการตั้งค่า settings เสมอ)
 *  - ยอดบรรทัด = น้ำหนักสุทธิ × ราคา (บาท/กก.)
 *
 *  เพิ่มราคา (ร้านรับซื้อ = จ่ายลูกค้าเพิ่ม ไม่ใช่ส่วนลด): มีได้หลายรายการต่อลูกค้า 1 คน
 *    scope = 'all' (ทุกตะกร้า) | uid ของบรรทัด (เฉพาะบรรทัดนั้น)
 *    mode  = 'perKg' (เพิ่มบาท/กก. × น้ำหนักสุทธิ) | 'amount' (เพิ่มเป็นเงินคงที่)
 *  ยอดสุทธิ = ยอดรวม + เพิ่มราคา
 */
export const useCartStore = defineStore('cart', () => {
  const members = useMemberStore()
  const settings = useSettingsStore()
  const arcStore = useArcStore()

  const lines = ref([]) // { uid, productId, name, productType, pricePerKg, containerId, containerLabel, gross }
  const customerType = ref('general') // 'member' | 'general' | 'garden' (สวน: จ่ายลูกจ้างตาม sharePct% ของผลผลิต)
  const holdStatus = ref('SAME_DAY') // สถานะยาง: SAME_DAY = ขายต่อวัน · OVERNIGHT = ค้างคืน (เปลี่ยนภายหลังได้ที่เมนู "ยางรอขาย")
  const dryness = ref(null) // ระดับความแห้ง/ความหมาดของยางใบนี้ (ไม่บังคับ): 1 แห้งมาก · 2 แห้ง · 3 ปกติ · 4 อมน้ำ · 5 อมน้ำมาก — ใช้คำนวณ DRC% รายลูกค้าเท่านั้น
  const porosity = ref(null) // ความพรุน (ไม่บังคับ): 1 น้อยมาก · 2 น้อย · 3 ปานกลาง · 4 มาก · 5 มากที่สุด
  const knifeCount = ref(null) // จำนวนมีดที่กรีดต่อก้อน/ต่อต้น ที่ยางใบนี้มาจาก (ไม่บังคับ 1-20)
  const sharePct = ref('50') // ส่วนแบ่งลูกจ้างสวน (% ของผลผลิต) — ค่าเริ่มต้น 50 ปรับได้ต่อใบ
  const sharePctValid = computed(() => { const n = toNumber(sharePct.value); return n > 0 && n <= 100 })
  const memberId = ref(null)
  const customerName = ref('') // ชื่อลูกค้า (เฉพาะลูกค้าทั่วไป/สวน — ไม่บังคับ) ไว้ดูย้อนหลังว่ายางของใคร
  const additions = ref([]) // { id, scope, mode, value }
  const comment = ref('') // ข้อความเฝ้าระวัง/note ของบิลนี้ → แสดงที่หน้า ข้อมูลลูกค้า และบิลขายโรงงานรายลูกค้า
  const photos = ref([]) // รูปยางของบิลนี้ (ไม่บังคับ ≤ 6): [{ id, image, thumb }] data URL ที่ย่อแล้ว — ส่งไปพร้อมบิล

  // ---- customer ----
  const cleanName = computed(() => customerName.value.trim().replace(/\s+/g, ' '))
  const nameOrUndef = () => cleanName.value || undefined // ไม่กรอก = ไม่ส่ง (ใบนั้น "ไม่ระบุชื่อ")
  const member = computed(() => members.items.find((m) => m.id === memberId.value) || null)
  const customer = computed(() =>
    customerType.value === 'member'
      ? { type: 'member', memberNo: member.value?.no ?? null, name: member.value?.name ?? null }
      : customerType.value === 'garden'
        ? { type: 'garden', memberNo: null, name: nameOrUndef(), sharePct: toNumber(sharePct.value) }
        : { type: 'general', memberNo: null, name: nameOrUndef() },
  )

  // ---- arc (เฉพาะผู้ใช้ที่ได้สิทธิ์และเปิดอยู่): หักน้ำหนักรายตะกร้า → ยอดบรรทัด = น้ำหนักจ่าย x ราคาแจ้ง ----
  const arcOn = ref(false) // ใบนี้ใช้ arc หรือไม่ (ตั้งโดย ArcPanel)
  const arcMult = ref(1) // ตัวคูณปัจจัย (อมน้ำ/พรุน/มีด/ค้างคืน/DRC% ลูกค้า) จากการประมาณการล่าสุด
  const arcTarget = ref('') // ราคาจริงที่ตั้งใจรับซื้อ
  const arcBaskets = ref('') // จำนวนตะกร้าที่วางแผน
  const arcOvernight = ref(false)
  // แถวของเกรดที่กำลังกรอกในหน้าต่างกรอกน้ำหนัก (เฉพาะแถวที่กด Tab/Enter ผ่านแล้ว) — ส่งให้จอลูกค้าดูทีละแถวก่อนกด "บันทึกลงรายการ"
  const liveGroup = ref(null) // { productId, price, productType, rows: [{ gross, tare }] } | null
  const arcRate = ref(0) // อัตราหักเฉลี่ยต่อตะกร้า (จากการประมาณการล่าสุด) — ใช้คิดต้นทุนจริงต่อ กก. ของแต่ละเกรด
  const arcEst = ref(null) // ผลประมาณการล่าสุดจาก API (แถวรายเกรด: ราคาจริง/แนะนำ/เกินเพดาน)

  // ---- weights & amounts ----
  const tareOf = (l) => settings.tareOf(l.containerId)
  const netOf = (l) => Math.max(0, toNumber(l.gross) - tareOf(l))
  // arc ใช้กับบรรทัดยางก้อนถ้วยเท่านั้น (ยางฟองน้ำคิดแบบเดิม) · ผสมหลายเกรดได้ แต่ละบรรทัดใช้ราคาแจ้งของเกรดตัวเอง
  const isCup = (l) => (l.productType ?? 'CUP_LUMP') !== 'FOAM'
  const arcCupLines = computed(() => lines.value.filter(isCup))
  const arcLot = computed(() => (arcOn.value && arcStore.active && arcCupLines.value.length
    ? calcLot(arcCupLines.value.map((l) => ({ gross: toNumber(l.gross), tare: Math.min(tareOf(l), toNumber(l.gross)) })), arcMult.value, arcStore.config)
    : null))
  const arcRowOf = (l) => { const k = arcCupLines.value.indexOf(l); return arcLot.value && k >= 0 ? arcLot.value.rows[k] ?? null : null }
  /** ต้นทุนจริงต่อ กก. ยางจริง ของเกรดที่ราคาแจ้ง p (arc เปิด = p x (1 − อัตราหัก) · ปิด = p) — การ์ดเกรด/กำไร/ตัวกรองใช้ค่านี้ */
  const arcEffOf = (p) => (arcOn.value && arcStore.active && arcRate.value > 0 ? round2(p * (1 - arcRate.value)) : p)
  const amountOf = (l) => {
    const r = arcRowOf(l)
    return round2((r ? r.payable : netOf(l)) * l.pricePerKg)
  }

  const totalNet = computed(() => round2(lines.value.reduce((s, l) => s + netOf(l), 0)))
  const arcPayable = computed(() => (arcLot.value ? round2(arcLot.value.payable) : null)) // น้ำหนักจ่ายรวม (arc)
  const arcDeduct = computed(() => (arcLot.value ? round2(arcLot.value.deduct) : null))
  const subtotal = computed(() => round2(lines.value.reduce((s, l) => s + amountOf(l), 0)))

  // ---- เพิ่มราคา ----
  const rawAmountOf = (a) => {
    const v = toNumber(a.value)
    if (a.scope === 'all') return round2(a.mode === 'perKg' ? totalNet.value * v : v)
    const line = lines.value.find((l) => l.uid === a.scope)
    return line ? round2(a.mode === 'perKg' ? netOf(line) * v : v) : 0
  }
  const additionRows = computed(() =>
    additions.value.map((a) => ({ ...a, amount: rawAmountOf(a), line: a.scope === 'all' ? null : lines.value.find((l) => l.uid === a.scope) || null })),
  )
  const lineAdditionOf = (uid) => round2(additionRows.value.filter((r) => r.scope === uid).reduce((s, r) => s + r.amount, 0))
  const additionAmount = computed(() => round2(additionRows.value.reduce((s, r) => s + r.amount, 0)))
  // ผลผลิตรวม (รวมเพิ่มราคา) ก่อนหักส่วนของสวน · สวน: ยอดที่ต้องจ่ายลูกจ้าง = ผลผลิต x sharePct% (ปัดเป็นสตางค์ ตรงกับ API)
  const grossTotal = computed(() => round2(subtotal.value + additionAmount.value))
  const payable = computed(() => (customerType.value === 'garden' && sharePctValid.value ? round2((grossTotal.value * toNumber(sharePct.value)) / 100) : grossTotal.value))
  const shareDeduction = computed(() => round2(grossTotal.value - payable.value))
  const total = computed(() => payable.value) // ยอดที่ต้องจ่ายจริง

  function addAddition({ scope, mode, value }) {
    const id = ++additionSeq
    additions.value.push({ id, scope, mode, value: String(value) })
    return id
  }
  function updateAddition(id, patch) {
    const a = additions.value.find((x) => x.id === id)
    if (a) Object.assign(a, patch, patch.value != null ? { value: String(patch.value) } : {})
  }
  function removeAddition(id) { additions.value = additions.value.filter((a) => a.id !== id) }

  // ---- lines ----
  const linesOf = (productId, containerId) => lines.value.filter((l) => l.productId === productId && l.containerId === containerId)

  /**
   * บันทึกแถวของ (เกรด, ภาชนะ) หนึ่งกลุ่มจากหน้าต่างเกรด: rows = [{ uid?, gross }]
   *  - แถวที่มี uid = แก้น้ำหนักของบรรทัดเดิม (uid คงเดิม เพื่อให้ เพิ่มราคา ที่ผูกกับบรรทัดนั้นไม่หลุด)
   *  - แถวที่ไม่มี uid = บรรทัดใหม่ · บรรทัดเดิมที่ไม่อยู่ใน rows = ถูกลบ (พร้อมเพิ่มราคาของบรรทัดนั้น)
   *  - บรรทัดใหม่แทรกต่อท้ายกลุ่มเดิม (ไม่เจอกลุ่ม: ต่อท้ายเกรดเดียวกัน / ท้ายสุด) จึงเรียงเป็นกลุ่มติดกันเสมอ
   */
  function setGroup(product, container, rows) {
    const keep = new Set(rows.filter((r) => r.uid).map((r) => r.uid))
    for (const l of linesOf(product.id, container.id)) if (!keep.has(l.uid)) removeLine(l.uid)
    for (const r of rows) {
      if (r.uid) { setGross(r.uid, String(r.gross)); continue }
      let at = -1
      lines.value.forEach((l, i) => { if (l.productId === product.id && l.containerId === container.id) at = i })
      if (at < 0) lines.value.forEach((l, i) => { if (l.productId === product.id) at = i })
      const line = {
        uid: ++lineSeq, productId: product.id, name: product.name, productType: product.productType ?? 'CUP_LUMP', pricePerKg: Number(product.price),
        containerId: container.id, containerLabel: container.short, gross: String(r.gross),
      }
      if (at < 0) lines.value.push(line)
      else lines.value.splice(at + 1, 0, line)
    }
  }
  function setGross(uid, value) {
    const l = lines.value.find((x) => x.uid === uid)
    if (l) l.gross = value
  }
  function removeLine(uid) {
    lines.value = lines.value.filter((l) => l.uid !== uid)
    additions.value = additions.value.filter((a) => a.scope !== uid) // เพิ่มราคาของบรรทัดนั้นหายไปด้วย
  }
  function clear() {
    lines.value = []
    additions.value = []
    photos.value = []
  }
  function reset() {
    arcMult.value = 1; arcRate.value = 0; arcEst.value = null; arcTarget.value = ''; arcBaskets.value = ''; arcOvernight.value = false
    clear()
    customerType.value = 'general'
    sharePct.value = '50'
    holdStatus.value = 'SAME_DAY'
    dryness.value = null
    porosity.value = null
    knifeCount.value = null
    photos.value = []
    comment.value = ''
    memberId.value = null
    customerName.value = ''
  }

  /** status: 'pending' (Bill & Print) | 'draft' · billDate = 'YYYY-MM-DD' ทำบิลย้อนหลัง (ไม่ส่ง = วันนี้) */
  async function submit(status = 'pending', billDate) {
    const order = await orderService.create({
      status,
      ...(billDate ? { billDate } : {}),
      customer: customer.value,
      holdStatus: holdStatus.value,
      ...(dryness.value ? { dryness: dryness.value } : {}),
      ...(porosity.value ? { porosity: porosity.value } : {}),
      ...(knifeCount.value ? { knifeCount: knifeCount.value } : {}),
      ...(comment.value.trim() ? { comment: comment.value.trim() } : {}),
      ...(photos.value.length ? { photos: photos.value.map((p) => ({ image: p.image, thumb: p.thumb })) } : {}),
      ...(arcOn.value && arcStore.active && arcCupLines.value.length
        ? { arc: { ...(toNumber(arcTarget.value) > 0 ? { targetPrice: toNumber(arcTarget.value) } : {}), ...(toNumber(arcBaskets.value) > 0 ? { basketsPlanned: Math.round(toNumber(arcBaskets.value)) } : {}), overnight: arcOvernight.value } }
        : {}),
      items: lines.value.map((l) => ({ productId: l.productId, containerId: l.containerId, gross: toNumber(l.gross) })),
      additions: additionRows.value
        .map((r) => ({
          scope: r.scope === 'all' ? 'all' : 'line',
          lineIndex: r.scope === 'all' ? null : lines.value.findIndex((l) => l.uid === r.scope),
          mode: r.mode, value: toNumber(r.value),
        })),
    })
    reset()
    return order
  }

  return {
    holdStatus, dryness, porosity, knifeCount, sharePct, sharePctValid, grossTotal, shareDeduction,
    comment, photos, lines, customerType, memberId, customerName, cleanName, member, customer, additions, additionRows,
    liveGroup, arcOn, arcMult, arcRate, arcEst, arcTarget, arcBaskets, arcOvernight, arcLot, arcRowOf, arcEffOf, arcPayable, arcDeduct,
    tareOf, netOf, amountOf, totalNet, subtotal, lineAdditionOf, additionAmount, total, linesOf,
    addAddition, updateAddition, removeAddition,
    setGroup, setGross, removeLine, clear, reset, submit,
  }
})
