import { expect, test } from '@playwright/test'

test('operators can reach core workbenches by menu or keyboard search', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '营销总览' })).toBeVisible()
  await page.keyboard.press('Tab')
  const skip = page.getByRole('button', { name: '跳到工作区' })
  await expect(skip).toBeFocused()
  await skip.press('Enter')
  await expect(page.locator('#workspace-content')).toBeFocused()
  const trigger = page.getByRole('button', { name: '打开菜单' })
  if (await trigger.isVisible()) {
    await expect(page.getByRole('navigation', { name: '主导航' })).toHaveCount(0)
    await trigger.click()
    const menu = page.getByRole('dialog', { name: '工作台菜单' })
    await expect(menu.getByRole('link', { name: '衡量分析' })).toBeVisible()
    await expect(menu.getByRole('button', { name: '关闭菜单' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(trigger).toBeFocused()
  } else {
    await page.getByRole('button', { name: '收起导航' }).click()
    await expect(page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '计划与活动' })).toBeVisible()
    await page.getByRole('button', { name: '展开导航' }).click()
  }
  const search = page.getByRole('button', { name: '搜索模块' })
  await search.click()
  const dialog = page.getByRole('dialog', { name: '全局搜索' })
  const input = dialog.getByRole('textbox', { name: '模块名称' })
  await input.fill('无此模块')
  await expect(dialog.getByRole('status')).toHaveText('没有匹配的模块')
  await input.fill('衡量分析')
  await input.press('Enter')
  await expect(page).toHaveURL(/\/analytics$/)
  await expect(page.getByRole('heading', { name: '衡量分析', exact: true })).toBeVisible()
})

test('operator can enter governed campaign creation', async ({ page }) => {
  let created: Record<string, unknown> | undefined
  await page.addInitScript(() => { window.__MARKETING_CONFIG__ = { API_BASE_URL: '', DEMO_MODE: false, AUTH_MODE: 'DEV', ALLOW_DEV_AUTH: true } })
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url()), path = url.pathname
    if (path.endsWith('/campaigns')) {
      if (route.request().method() === 'POST') { created = { ...route.request().postDataJSON(), id: 'created-campaign', status: 'DRAFT', createdAt: '2026-11-17T00:00:00Z' }; await route.fulfill({ status: 201, json: created }); return }
      await route.fulfill({ json: created ? [created] : [] }); return
    }
    if (path.endsWith('/measurements/dashboard')) { await route.fulfill({ json: { counts: {}, attributedRevenueMinor: 0, fundingCostMinor: 0 } }); return }
    if (path.endsWith('/measurements/series')) { await route.fulfill({ json: { points: [] } }); return }
    if (path.endsWith('/releases/page')) { await route.fulfill({ json: { items: [], hasMore: false, nextCursor: null, state: url.searchParams.get('state') } }); return }
    if (path.endsWith('/definitions/latest')) { await route.fulfill({ status: 404, json: { status: 404, title: 'No saved definition' } }); return }
    await route.fulfill({ json: [] })
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '营销总览' })).toBeVisible()
  await page.getByRole('link', { name: /创建营销活动/ }).click()
  await expect(page.getByRole('dialog', { name: '创建营销活动' })).toBeVisible()
  await page.getByLabel('活动名称').fill('双11冰洗焕新')
  await page.getByLabel('可衡量目标').fill('提升 PLUS 家电用户确认转化率 8%')
  await page.getByRole('button', { name: '创建并进入设计' }).click()
  await expect(page).toHaveURL(/designers\/offer\?campaignId=created-campaign$/)
  await expect(page.getByRole('heading', { level: 1, name: '双11冰洗焕新 · Offer', exact: true })).toBeVisible()
  expect(created).toMatchObject({ name: '双11冰洗焕新', campaignType: 'STANDARD' })
})

test('release actions stay inert in demo mode', async ({ page }) => {
  await page.goto('/releases')
  await expect(page.getByRole('heading', { name: '发布中心' })).toBeVisible()
  await expect(page.getByText('静态预览模式')).toBeVisible()
  await expect(page.getByRole('button', { name: '编译并暂存' })).toBeDisabled()
  await expect(page.getByRole('button', { name: /^激活 / })).toHaveCount(0)
})

