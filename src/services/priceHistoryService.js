import { http } from './http'

// ประวัติราคายางที่เก็บเอง (ราคาโรงงานที่ตั้ง · ตลาดกลางระยอง · โรงงานตะวันออกที่คาด + ราคากลาง กยท. เทียบ) — สิทธิ์ report.view
// GET /price-history/buckets?group=day|week|month|quarter|season|year&days=&to=
// (series: shop | rayong | east | gate = ราคาที่ลานท้องถิ่นจ่ายได้ DRC100 | wet = ราคาหน้าลานที่คาด ยางสด | central)
//   -> { group, from, to, days, buckets: [{ key, start, end, firstDate, lastDate, quarter, season: SUMMER|RAINY|WINTER, seasonYear, seasonLabel, seasons: [],
//        stats: { shop|rayong|east|central: { avg, min, max, first, last, n } | null }, delta: { shop|rayong|east|central: ผลต่างเฉลี่ยเทียบช่วงก่อน|null } }] }
// GET /price-history/daily?page=&pageSize=10
//   -> { page, pageSize, total, totalPages, rows: [{ date, quarter, season, seasonYear, shop|rayong|east|gate|wet: { price, low, high, drcPct, pulledAt, pulledOn, firstSeenAt, pulls, backfilled }|null, central }] }
// GET /price-history/insights
//   -> { today, trend: { [series]: { latest, week, month, volatility30, range30, direction, days } },
//        timing: { [series]: { firstSeen, lastChange: { n, lateN, earliest, latest, median, p25, p75 (นาทีของวัน เวลาไทย), hist[24] } } },
//        reference: { n, minPairs, verdict, best, candidates: [{ id, label, n, meanOffset, sdOffset, moves, agree, agreePct, todayRef }], prediction } }
export const priceHistoryService = {
  buckets: (group, days) => http.get('/price-history/buckets', { params: { group, ...(days ? { days } : {}) } }).then((r) => r.data),
  daily: (page = 1, pageSize = 10) => http.get('/price-history/daily', { params: { page, pageSize } }).then((r) => r.data),
  insights: () => http.get('/price-history/insights').then((r) => r.data),
}
