import { defineConfig } from '@playwright/test'

export default defineConfig({ testDir: 'test/e2e', outputDir: 'dist/tests', workers: 1, timeout: 45_000, retries: process.env.CI ? 1 : 0, reporter: 'list' })
