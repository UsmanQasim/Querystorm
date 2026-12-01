import { expect, test } from '@playwright/test'
import LZString from 'lz-string'
import { loadTemplate, openApp, successRate } from './helpers'

test('first visit shows the welcome dialog, then the board', async ({ page }) => {
  const errors = await openApp(page, { welcome: true })
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Start building' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(errors).toEqual([])
})

test('a template runs and every user request succeeds', async ({ page }) => {
  await openApp(page)
  await loadTemplate(page, 'Classic 3-tier')
  await expect.poll(() => successRate(page)).toBeGreaterThan(0.99)
  await expect(page.locator('.metric', { hasText: 'requests per second' }).locator('.metric-value')).not.toHaveText('0')
})

test('clicking a component opens its details and edits change the numbers', async ({ page }) => {
  await openApp(page)
  await loadTemplate(page, 'Classic 3-tier')
  await page.locator('.react-flow__node', { hasText: 'Users' }).first().click()
  await expect(page.locator('.inspector')).toContainText('Configuration')
  const users = page.locator('.inspector input[type=number]').first()
  await users.fill('5000000')
  await users.blur()
  await expect.poll(() => successRate(page), { timeout: 15_000 }).toBeLessThan(0.99)
})

test('sticky notes can be written and dragged by their top strip', async ({ page }) => {
  await openApp(page)
  await page.keyboard.press('1')
  await page.getByRole('button', { name: 'Add note' }).click()
  await page.locator('.note-text').first().fill('Reads can be stale')
  await page.waitForTimeout(600) // let the board finish re-framing before measuring
  const node = page.locator('.react-flow__node-note').first()
  const before = (await node.boundingBox())!
  const grip = (await page.locator('.note-grip').first().boundingBox())!
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await page.mouse.down()
  await page.mouse.move(grip.x + grip.width / 2 + 10, grip.y + grip.height / 2 + 5, { steps: 3 })
  await page.waitForTimeout(100)
  await page.mouse.move(grip.x + 300, grip.y + 200, { steps: 20 })
  await page.waitForTimeout(100)
  await page.mouse.up()
  await page.waitForTimeout(200)
  const after = (await node.boundingBox())!
  expect(after.x - before.x).toBeGreaterThan(150)
  await expect(page.locator('.note-text').first()).toHaveValue('Reads can be stale')
})

test('losing a region fails requests, and bringing it back recovers', async ({ page }) => {
  await openApp(page)
  await loadTemplate(page, 'Global read-heavy')
  await page.getByRole('tab', { name: /^Chaos/ }).click()
  await page.locator('.chaos button', { hasText: 'N. Virginia' }).click()
  await expect.poll(() => successRate(page)).toBeLessThan(0.99)
  await page.locator('.chaos button', { hasText: 'N. Virginia' }).click()
  await expect.poll(() => successRate(page)).toBeGreaterThan(0.99)
})

test('the 3D model and the world map open', async ({ page }) => {
  await openApp(page)
  await loadTemplate(page, 'Global read-heavy')
  await page.getByRole('button', { name: 'Model', exact: true }).click()
  await expect(page.locator('.pane-3d canvas')).toBeVisible()
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await expect(page.locator('.map-region')).toHaveCount(2)
  await expect(page.locator('.map-user')).toHaveCount(3)
})

test('the 12-month growth plan gives a verdict', async ({ page }) => {
  await openApp(page)
  await loadTemplate(page, 'Classic 3-tier')
  await page.getByRole('tab', { name: /^Stress/ }).click()
  await page.getByRole('button', { name: 'The next 12 months' }).click()
  await page.getByRole('button', { name: 'Plan the next 12 months' }).click()
  await expect(page.locator('.limit-verdict')).toBeVisible()
})

test('a guided solution walks through its steps', async ({ page }) => {
  await openApp(page, { hash: '#/library/problems' })
  await page.locator('.pcard', { hasText: 'URL Shortener' }).first().getByRole('button', { name: 'Solution' }).click()
  const next = page.getByRole('button', { name: /^Next/ }).first()
  await expect(next).toBeVisible()
  await next.click()
  await expect(page.locator('.react-flow__node').first()).toBeVisible()
})

test('a practice session runs and ends with a summary', async ({ page }) => {
  await openApp(page)
  await page.getByRole('tab', { name: /^Mock interview/ }).click()
  await page.getByRole('button', { name: 'Start the clock' }).click()
  await expect(page.locator('.timer-pill')).toBeVisible()
  await page.locator('.practice-text').fill('Read-heavy, 100:1')
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByText(/Session done/)).toBeVisible()
})

