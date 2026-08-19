import { defineConfig } from 'vitest/config';

export default defineConfig({
  optimizeDeps: {
    noDiscovery: true,
  },
  test: {
    environment: 'node',
  },
});
