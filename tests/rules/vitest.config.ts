import { defineConfig } from 'vitest/config';

// Security rules tests. They need the Firestore and Storage emulators,
// so run them with `npm run test:rules`, which starts the emulators first.
export default defineConfig({
  test: {
    root: __dirname,
    include: ['**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
    hookTimeout: 30000,
    fileParallelism: false,
  },
});