test('live release confirm posts to the control API', async ({ page }) => {
  await page.route('**/api/v1/approvals/page?**', route => route.fulfill({ json: { items: [], hasMore: false, nextCursor: null, status: new URL(route.request().url()).searchParams.get('status') } }))
  await page.route('**/api/v1/releases/page?**', async (route) => {
    const state = new URL(route.request().url()).searchParams.get('state')
    if (state) { await route.fulfill({ json: { items: [], hasMore: false, nextCursor: null, state } }); return }
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [{
          manifest: { manifestId: 'man-1', cell: 'cn-east-a', generation: 12, namespace: 'main', environment: 'prod', runtime: 'decision', artifacts: [{ artifactId: 'offer_policy-v2-fixture', type: 'OFFER_POLICY', checksum: 'sha256:fixture', sourceDigest: 'sha256:source', signatureKeyId: 'compiler-key', signature: 'sig', abi: 'marketing-offer-policy/1', definitionId: 'offer', definitionVersion: 1 }], canaryBasisPoints: 1500, signature: 'sig' },
          state: 'STAGED',
          readyReplicas: 2,
          readyCapacity: 100,
        }], nextCursor: null, hasMore: false, state: null }),
      })
      return
    }
    await route.continue()
  })
  await page.route('**/api/v1/releases/man-1:activate', async (route) => {
    expect(route.request().method()).toBe('POST')
    expect(route.request().headers()['idempotency-key']).toBeTruthy()
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        manifest: { manifestId: 'man-1', cell: 'cn-east-a', generation: 12, artifacts: [] },
        state: 'ACTIVE',
        readyReplicas: 2,
        readyCapacity: 100,
      }),
    })
  })
  await page.addInitScript(() => {
    window.__MARKETING_CONFIG__ = {
      API_BASE_URL: '',
      DEMO_MODE: false,
      AUTH_MODE: 'DEV',
      ALLOW_DEV_AUTH: true,
      OIDC_AUTHORITY: 'http://localhost:8180/realms/marketing',
      OIDC_CLIENT_ID: 'marketing-console',
      OIDC_SCOPE: 'openid profile email',
    }
  })
  await page.goto('/releases')
  await expect(page.getByRole('button', { name: '激活 man-1', exact: true })).toBeEnabled({ timeout: 10_000 })
  await page.getByRole('button', { name: '激活 man-1', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByLabel('审批号与操作原因')).toHaveCount(0)
  await page.getByText('我已核对作用范围、流量和回滚目标').click()
  await page.getByRole('button', { name: '确认执行' }).click()
  await expect(page.getByText(/灰度\/激活已提交/)).toBeVisible()
})

test('operations awards tab is read-only', async ({ page }) => {
  await page.goto('/operations?tab=awards')
  await expect(page.getByRole('tab', { name: '发放' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '发放指令' })).toBeVisible()
  await expect(page.getByText('演示模式不查询真实发放指令')).toBeVisible()
  await expect(page.getByRole('button', { name: /提交发奖|新建 AwardIntent/ })).toHaveCount(0)
})