test('a share link opens the design it holds', async ({ page }) => {
  const design = {
    v: 1, title: 'Shared from a test', challengeId: null,
    nodes: [
      { id: 'u', p: [0, 0], d: { kind: 'client', label: 'Test users', config: { region: 'city-london', users: 20000 } } },
      { id: 'a', p: [240, 0], d: { kind: 'app', label: 'Test API', config: { region: 'eu-west-1' } } },
    ],
    edges: [{ id: 'e', s: 'u', t: 'a' }],
  }
  await openApp(page, { hash: '#g=' + LZString.compressToEncodedURIComponent(JSON.stringify(design)) })
  await expect(page.locator('.react-flow__node', { hasText: 'Test API' })).toBeVisible()
})

test('the library filters problems and starts one', async ({ page }) => {
  const errors = await openApp(page)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click()
  await page.getByRole('navigation', { name: 'Library sections' }).getByRole('link', { name: 'Problems' }).click()
  expect(await page.locator('.pcard').count()).toBeGreaterThanOrEqual(100)
  await page.getByRole('group', { name: 'Difficulty' }).getByRole('button', { name: 'Hard' }).click()
  await page.getByRole('textbox', { name: 'Search problems' }).fill('bank ledger')
  await expect(page.locator('.pcard')).toHaveCount(1)
  await page.getByRole('button', { name: 'Solve' }).click()
  await expect(page).toHaveURL(/#\/lab$/)
  await expect(page.locator('.dock')).toContainText('Send to interviewer')
  expect(errors).toEqual([])
})

test('a company case study explains the design and opens its challenge', async ({ page }) => {
  const errors = await openApp(page, { hash: '#/library' })
  await page.getByRole('searchbox', { name: 'Search case studies' }).fill('kafka')
  await page.locator('.case-card', { hasText: 'LinkedIn' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Kafka')
  await expect(page.locator('.case-sources li').first()).toBeVisible()
  await page.locator('.case-evo').getByRole('tab', { name: '1' }).click()
  await expect(page.locator('.case-evo-step')).toContainText('Point-to-point')
  await page.getByRole('button', { name: 'Start the challenge' }).click()
  await expect(page).toHaveURL(/#\/lab$/)
  await expect(page.locator('.dock')).toContainText('LinkedIn')
  await page.getByRole('link', { name: 'Read how the real system works' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Kafka')
  expect(errors).toEqual([])
})

test('moving between case studies with different step counts does not crash', async ({ page }) => {
  const errors = await openApp(page, { hash: '#/library/company/discord' })
  await expect(page.locator('.case-evo')).toBeVisible()
  // Discord has three design steps, Zoom two: the step picker must reset, not point past the end
  await page.evaluate(() => { location.hash = '#/library/company/zoom' })
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Zoom')
  await expect(page.locator('.case-evo-step')).toBeVisible()
  expect(errors).toEqual([])
})

test('skipping a lesson task does not mark the lesson complete', async ({ page }) => {
  await openApp(page, { hash: '#/learn/estimates' })
  const panel = page.locator('.step-panel')
  // the first board builds up part by part; jump to the whole board
  if (await panel.getByRole('button', { name: 'Show the whole board now' }).count()) await panel.getByRole('button', { name: 'Show the whole board now' }).click()
  await panel.getByRole('button', { name: /^Next/ }).click()
  if (await panel.getByRole('button', { name: 'Show the whole board now' }).count()) await panel.getByRole('button', { name: 'Show the whole board now' }).click()
  await panel.getByRole('button', { name: 'Skip this step' }).click()
  await expect(panel).toContainText('Not finished yet')
  await expect(page.locator('.course-lesson.on')).not.toHaveClass(/done/)
})

test('a lesson checks the task live and moves on', async ({ page }) => {
  await openApp(page, { hash: '#/learn' })
  await expect(page.locator('.step-panel')).toBeVisible()
  await expect(page.locator('.react-flow__node').first()).toBeVisible()
  const before = await page.locator('.stepper').innerText()
  const panel = page.locator('.step-panel')
  if (await panel.getByRole('button', { name: 'Show the whole board now' }).count()) await panel.getByRole('button', { name: 'Show the whole board now' }).click()
  await panel.getByRole('button', { name: /^(Next|Skip)/ }).first().click()
  await expect(page.locator('.stepper')).not.toHaveText(before)
})

test('a lesson builds its first board up one part at a time', async ({ page }) => {
  const errors = await openApp(page, { hash: '#/learn/replicas' })
  const panel = page.locator('.step-panel')
  await expect(panel).toContainText('Building')
  await expect(page.locator('.react-flow__node')).toHaveCount(2)
  await panel.getByRole('button', { name: 'Next: add Accounts API' }).click()
  await expect(page.locator('.react-flow__node')).toHaveCount(3)
  await expect(panel).toContainText('Takes requests from Load Balancer')
  await panel.getByRole('button', { name: /Next: add Postgres/ }).click()
  await expect(page.locator('.react-flow__node')).toHaveCount(4)
  await expect(panel).toContainText('Too many reads for one database')
  // the lines meet the connector dots once the parts have arrived
  await page.waitForTimeout(1500)
  const worst = await page.evaluate(() => {
    let w = 0
    for (const path of document.querySelectorAll<SVGPathElement>('.react-flow__edge path.react-flow__edge-path')) {
      const m = path.getScreenCTM()!
      const end = new DOMPoint(path.getPointAtLength(path.getTotalLength()).x, path.getPointAtLength(path.getTotalLength()).y).matrixTransform(m)
      let best = 1e9
      for (const h of document.querySelectorAll('.port-in')) { const r = h.getBoundingClientRect(); best = Math.min(best, Math.hypot(r.x + r.width / 2 - end.x, r.y + r.height / 2 - end.y)) }
      w = Math.max(w, best)
    }
    return w
  })
  expect(worst).toBeLessThan(6)
  expect(errors).toEqual([])
})

test('an interviewer saves a challenge from the board and a candidate opens its link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openApp(page)
  await loadTemplate(page, 'Classic 3-tier')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click()
  await page.getByRole('navigation', { name: 'Library sections' }).getByRole('link', { name: 'Create a challenge' }).click()
  const dlg = page.locator('.library')
  await dlg.getByPlaceholder('Design a URL shortener').fill('Team wiki')
  await dlg.getByRole('button', { name: 'Next: Reference answer' }).click()
  await dlg.getByRole('button', { name: /Capture the board as step 1/ }).click()
  await dlg.getByRole('button', { name: 'Next: Targets and checks' }).click()
  await dlg.getByRole('button', { name: 'Set targets from the reference answer' }).click()
  await dlg.getByRole('button', { name: 'Next: Test and share' }).click()
  await dlg.getByRole('button', { name: 'Test the reference answer' }).click()
  await expect(dlg.locator('.ed-test')).toContainText('p99 latency')
  await dlg.getByRole('button', { name: 'Save to my problems' }).click()
  await page.getByRole('navigation', { name: 'Library sections' }).getByRole('link', { name: /Your challenges/ }).click()
  await expect(page.locator('.pcard', { hasText: 'Team wiki' })).toHaveCount(1)
  const spec = await page.evaluate(() => JSON.parse(localStorage.getItem('querystorm:custom') ?? '[]')[0])
  const link = '#c=' + LZString.compressToEncodedURIComponent(JSON.stringify({ ...spec, id: 'shared-wiki' }))
  const fresh = await context.newPage()
  await openApp(fresh, { hash: link })
  await expect(fresh.locator('.dock')).toContainText('Team wiki')
})

test('a challenge shows live targets and grades the design with stars', async ({ page }) => {
  const errors = await openApp(page, { hash: '#/library/problems' })
  await page.getByRole('textbox', { name: 'Search problems' }).fill('URL Shortener')
  await page.locator('.pcard', { hasText: 'URL Shortener' }).first().getByRole('button', { name: 'Solve' }).click()
  const hud = page.locator('.mission')
  await expect(hud).toBeVisible()
  if (await page.locator('.mission-pill').count()) await page.locator('.mission-pill').click()
  await expect(hud).toContainText('design checks')
  await hud.getByRole('button', { name: 'Check my design' }).click()
  const dlg = page.getByRole('dialog', { name: /Your result/ })
  await expect(dlg).toBeVisible()
  await expect(dlg).toContainText('Not solved yet')
  await expect(dlg.locator('.grade-rounds li')).toHaveCount(3)
  await expect(dlg).toContainText('Reference')
  await dlg.getByRole('button', { name: 'Watch the solution' }).click()
  await expect(dlg).toBeHidden()
  await expect(page.locator('.mission')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('Use with AI offers one-click installs and a ready message about the board', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await openApp(page)
  await page.getByRole('button', { name: /Use with AI|Connect Claude/ }).click()
  const dlg = page.getByRole('dialog', { name: 'Use Querystorm with your AI' })
  await expect(dlg).toContainText('https://querystorm.vercel.app/api/mcp')
  expect(await dlg.getByRole('link', { name: 'Add to Cursor' }).getAttribute('href')).toMatch(/^cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?name=querystorm&config=/)
  expect(await dlg.getByRole('link', { name: 'Add to VS Code' }).getAttribute('href')).toMatch(/^vscode:mcp\/install\?/)
  await dlg.getByRole('tab', { name: 'Ask about this board' }).click()
  await dlg.getByRole('button', { name: 'Copy the message' }).click()
  const msg = await page.evaluate(() => navigator.clipboard.readText())
  expect(msg).toContain('pros and cons')
  expect(msg).toMatch(/#d=/)
  expect(errors).toEqual([])
})
