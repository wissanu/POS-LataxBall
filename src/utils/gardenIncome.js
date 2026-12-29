// รวมเงินส่วนของสวนพลอย (รายวันที่ขายจาก API) เป็นช่วง วัน / เดือน / ปี
//   unit='day'   + anchor 'YYYY-MM' → ทุกวันในเดือนนั้น
//   unit='month' + anchor 'YYYY'    → 12 เดือนของปีนั้น
//   unit='year'                     → ทุกปีที่มีข้อมูล (รวมปีระหว่างกลาง)
const pad = (n) => String(n).padStart(2, '0')
const cents = (v) => Math.round((Number(v) || 0) * 100)

export function gardenSeries(days, unit, anchor) {
  const len = unit === 'day' ? 10 : unit === 'month' ? 7 : 4
  const sum = new Map()
  for (const d of days ?? []) {
    const k = d.date.slice(0, len)
    const s = sum.get(k) ?? { c: 0, kg: 0 }
    s.c += cents(d.amount); s.kg += cents(d.kg)
    sum.set(k, s)
  }
  let keys = []
  if (unit === 'day') {
    const [y, m] = anchor.split('-').map(Number)
    keys = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${anchor}-${pad(i + 1)}`)
  } else if (unit === 'month') {
    keys = Array.from({ length: 12 }, (_, i) => `${anchor}-${pad(i + 1)}`)
  } else if (sum.size) {
    const ys = [...sum.keys()].map(Number)
    const lo = Math.min(...ys)
    keys = Array.from({ length: Math.max(...ys) - lo + 1 }, (_, i) => String(lo + i))
  }
  return keys.map((key) => ({ key, amount: (sum.get(key)?.c ?? 0) / 100, kg: (sum.get(key)?.kg ?? 0) / 100 }))
}

export const sumAmount = (rows) => rows.reduce((a, r) => a + cents(r.amount), 0) / 100

/** เลื่อนช่วงที่ดู: เดือน (unit='day') หรือปี (unit='month') */
export function shiftAnchor(unit, anchor, step) {
  if (unit === 'month') return String(Number(anchor) + step)
  const [y, m] = anchor.split('-').map(Number)
  const d = new Date(y, m - 1 + step, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