test('live awards tab shows risk-blocked reason without a submit form', async ({ page }) => {
  await page.addInitScript(() => {
    window.__MARKETING_CONFIG__ = {
      API_BASE_URL: '',
      DEMO_MODE: false,
      AUTH_MODE: 'DEV',
      ALLOW_DEV_AUTH: true,
      OIDC_AUTHORITY: 'http://localhost:8180/realms/marketing',
      OIDC_CLIENT_ID: 'marketing-console',
      OIDC_SCOPE: 'openid profile email',
      BENEFIT_CONSOLE_ORIGIN: '',
      RISK_CONSOLE_ORIGIN: '',
    }
  })
  await page.route('**/api/v1/campaigns', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'CMP-1', name: '家电活动', objective: '转化', status: 'ACTIVE', createdAt: '2026-09-01T00:00:00Z' }]),
    })
  })
  await page.route('**/api/v1/award-intents**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{
        intentId: 'ai-blocked',
        sourceSystem: 'drools-activity',
        sourceRequestId: 'src-blocked-1',
        campaignId: 'CMP-1',
        definitionVersion: 3,
        subjectHash: 'b'.repeat(64),
        deliveryMode: 'CENTER',
        status: 'RISK_BLOCKED',
        deliveryResult: null,
        riskAction: 'REJECT',
        riskReason: 'HIT_VELOCITY_LIMIT',
        riskDecisionId: 'dec-9',
        attempts: 0,
        benefitOrderNo: null,
        lastError: '',
        createdAt: '2026-09-05T02:00:00Z',
        updatedAt: '2026-09-05T02:00:00Z',
        sentAt: null,
      }]),
    })
  })
  await page.goto('/operations?tab=awards&campaignId=CMP-1')
  await expect(page.getByText('HIT_VELOCITY_LIMIT')).toBeVisible()
  await expect(page.getByText('风控拒绝，未写出发放指令')).toBeVisible()
  await expect(page.getByRole('button', { name: /提交发奖|新建 AwardIntent/ })).toHaveCount(0)
})

test('benefit editor shows the SKU binding region', async ({ page }) => {
  await page.goto('/designers/benefit')
  await expect(page.getByRole('heading', { name: '绑定权益模板' })).toBeVisible()
  await expect(page.getByText('静态预览模式')).toBeVisible()
  await expect(page.getByRole('button', { name: '保存策略' })).toBeDisabled()
  const actions = page.locator('.heading-actions')
  await expect(actions.getByRole('button', { name: '保存策略' })).toBeVisible()
  const box = await actions.boundingBox()
  const viewport = page.viewportSize()
  expect(box).toBeTruthy()
  expect(viewport).toBeTruthy()
  expect(box!.x + box!.width).toBeLessThanOrEqual((viewport?.width ?? 0) + 1)
})

test('live benefit editor SKU picker stays on-screen', async ({ page }) => {
  await page.addInitScript(() => {
    window.__MARKETING_CONFIG__ = {
      API_BASE_URL: '',
      DEMO_MODE: false,
      AUTH_MODE: 'DEV',
      ALLOW_DEV_AUTH: true,
      OIDC_AUTHORITY: 'http://localhost:8180/realms/marketing',
      OIDC_CLIENT_ID: 'marketing-console',
      OIDC_SCOPE: 'openid profile email',
      BENEFIT_CONSOLE_ORIGIN: '',
    }
  })
  await page.route('**/api/v1/benefits', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })
  await page.route('**/api/v1/funding/accounts', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })
  await page.route('**/api/v1/benefit-skus**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{
        skuId: 'sku-active',
        benefitType: 'COUPON',
        faceValueMinor: 8000,
        currency: 'CNY',
        status: 'ACTIVE',
        enabled: true,
        validityType: 'RELATIVE',
        relativeDays: 7,
        usableWeekdays: [1, 2, 3, 4, 5],
        version: 1,
      }]),
    })
  })
  await page.goto('/designers/benefit')
  const picker = page.getByLabel('已投放 SKU')
  await expect(picker).toBeVisible()
  await picker.scrollIntoViewIfNeeded()
  const box = await picker.boundingBox()
  const viewport = page.viewportSize()
  expect(box).toBeTruthy()
  expect(viewport).toBeTruthy()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual((viewport?.width ?? 0) + 1)
  await expect(page.getByRole('button', { name: '保存策略' })).toBeVisible()
  await expect(page.getByRole('button', { name: '保存' }).first()).toBeVisible()
})

