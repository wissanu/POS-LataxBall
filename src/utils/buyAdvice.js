/**
 * หน้ารับออเดอร์ใหม่: ป้ายน้ำหายของลูกค้า + ราคารับซื้อที่แนะนำ (pure)
 *   เกณฑ์น้ำหาย (ตอนรับซื้อ → โรงงานชั่ง): < 8% แห้งดี · 8–12% ปกติ · > 12% อมน้ำ
 *   ราคาแนะนำสูงสุด = ราคาโรงงาน × DRC% − กำไรขั้นต่ำต่อ กก. (ราคาจ่ายจริงต่อ กก. · ยังไม่รวมค่าแรง/น้ำมัน)
 */
export const LOSS_DRY_BELOW = 8
export const LOSS_WET_ABOVE = 12

export function lossLabel(pct) {
  if (pct == null || !Number.isFinite(Number(pct))) return null
  if (pct < LOSS_DRY_BELOW) return { code: 'dry', text: '(แห้งดี)' }
  if (pct > LOSS_WET_ABOVE) return { code: 'wet', text: '(อมน้ำ)' }
  return { code: 'normal', text: '(ปกติ)' }
}

/** products = การ์ดราคาของวันนั้น · คืน null ถ้ายังคิดไม่ได้ · card = การ์ดยางก้อนถ้วยราคาสูงสุดที่ยังได้กำไรตามเกณฑ์ (null = ไม่มี) */
export function buyAdvice({ factoryPrice, drcPct, minProfit, products = [] }) {
  if (!(factoryPrice > 0) || !(drcPct > 0)) return null
  const back = (factoryPrice * drcPct) / 100
  const max = Math.floor((back - minProfit) * 100 + 1e-6) / 100
  const card = products
    .filter((p) => (p.productType ?? 'CUP_LUMP') !== 'FOAM' && Number(p.price) > 0 && Number(p.price) <= max)
    .sort((a, b) => Number(b.price) - Number(a.price))[0] ?? null
  return { max, card, profit: card ? Math.round((back - Number(card.price)) * 100) / 100 : null }
}
