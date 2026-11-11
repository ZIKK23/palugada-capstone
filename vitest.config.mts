import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('.', import.meta.url)),
      // `server-only` melempar error di luar Next; di tes cukup modul kosong.
      'server-only': fileURLToPath(new URL('./tests/server/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
    // Semua tes memakai satu emulator; jalankan berurutan.
    fileParallelism: false,
  },
});
