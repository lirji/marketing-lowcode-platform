import { expect, test } from '@playwright/test'
import { campaignFixtures } from '../src/test/fixtures/campaigns'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__MARKETING_CONFIG__ = { API_BASE_URL: '', DEMO_MODE: false, AUTH_MODE: 'DEV', ALLOW_DEV_AUTH: true }
  })
  await page.route('**/api/v1/**', route => route.fulfill({ json: [] }))
  await page.route('**/api/v1/campaigns', route => route.fulfill({ json: [{ ...campaignFixtures[0], campaignType: 'STANDARD' }] }))
})

test('filtered campaign survives designer exit and unsaved changes require explicit discard', async ({ page }) => {
  await page.route('**/api/v1/definitions/latest?**', route => route.fulfill({ status: 404, json: { status: 404, title: 'No definition' } }))
  await page.route('**/api/v1/registries/nodes', route => route.fulfill({ json: [{
    stableTypeId: 'offer.fixed', semanticVersion: '1.0.0', dialects: ['OFFER_DECISION_DAG'],
    costWeight: 10, inputPorts: { in: 'flow' }, outputPorts: { next: 'flow' },
  }] }))
  await page.goto('/campaigns?q=CMP-1101&status=ACTIVE')
  await page.getByRole('button', { name: /^设计：/ }).click()
  await page.getByRole('menuitem', { name: 'Offer 规则' }).click()
  await page.getByRole('button', { name: /定额优惠.*offer.fixed/ }).click()
  const field = page.getByLabel('减免金额（分）', { exact: true })
  await field.fill('880')
  const back = page.getByRole('link', { name: '返回计划与活动' })
  await back.click()
  await page.getByRole('button', { name: '继续编辑' }).click()
  await expect(field).toHaveValue('880')
  await page.goBack()
  await expect(page.getByRole('dialog', { name: '离开当前编辑页？' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(field).toHaveValue('880')
  await back.click()
  await page.getByRole('button', { name: '放弃修改并离开' }).click()
  await expect(page.getByRole('searchbox', { name: '搜索活动' })).toHaveValue('CMP-1101')
  await expect(page.getByRole('combobox', { name: '状态筛选' })).toHaveText('运行中')
})

test('catalog retry preserves benefit draft and distinguishes an empty response from a failed one', async ({ page }) => {
  let down = true
  await page.route('**/api/v1/benefit-skus?**', route => route.fulfill(down
    ? { status: 502, json: { status: 502, title: '目录异常' } }
    : { json: [] }))
  await page.goto('/designers/benefit')
  await expect(page.getByText('SKU 目录加载失败')).toBeVisible()
  const name = page.getByRole('textbox', { name: '权益 ID', exact: true })
  await expect(page.getByText('本货主尚无已投放模板')).toHaveCount(0)
  await name.fill('retry-benefit')
  down = false
  await page.getByRole('button', { name: '重试加载目录' }).click()
  await expect(page.getByText('本货主尚无已投放模板')).toBeVisible()
  await expect(name).toHaveValue('retry-benefit')
})

test('module search supports keyboard selection and asset tabs survive reload', async ({ page }) => {
  await page.goto('/assets')
  await page.getByRole('tab', { name: '权益与券' }).click()
  await page.reload()
  await expect(page.getByRole('tab', { name: '权益与券' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: '搜索模块' }).click()
  const box = page.getByRole('textbox', { name: '模块名称' })
  await box.fill('日常运营 衡量')
  await box.press('ArrowDown')
  await expect(page.getByRole('dialog').getByRole('button', { name: /衡量分析/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/analytics$/)
})
