import { defineConfig } from 'vitest/config';

// Only the window's own tests: dist/ holds a copy of the kit, with tests that belong to the projects it starts.
export default defineConfig({ test: { globalSetup: './tests/setup.ts', include: ['tests/**/*.test.ts'] } });
