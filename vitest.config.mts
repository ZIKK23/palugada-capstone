import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
    // Semua tes Rules memakai satu emulator; jalankan berurutan.
    fileParallelism: false,
  },
});
