import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// ทดสอบ store ฝั่งหน้าเว็บ (ไม่ต้องใช้เบราว์เซอร์)   รัน: npm run test:arc
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['src/stores/**/*.test.js', 'src/composables/**/*.test.js'], environment: 'node' },
})
