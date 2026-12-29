// ราคาจริงที่ควรรับซื้อ (ไม่ขาดทุน) ของลูกค้า = ราคาโรงงาน x DRC% ของลูกค้า − ส่วนเผื่อ
//   ตัวอย่าง: โรงงาน 76 · DRC 55% → 76 x 0.55 = 41.8 → 41.8 − 0.5 = 41.3 บาท/กก.
export const ARC_TARGET_MARGIN = 0.5 // บาท/กก. ที่หักออก (ปรับได้ที่นี่ที่เดียว)
export const ARC_DEFAULT_BASKETS = '1' // จำนวนเข่ง/ตะกร้าเริ่มต้น เมื่อระบบกรอกราคาให้

/** คืนราคา (ปัดทศนิยม 2 ตำแหน่ง) หรือ null ถ้าคิดไม่ได้ (ไม่มีราคาโรงงาน/DRC% หรือผลออกมา ≤ 0) */
export function suggestArcTarget(factoryPrice, drcPct, margin = ARC_TARGET_MARGIN) {
  const p = Number(factoryPrice), d = Number(drcPct)
  if (!(p > 0) || !(d > 0)) return null
  const v = Math.round((p * d / 100 - margin) * 100) / 100
  return v > 0 ? v : null
}
