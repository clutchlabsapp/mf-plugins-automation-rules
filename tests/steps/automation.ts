// Sentences about this plugin: what it may use, its rules, and what they do.
import { type Locator, type Page, expect } from '@playwright/test'
import type { DataTable } from 'playwright-bdd'
import { Given, Then, When } from '../harness/fixtures.ts'
import { PLUGIN } from '../harness/plugin.ts'
import { row, valueOf } from './mission-flow.ts'

/** Rules run within seconds of a change. A slow computer may need longer. */
const SOON = { timeout: 45_000 }

async function open(page: Page, address: string) {
  await page.goto(address)
  await page.waitForLoadState('networkidle')
}

// ---------- setting up ----------

/** Ticks boxes under Access. Change ticks Read as well. */
Given('the plugin may:', async ({ page }, table: DataTable) => {
  await open(page, '/admin/plugins')
  await page.locator('tbody tr', { hasText: PLUGIN.name }).first().getByRole('button', { name: 'Access' }).click()
  for (const [what, object] of table.raw()) await page.getByLabel(`${what}: ${object}`, { exact: true }).check()
  const saved = page.waitForResponse((r) => r.url().endsWith('/access') && r.request().method() === 'PUT')
  await page.locator('.btn-row').getByRole('button', { name: 'Save' }).click()
  expect((await saved).ok()).toBe(true)
})

/** Email is logged and never sent, so the server is made up. */
Given('MissionFlow can send email', async ({ page }) => {
  await open(page, '/admin/email')
  await page.getByRole('button', { name: 'New Account' }).click()
  const form = page.locator('.card', { hasText: 'New email account' })
  await form.getByLabel(/^Name/).fill('Office')
  await form.getByLabel('From address').fill('office@example.org')
  await form.getByLabel(/^Server/).fill('mail.example.org')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved Office')).toBeVisible()
})

/** An object of the organization's own, which the plugin can't know about. */
Given('there is a custom object {string} with a text field {string}', async ({ page }, label: string, field: string) => {
  const status = await page.evaluate(async ({ label, field }) => {
    const text = (name: string, required: boolean) => ({ apiName: name.toLowerCase(), label: name, type: 'text', required })
    const answer = await fetch('/api/admin/objects', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiName: label.toLowerCase(), label, labelPlural: `${label}s`, nameField: 'name', fields: [text('Name', true), text(field, false)] }),
    })
    return `${answer.status} ${await answer.text()}`
  }, { label, field })
  expect(status).toMatch(/^20\d /)
})

// ---------- MissionFlow's own records ----------

async function fill(form: Locator, values: Record<string, string>) {
  for (const [label, cell] of Object.entries(values)) {
    if (cell === '') continue
    const field = form.locator('.field', { has: form.page().locator('label', { hasText: new RegExp(`^\\s*${label}(\\s*[*?])*\\s*$`) }) })
    if (await field.locator('.lookup').count()) {
      await field.locator('input').first().pressSequentially(cell)
      await field.locator('.lookup-results > div', { hasText: cell }).first().click()
    } else if (await field.locator('select').count()) {
      await field.locator('select').selectOption({ label: cell })
    } else {
      await field.locator('input, textarea').first().fill(valueOf(cell))
    }
  }
}

const save = async (page: Page) => {
  await page.locator('.page-header').getByRole('button', { name: 'Save' }).click()
  await expect(page).toHaveURL(/\/o\/\w+\/[0-9a-f-]{36}$/i)
}

/** The address of the record each page added last, to change it later. */
const latest = new WeakMap<Page, string>()

When('someone adds a {word}:', async ({ page }, object: string, table: DataTable) => {
  await open(page, `/o/${object}/new`)
  const form = page.locator('form.record-form')
  for (const box of await form.locator('label', { hasText: 'Do not contact' }).all()) {
    if (table.rowsHash()['Do not contact'] === 'Yes') await box.click()
  }
  const { 'Do not contact': _, ...values } = table.rowsHash()
  await fill(form, values)
  await save(page)
  latest.set(page, page.url())
})

