// ราคารับซื้อจริงที่ควรซื้อ (ช่วงราคารายวัน): แปลงข้อความช่วงราคา · วันธรรมดา/เสาร์-อาทิตย์ · ข้อความแสดงผล

const NUM = '(\\d{1,3}(?:\\.\\d{1,2})?)'
const RANGE_RE = new RegExp(`^${NUM}(?:-${NUM})?$`)

/**
 * "42.5 - 40" · "40-42.5" · "40 ถึง 42.5" · "41" → { low, high } เรียงให้เอง (สลับด้านได้) · ผิดรูปแบบ/ราคาเกินช่วง = null
 * (ค่าเดียว = ต่ำสุดเท่ากับสูงสุด)
 */
export function parseRange(text) {
  const s = String(text ?? '')
    .replace(/[–—−~]/g, '-')
    .replace(/ถึง|to/gi, '-')
    .replace(/[,\s]/g, '')
    .replace(/-{2,}/g, '-')
  const m = RANGE_RE.exec(s)
  if (!m) return null
  const a = Number(m[1]), b = m[2] === undefined ? a : Number(m[2])
  if (!(a > 0 && a < 500 && b > 0 && b < 500)) return null
  return { low: Math.min(a, b), high: Math.max(a, b) }
}

/** ให้พิมพ์ได้เฉพาะตัวเลข จุด ขีด และเว้นวรรค */
export const sanitizeRangeInput = (v) => String(v ?? '').replace(/[^\d.\-–—~\s]/g, '').slice(0, 24)

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2))))
/** 40, 42.5 → "40 – 42.5" · เท่ากัน → "41" */
export const rangeText = (low, high) => (low == null ? '' : high == null || low === high ? fmt(low) : `${fmt(low)} – ${fmt(high)}`)
/** แสดงในช่องกรอก: "40 - 42.5" */
export const rangeInput = (low, high) => (low == null ? '' : high == null || low === high ? fmt(low) : `${fmt(low)} - ${fmt(high)}`)

/** จันทร์–ศุกร์ = ควรจด · เสาร์–อาทิตย์ = จดหรือไม่ก็ได้ (YYYY-MM-DD ปฏิทินล้วน ไม่ผูกเขตเวลา) */
export const isWeekday = (d) => {
  const w = new Date(`${d}T00:00:00Z`).getUTCDay()
  return w >= 1 && w <= 5
}
const dow = new Intl.DateTimeFormat('th-TH', { weekday: 'long', timeZone: 'UTC' })
const dowShort = new Intl.DateTimeFormat('th-TH', { weekday: 'short', timeZone: 'UTC' })
export const weekdayName = (d, short = false) => (short ? dowShort : dow).format(new Date(`${d}T00:00:00Z`))