test('referral designer stays a form and does not open publish', async ({ page }) => {
  await page.goto('/designers/referral')
  await expect(page.getByRole('heading', { name: '邀请有礼草稿' })).toBeVisible()
  await expect(page.getByText('裂变发布链未接通')).toBeVisible()
  await expect(page.getByRole('button', { name: '提交审核' })).toBeDisabled()
  await expect(page.getByText(/不预填 3\/5 人档/)).toBeVisible()
  const actions = page.locator('.heading-actions')
  const box = await actions.boundingBox()
  const viewport = page.viewportSize()
  expect(box).toBeTruthy()
  expect(viewport).toBeTruthy()
  expect(box!.x + box!.width).toBeLessThanOrEqual((viewport?.width ?? 0) + 1)
})

test('referral operations page does not invent participants', async ({ page }) => {
  await page.goto('/referral-operations')
  await expect(page.getByRole('heading', { name: '邀请有礼运营台' })).toBeVisible()
  await expect(page.getByText('演示模式', { exact: true })).toBeVisible()
  await expect(page.getByText('数据水位：未知')).toBeVisible()
  await expect(page.getByText('已到账')).toHaveCount(0)
  await page.getByRole('tab', { name: '异常' }).click()
  await expect(page.getByText('异常待接入')).toBeVisible()
})

test('referral operations reads live participants without marking payouts', async ({ page }) => {
  await page.addInitScript(() => {
    window.__MARKETING_CONFIG__ = {
      API_BASE_URL: '',
      DEMO_MODE: false,
      AUTH_MODE: 'DEV',
      ALLOW_DEV_AUTH: true,
      OIDC_AUTHORITY: 'http://localhost:8180/realms/marketing',
      OIDC_CLIENT_ID: 'marketing-console',
      OIDC_SCOPE: 'openid profile email',
    }
  })
  await page.route('**/api/v1/approvals/page?**', async (route) => {
    await route.fulfill({ json: { items: [], nextCursor: null, hasMore: false, status: new URL(route.request().url()).searchParams.get('status') } })
  })
  await page.route('**/api/v1/releases/page?**', async (route) => {
    await route.fulfill({ json: { items: [], nextCursor: null, hasMore: false, state: new URL(route.request().url()).searchParams.get('state') } })
  })
  await page.route('**/api/v1/campaigns', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'campaign', name: '邀请有礼', objective: '裂变', status: 'ACTIVE', createdAt: '2026-09-01T00:00:00Z', campaignType: 'REFERRAL' }]),
    })
  })
  await page.route('**/api/v1/referral-campaigns/campaign/participants**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [{
          participantId: 'p-1',
          campaignId: 'campaign',
          organizationId: 'org',
          shopId: 'shop',
          definitionId: 'def',
          definitionVersion: 1,
          generation: 1,
          state: 'ACTIVE',
          createdAt: '2026-09-01T00:00:00Z',
          validCount: null,
          everQualifiedCount: null,
          progressRevision: null,
        }],
        nextCursor: null,
        asOf: '2026-09-08T04:00:00Z',
        consistency: 'LIVE_DATABASE',
      }),
    })
  })
  await page.goto('/referral-operations?campaignId=campaign')
  await expect(page.getByText('p-1')).toBeVisible()
  await expect(page.getByText('未计算').first()).toBeVisible()
  await expect(page.getByText('已到账')).toHaveCount(0)
})

test('unauthorised identity cannot open release actions', async ({ page }) => {
  await page.addInitScript(() => {
    window.__MARKETING_CONFIG__ = {
      API_BASE_URL: '',
      DEMO_MODE: false,
      AUTH_MODE: 'DEV',
      ALLOW_DEV_AUTH: true,
    }
  })
  await page.route('**/api/v1/**', async (route) => {
    await route.fulfill({ status: 403, contentType: 'application/problem+json', body: JSON.stringify({ title: 'Forbidden', status: 403, detail: 'permission is required: release:read', type: 'about:blank', code: 'PERMISSION_DENIED' }) })
  })
  await page.goto('/releases')
  await expect(page.getByRole('alert')).toContainText('发布列表加载失败')
  await expect(page.getByRole('alert')).toContainText('permission is required')
})

