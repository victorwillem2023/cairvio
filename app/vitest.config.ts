import { defineConfig } from 'vitest/config';

// Only the window's own tests: dist/ holds a copy of the kit, with tests that belong to the projects it starts.
// A busy or slow computer, such as GitHub's Windows one, can need far more than the usual 5 seconds for a test that calculates or starts programs.
export default defineConfig({ test: { testTimeout: 30_000, globalSetup: './tests/setup.ts', include: ['tests/**/*.test.ts'] } });