When('someone changes it:', async ({ page }, table: DataTable) => {
  await open(page, `${latest.get(page)}/edit`)
  await fill(page.locator('form.record-form'), table.rowsHash())
  await save(page)
})

Then('soon the record shows {string}', async ({ page }, text: string) => {
  await expect(async () => {
    await open(page, latest.get(page)!)
    await expect(page.getByRole('main').getByText(text, { exact: true }).first()).toBeVisible({ timeout: 1_000 })
  }).toPass(SOON)
})

Then('soon there is 1 Task {string}, due {string}', async ({ page }, subject: string, day: string) => {
  await expect(async () => {
    await open(page, '/o/task')
    await expect(row(page, subject)).toHaveCount(1, { timeout: 1_000 })
  }).toPass(SOON)
  const link = await row(page, subject).getByRole('link', { name: subject }).getAttribute('href')
  const { data } = await page.evaluate(async (path) => (await fetch(path)).json(), link!.replace('/o/', '/api/records/'))
  expect(data.dueDate).toBe(valueOf(day))
})

/** Rules run in the order of the changes, so this follows a step that waits
 *  for a later change's rule. */
Then('the Tasks are only:', async ({ page }, table: DataTable) => {
  await open(page, '/o/task')
  await expect(page.locator('tbody tr')).toHaveCount(table.raw().length)
  for (const [subject] of table.raw()) await expect(row(page, subject)).toBeVisible()
})

Then('soon the emails sent are only:', async ({ page }, table: DataTable) => {
  const emails = page.locator('table', { has: page.getByRole('columnheader', { name: 'Subject' }) }).locator('tbody tr')
  await expect(async () => {
    await open(page, '/admin/email')
    await expect(emails).toHaveCount(table.raw().length, { timeout: 1_000 })
    for (const [i, [to, subject]] of table.raw().entries()) {
      await expect(emails.nth(i)).toContainText(to)
      await expect(emails.nth(i)).toContainText(subject)
    }
  }).toPass(SOON)
})

Then('soon the plugin\'s log says {string}', async ({ page }, line: string) => {
  await expect(async () => {
    await open(page, '/admin/plugins')
    await page.locator('tbody tr', { hasText: PLUGIN.name }).first().getByRole('button', { name: 'Log' }).click()
    await expect(page.locator('table.log')).toContainText(line, { timeout: 1_000 })
  }).toPass(SOON)
})

// ---------- rules ----------

const card = (page: Page, rule: string) => page.locator('.plugin-screen .card', { has: page.getByRole('heading', { name: rule, exact: true }) })

/** Fills in the form in the order given, as a person would. */
When('I write a rule:', async ({ page }, table: DataTable) => {
  await open(page, `/p/${PLUGIN.id}/rules`)
  await page.getByRole('button', { name: 'New rule' }).click()
  for (const [label, value] of table.raw()) {
    if (label === 'Click') {
      await page.getByRole('main').getByRole('button', { name: value, exact: true }).click()
      continue
    }
    const box = page.getByRole('main').getByLabel(label, { exact: true })
    await box.waitFor()
    if (await box.evaluate((e) => e.tagName) === 'SELECT') await box.selectOption({ label: value })
    else await box.fill(value)
  }
  await page.getByRole('button', { name: 'Save rule' }).click()
})

Then('the rule {string} says {string}', ({ page }, rule: string, text: string) => expect(card(page, rule)).toContainText(text))

When('I click {string} on the rule {string}', ({ page }, name: string, rule: string) => card(page, rule).getByRole('button', { name, exact: true }).click())

Then('there is no rule {string}', async ({ page }, rule: string) => {
  await expect(page.getByRole('button', { name: 'New rule' })).toBeVisible()
  await expect(card(page, rule)).toHaveCount(0)
})

Then('the box {string} has {string}', ({ page }, label: string, value: string) => expect(page.getByLabel(label, { exact: true })).toHaveValue(value))

When('I untick {string}', ({ page }, label: string) => page.getByLabel(label, { exact: true }).uncheck())