test('journey canvas connects named ports and saves original metadata', async ({ page }) => {
  const graph = {
    definitionId: 'saved-journey-id', dialect: 'JOURNEY_STATE_MACHINE', dialectVersion: '1.2.0',
    nodes: [
      { id: 'trigger', stableTypeId: 'journey.trigger', semanticVersion: '1.0.0', config: {} },
      { id: 'condition', stableTypeId: 'journey.condition', semanticVersion: '1.1.0', config: { field: 'vip', equals: 'true' } },
      { id: 'timer', stableTypeId: 'journey.wait-timer', semanticVersion: '1.0.0', config: { delaySeconds: '5' } },
      { id: 'event', stableTypeId: 'journey.wait-event', semanticVersion: '1.0.0', config: { eventType: 'PAID' } },
      { id: 'original-end', stableTypeId: 'journey.end', semanticVersion: '1.0.0', config: {} },
    ],
    edges: [
      { id: 'entry', sourceNodeId: 'trigger', sourcePort: 'next', targetNodeId: 'condition', targetPort: 'in' },
      { id: 'positive', sourceNodeId: 'condition', sourcePort: 'true', targetNodeId: 'timer', targetPort: 'in' },
      { id: 'wait', sourceNodeId: 'timer', sourcePort: 'elapsed', targetNodeId: 'event', targetPort: 'in' },
      { id: 'finish', sourceNodeId: 'event', sourcePort: 'matched', targetNodeId: 'original-end', targetPort: 'in' },
    ],
    variables: { stateTtlSeconds: '3600', maxStepsPerSignal: '20' }, annotations: { terms: 'approved terms', owner: 'team' },
  }
  const bundle = { definitionId: graph.definitionId, campaignId: 'canvas', version: 4, dialect: graph.dialect, status: 'DRAFT', graph }
  await page.addInitScript(() => {
    window.__MARKETING_CONFIG__ = { API_BASE_URL: '', DEMO_MODE: false, AUTH_MODE: 'DEV', ALLOW_DEV_AUTH: true,
      OIDC_AUTHORITY: 'http://localhost:8180/realms/marketing', OIDC_CLIENT_ID: 'marketing-console', OIDC_SCOPE: 'openid profile email' }
  })
  await page.route('**/api/v1/campaigns', (route) => route.fulfill({ json: [{ id: 'canvas', name: 'Canvas', objective: 'test', status: 'DRAFT', campaignType: 'STANDARD', createdAt: '2026-01-01T00:00:00Z' }] }))
  await page.route('**/api/v1/registries/nodes', (route) => route.fulfill({ json: graph.nodes.map((node) => ({ ...node, dialects: [graph.dialect] })) }))
  await page.route(/\/api\/v1\/definitions\/latest\?/, (route) => route.fulfill({ json: bundle }))
  await page.route('**/api/v1/definitions', (route) => route.fulfill({ json: { ...bundle, version: 5, graph: route.request().postDataJSON().graph } }))
  await page.goto('/designers/journey?campaignId=canvas')
  const handle = (id: string, port: string) => page.locator(`.react-flow__node[data-id="${id}"] .react-flow__handle[data-handleid="${port}"]`)
  await expect(handle('condition', 'false')).toBeVisible()
  await expect(handle('timer', 'elapsed')).toBeVisible()
  await expect(handle('event', 'matched')).toBeVisible()
  await handle('condition', 'false').click()
  await handle('original-end', 'in').click()
  const saved = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/v1/definitions'))
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const body = (await saved).postDataJSON()
  expect(body.graph.nodes).toEqual(graph.nodes)
  expect(body.graph.variables).toEqual(graph.variables)
  expect(body.graph.annotations).toEqual(graph.annotations)
  expect(body.graph.dialectVersion).toEqual(graph.dialectVersion)
  expect(body.graph.definitionId).toEqual(graph.definitionId)
  expect(body.graph.edges).toEqual(expect.arrayContaining(graph.edges))
  expect(body.graph.edges).toContainEqual(expect.objectContaining({ sourceNodeId: 'condition', sourcePort: 'false', targetNodeId: 'original-end', targetPort: 'in' }))
  await expect(page.getByText('已写入版本 v5')).toBeVisible()
})
