import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { loadTemplate, openApp } from './helpers'

// Serious and critical problems fail the build; the 3D canvas and the board's
// library-drawn internals are checked by their own labels instead.
async function audit(page: import('@playwright/test').Page) {
  const r = await new AxeBuilder({ page }).exclude('.pane-3d canvas').exclude('.react-flow__minimap').analyze()
  return r.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')})`)
}

for (const theme of ['light', 'dark'] as const) {
  test(`no serious accessibility problems, ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    await openApp(page)
    await loadTemplate(page, 'Classic 3-tier')
    if (theme === 'dark' && (await page.locator('html[data-theme=light]').count())) {
      await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
    }
    expect(await audit(page)).toEqual([])
    await page.locator('.react-flow__node', { hasText: 'API servers' }).first().click()
    expect(await audit(page)).toEqual([])
  })
}

test('welcome dialog is accessible', async ({ page }) => {
  await openApp(page, { welcome: true })
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await audit(page)).toEqual([])
})

for (const theme of ['light', 'dark'] as const) {
  test(`the library, a case study, the course and the challenge editor are accessible, ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    await openApp(page, { hash: '#/library' })
    if (theme === 'dark') await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
    await expect(page.locator('.case-card').first()).toBeVisible()
    expect(await audit(page)).toEqual([])
    await page.goto('/#/library/company/netflix')
    if (theme === 'dark') await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
    await expect(page.locator('.case-numbers')).toBeVisible()
    expect(await audit(page)).toEqual([])
    await page.goto('/#/library/problems')
    if (theme === 'dark') await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
    await expect(page.locator('.pgrid')).toBeVisible()
    expect(await audit(page)).toEqual([])
    await page.goto('/#/library/create')
    if (theme === 'dark') await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
    await expect(page.locator('.editor')).toBeVisible()
    expect(await audit(page)).toEqual([])
    await page.goto('/#/learn')
    if (theme === 'dark') await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
    await expect(page.locator('.step-panel')).toBeVisible()
    expect(await audit(page)).toEqual([])
  })
}

for (const theme of ['light', 'dark'] as const) {
  test(`a challenge and its result are accessible, ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    await openApp(page, { hash: '#/library/problems' })
    if (theme === 'dark') await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
    await page.getByRole('textbox', { name: 'Search problems' }).fill('URL Shortener')
    await page.locator('.pcard', { hasText: 'URL Shortener' }).first().getByRole('button', { name: 'Solve' }).click()
    await expect(page.locator('.mission')).toBeVisible()
    expect(await audit(page)).toEqual([])
    // phones start with the card folded into a pill
    if (await page.locator('.mission-pill').count()) await page.locator('.mission-pill').click()
    await page.locator('.mission').getByRole('button', { name: 'Check my design' }).click()
    await expect(page.getByRole('dialog', { name: /Your result/ })).toBeVisible()
    expect(await audit(page)).toEqual([])
  })
}

test('the Use with AI dialog is accessible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openApp(page)
  await page.getByRole('button', { name: /Use with AI|Connect Claude/ }).click()
  await expect(page.getByRole('dialog', { name: 'Use Querystorm with your AI' })).toBeVisible()
  expect(await audit(page)).toEqual([])
  await page.getByRole('tab', { name: 'Ask about this board' }).click()
  await expect(page.getByRole('button', { name: 'Ask Claude' })).toBeVisible()
  expect(await audit(page)).toEqual([])
})
