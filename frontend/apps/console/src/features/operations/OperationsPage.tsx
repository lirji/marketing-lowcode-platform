import { iconSize } from '../../components/layoutTokens'
import { displayDiagnosticJson } from '../../components/dateTime'
import { RecordTable, RecordTime } from '../../components/RecordTable'
import { FieldHint } from '../../components/FieldHint'
import { Select } from '../../components/Select'
import { useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, RefreshCw, Search, ShieldCheck, TriangleAlert } from 'lucide-react'
import { api } from '../../shared/api/client'
import { Badge, Button, DemoBanner, EmptyState, Modal, PageHeader, Panel, PanelHeader, StateBanner } from '../../components/ui'
import { problemDetail } from '../../shared/api/problem'
import { useAuth } from '../../shared/auth/useAuth'
import { MAX_SUBSIDY_ORDER_ID_LENGTH, type TraceView } from '../../shared/api/schemas'
import { releaseScopeKey } from '../../shared/api/useReleasePages'
import { PageTabs } from '../../components/PageTabs'
import { AwardIntentsPanel } from './AwardIntentsPanel'
import { SubsidyPostingsPanel } from './SubsidyPostingsPanel'

const PREVIEW_DETAIL = '当前为静态预览。连接营销服务后可查询已保存的记录及其实际结果。'
const ORDER_TRACE_KIND = 'order'

function PreviewPanel({ title }: { title: string }) {
  return <Panel><EmptyState title={`${title}需要连接服务`} detail={PREVIEW_DETAIL} /></Panel>
}

const tabs = ['全链路查询', 'Journey 实例', '触达记录', '发放', 'DLQ / 隔离区', '资金对账'] as const

function tabFromQuery(tab: string | null): (typeof tabs)[number] | undefined {
  if (tab === 'awards') return '发放'
  if (tab === 'funding') return '资金对账'
  return undefined
}

export function OperationsPage() {
  const auth = useAuth()
  const [params, setParams] = useSearchParams()
  const { state: returnState } = useLocation()
  const [active, setActive] = useState<(typeof tabs)[number]>(tabFromQuery(params.get('tab')) ?? '全链路查询')
  const visibleTabs = tabs.filter((tab) => {
    if (tab === '全链路查询' || tab === '发放') return auth.hasPermission('trace:read')
    if (tab === 'Journey 实例') return auth.hasPermission('journey:read')
    if (tab === '触达记录') return auth.hasPermission('contact:read')
    if (tab === 'DLQ / 隔离区') return auth.hasPermission('event:read')
    return auth.hasPermission('funding:reconcile')
  })
  const selected = tabFromQuery(params.get('tab')) ?? active
  const current = visibleTabs.includes(selected) ? selected : visibleTabs[0]
  const selectTab = (tab: (typeof tabs)[number]) => {
    setActive(tab)
    const next = new URLSearchParams(params)
    if (tab === '发放') next.set('tab', 'awards')
    else if (tab === '资金对账') next.set('tab', 'funding')
    else next.delete('tab')
    setParams(next, { replace: true, state: returnState })
  }
  return <div className="workspace operations-page"><PageHeader eyebrow="运营与客服" title="运营与客服" description="决策、报价、权益预占、旅程、触达与转化轨迹默认脱敏，并保留稳定原因码。" actions={<Button disabled title="敏感字段访问需独立工单接口"><ShieldCheck size={iconSize.control} />敏感字段访问</Button>} /><DemoBanner /><PageTabs label="运营查询分类" items={visibleTabs.map((tab) => ({ value: tab, label: tab }))} value={current} onChange={selectTab}>
    {current === '全链路查询' && <TraceSearch postingScope={auth.hasPermission('funding:reconcile') ? releaseScopeKey(auth) : undefined}
      initialKind={params.get('traceKind') === ORDER_TRACE_KIND ? ORDER_TRACE_KIND : 'request'} />}
    {current === 'Journey 实例' && <JourneyInstances />}
    {current === '触达记录' && <ContactAttempts />}
    {current === '发放' && <AwardIntentsPanel />}
    {current === 'DLQ / 隔离区' && <DeadLetters />}
    {current === '资金对账' && <div className="funding-reconciliation-panels"><ReconciliationPanel /><SubsidyPostingsPanel /></div>}
  </PageTabs></div>
}

const traceQueries = {
  request: { label: '请求 ID（Request ID）', placeholder: '填写完整请求 ID', hint: '请求 ID 标识一次营销处理请求，可在业务调用回执中获取。', lookup: api.traceByRequest },
  quote: { label: '报价单号', placeholder: '填写完整报价单号', hint: '可使用报价单号或历史报价引用。', lookup: api.traceByQuote },
  order: { label: '订单 ID（Order ID）', placeholder: '填写完整订单 ID', hint: '订单 ID 是订单系统中的唯一编号。', lookup: api.traceByOrder },
}
type TraceQueryKind = keyof typeof traceQueries

export function TraceSearch({ initialKind = 'request', postingScope }: {
  initialKind?: TraceQueryKind; postingScope?: string
} = {}) {
  const [kind, setKind] = useState<TraceQueryKind>(initialKind)
  const [searchId, setSearchId] = useState('')
  const trace = useMutation({
    mutationFn: ({ id, kind: queryKind }: { id: string; kind: TraceQueryKind }) => traceQueries[queryKind].lookup(id),
  })
  const runSearch = () => {
    const id = searchId.trim()
    if (!id || api.demoMode) return
    trace.mutate({ id, kind })
  }
  if (api.demoMode) return <PreviewPanel title="营销轨迹" />
  return <div id="tab-全链路查询" role="tabpanel">
    <StateBanner tone="info" title="营销业务轨迹查询" detail="按报价单号、完整请求或订单 ID 查询营销处理记录；跨服务链路追踪请使用已部署的观测平台。" />
    <Panel className="ops-search"><div className="lookup">
      <label><span className="sr-only">查询类型</span><Select value={kind} onChange={(event) => {
        setKind(event.target.value as TraceQueryKind)
        trace.reset()
      }}>{Object.entries(traceQueries).map(([value, query]) => <option key={value} value={value}>{query.label}</option>)}</Select></label>
      <label><Search size={iconSize.control} /><span className="sr-only">查询值</span><input placeholder={traceQueries[kind].placeholder} aria-describedby="trace-search-hint" value={searchId} onChange={(event) => setSearchId(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && runSearch()} /></label>
      <Button tone="primary" onClick={runSearch} disabled={!searchId.trim()}>查询</Button>
    </div><FieldHint id="trace-search-hint">{traceQueries[kind].hint} 按完整 ID 精确查询。</FieldHint></Panel>
    {trace.isPending && <StateBanner tone="info" title="正在查询轨迹" detail={`正在查询 ${trace.variables.id}，请稍候。`} />}
    {trace.isError && <StateBanner tone="error" title="轨迹查询失败" detail={problemDetail(trace.error)} />}
    {trace.isSuccess && (
      trace.data ? <TraceResult requestId={trace.variables.id} live={trace.data}
        posting={postingScope && trace.variables.kind === ORDER_TRACE_KIND && Array.from(trace.variables.id).length <= MAX_SUBSIDY_ORDER_ID_LENGTH
          ? { postingScope, postingOrderId: trace.variables.id } : undefined} />
        : <EmptyState title="未找到轨迹" detail="该 ID 暂无可用轨迹，请核对完整 ID 后重试。" />
    )}
  </div>
}

function TraceResult({ requestId, live, posting }: {
  requestId: string; live: TraceView; posting?: { postingScope: string; postingOrderId: string }
}) {
  const events = (live.events ?? []).map((event) => [event.at ?? live.createdAt ?? '', event.type, event.title ?? event.type, event.detail ?? ''])
  return <div className="trace-layout"><Panel><PanelHeader title="营销轨迹" aside={posting
    ? <Link className="button secondary" to="/operations?tab=funding" state={posting}>查看该订单补贴流水</Link>
    : <Badge tone="good">API</Badge>} /><div className="trace-id"><span>Request</span><code>{live.requestId ?? requestId}</code><button type="button" aria-label="复制 Request ID" onClick={() => void navigator.clipboard.writeText(live.requestId ?? requestId)}><Copy size={iconSize.inline} /></button><span>Subject</span><code>{live.maskedSubject ?? '—'}</code></div>
    <dl className="trace-summary"><div><dt>{live.businessNo ? '报价单号' : '轨迹编号'}</dt><dd>{live.businessNo ?? live.traceId ?? '—'}{live.businessNo && <button type="button" aria-label="复制报价单号" onClick={() => void navigator.clipboard.writeText(live.businessNo!)}><Copy size={iconSize.inline} /></button>}</dd></div><div><dt>Generation</dt><dd>{live.generation ?? '—'}</dd></div><div><dt>耗时</dt><dd>{live.durationMicros != null ? `${(live.durationMicros / 1000).toFixed(1)}ms` : '—'}</dd></div><div><dt>Terms</dt><dd>{live.termsVersion || '未提供'}</dd></div></dl>
    {events.length === 0 ? <EmptyState title="没有逐步事件" detail="当前轨迹只有摘要字段，events 为空。" /> : <RecordTable label="轨迹事件" columns={['事件时间（北京时间）', '事件类型', '事件标题', '事件详情']}>{events.map(([time, type, title, detail], index) => <tr key={`${index}-${type}`}><td><RecordTime value={time} /></td><td>{type}</td><td>{title}</td><td>{detail || '—'}</td></tr>)}</RecordTable>}
  </Panel><aside><Panel><PanelHeader title="候选与裁决" /><pre className="trace-json">{displayDiagnosticJson({ candidates: live.candidates ?? {}, pricing: live.pricing ?? {} })}</pre></Panel></aside></div>
}

function JourneyInstances() {
  const [enrollmentId, setEnrollmentId] = useState('')
  const list = useQuery({ queryKey: ['enrollments'], queryFn: () => api.enrollments(), enabled: !api.demoMode })
  const lookup = useMutation({ mutationFn: api.enrollment })
  if (api.demoMode) return <PreviewPanel title="Journey 实例" />
  const items = lookup.data ? [lookup.data] : (list.data ?? [])
  return <Panel><PanelHeader title="Journey 实例" aside={<Button onClick={() => void list.refetch()} disabled={list.isFetching}><RefreshCw size={iconSize.inline} />刷新</Button>} />
    <div className="lookup"><label><Search size={iconSize.control} /><span className="sr-only">旅程实例 ID（Enrollment ID）</span><input value={enrollmentId} onChange={(event) => setEnrollmentId(event.target.value)} aria-describedby="enrollment-search-hint" placeholder="填写完整旅程实例 ID" /></label><Button tone="primary" onClick={() => lookup.mutate(enrollmentId.trim())} disabled={!enrollmentId.trim() || lookup.isPending}>查询</Button></div><FieldHint id="enrollment-search-hint">对应下方列表的旅程实例 ID，填写完整值可精确查询该条记录。</FieldHint>
    {list.isError && <StateBanner tone="error" title="实例列表加载失败" detail={problemDetail(list.error)} />}
    {lookup.isError && <StateBanner tone="error" title="实例查询失败" detail={problemDetail(lookup.error)} />}
    {items.length === 0 ? <EmptyState title="没有 Journey 实例" detail="可输入旅程实例 ID 查询单条记录。" /> : <RecordTable label="Journey 实例" columns={['旅程 ID', '旅程实例 ID', '当前节点 ID', '状态', '旅程版本', '主体标识（脱敏）', '是否重复', '投影时间（北京时间）']}>
      {items.map((item) => <tr key={item.enrollmentId}><td>{item.journeyId}</td><td>{item.businessNo ?? item.enrollmentId}</td><td>{item.currentNodeId ?? '—'}</td><td><Badge tone={item.status === 'FAILED' ? 'danger' : item.status === 'COMPLETED' ? 'good' : 'info'}>{item.status}</Badge></td><td>{item.journeyVersion}</td><td>{mask(item.subjectToken)}</td><td>{item.duplicate === undefined ? '未知' : item.duplicate ? '是' : '否'}</td><td><RecordTime value={item.projectedAt} /></td></tr>)}
    </RecordTable>}
  </Panel>
}

function ContactAttempts() {
  const [contactKey, setContactKey] = useState('')
  const list = useQuery({ queryKey: ['contacts'], queryFn: () => api.contacts(), enabled: !api.demoMode })
  const lookup = useMutation({ mutationFn: api.contact })
  if (api.demoMode) return <PreviewPanel title="触达记录" />
  const items = lookup.data ? [lookup.data] : (list.data ?? [])
  return <Panel><PanelHeader title="触达投递记录" aside={<Button onClick={() => void list.refetch()} disabled={list.isFetching}><RefreshCw size={iconSize.inline} />刷新</Button>} />
    <div className="lookup"><label><Search size={iconSize.control} /><span className="sr-only">触达编号</span><input value={contactKey} onChange={(event) => setContactKey(event.target.value)} aria-describedby="contact-search-hint" placeholder="填写完整触达编号" /></label><Button tone="primary" onClick={() => lookup.mutate(contactKey.trim())} disabled={!contactKey.trim() || lookup.isPending}>查询</Button></div><FieldHint id="contact-search-hint">可使用触达编号、原触达编号或渠道请求键精确查询。</FieldHint>
    {list.isError && <StateBanner tone="error" title="触达列表加载失败" detail={problemDetail(list.error)} />}
    {lookup.isError && <StateBanner tone="error" title="触达查询失败" detail={problemDetail(lookup.error)} />}
    {items.length === 0 ? <EmptyState title="没有触达记录" detail="可按完整编号查询历史触达。" /> : <RecordTable label="触达记录" columns={['触达编号', '状态', '服务商响应码', '服务商请求 ID', '更新时间（北京时间）']}>
      {items.map((item) => <tr key={item.contactId}><td>{item.businessNo ?? item.contactId}</td><td><Badge tone={item.state === 'DELIVERED' ? 'good' : item.state === 'FAILED' ? 'danger' : 'warn'}>{item.state}</Badge></td><td>{item.providerCode ?? '—'}</td><td>{item.providerRequestId ?? '—'}</td><td><RecordTime value={item.updatedAt} /></td></tr>)}
    </RecordTable>}
  </Panel>
}

function DeadLetters() {
  const auth = useAuth()
  const queryClient = useQueryClient()
  const [confirmId, setConfirmId] = useState<string>()
  const [number, setNumber] = useState('')
  const [filter, setFilter] = useState('')
  const receipt = useMutation({ mutationFn: api.eventReceipt })
  const items = useQuery({ queryKey: ['quarantine', filter], queryFn: () => api.quarantine(filter), enabled: !api.demoMode && auth.hasPermission('event:read') })
  const replay = useMutation({
    mutationFn: api.replayQuarantine,
    onSuccess: () => { setConfirmId(undefined); void queryClient.invalidateQueries({ queryKey: ['quarantine'] }) },
  })
  if (api.demoMode) return <PreviewPanel title="隔离消息" />
  return <>
    {items.isError && <StateBanner tone="error" title="隔离区加载失败" detail={problemDetail(items.error)} />}
    <Panel><PanelHeader title="隔离消息" aside={<Button onClick={() => void items.refetch()} disabled={items.isFetching}><RefreshCw size={iconSize.inline} />刷新</Button>} />
      <form className="lookup" onSubmit={(event) => { event.preventDefault(); setFilter(number.trim()); receipt.reset() }}>
        <input aria-label="隔离编号或回执号" placeholder="输入完整隔离编号或回执号" value={number} onChange={(event) => setNumber(event.target.value)} />
        <Button tone="primary" type="submit">筛选隔离消息</Button>
        <Button type="button" disabled={!number.trim() || receipt.isPending || !auth.hasPermission('event:read')}
          onClick={() => receipt.mutate(number.trim())}>查回执</Button>
      </form>
      {receipt.data && <dl className="trace-summary"><div><dt>回执号</dt><dd>{receipt.data.businessNo ?? receipt.data.receiptId}</dd></div>
        <div><dt>状态</dt><dd>{receipt.data.status}</dd></div><div><dt>原因</dt><dd>{receipt.data.reasonCode || '—'}</dd></div>
        <div><dt>接收时间</dt><dd><RecordTime value={receipt.data.ingestedAt} /></dd></div></dl>}
      {receipt.isError && <StateBanner tone="error" title="回执查询失败" detail={problemDetail(receipt.error)} />}
      {(items.data ?? []).length === 0 ? <EmptyState title="没有隔离消息" detail="隔离区为空，或当前身份缺少 event:read。" /> : <RecordTable label="隔离消息" columns={['隔离编号', '回执号', '原因码', '状态', '创建时间（北京时间）', '重放时间（北京时间）', '操作']} actions>
        {(items.data ?? []).map((item) => <tr key={item.quarantineId}><td>{item.businessNo ?? item.quarantineId}</td><td>{item.receiptBusinessNo ?? item.receiptId ?? '—'}</td><td>{item.reasonCode}</td><td><Badge tone={item.state === 'REPLAYED' ? 'good' : 'warn'}>{item.state}</Badge></td><td><RecordTime value={item.createdAt} /></td><td><RecordTime value={item.replayedAt} /></td><td><Button disabled={!auth.hasPermission('event:replay')} title={auth.hasPermission('event:replay') ? '重放此消息' : '缺少 event:replay 权限'} onClick={() => setConfirmId(item.businessNo ?? item.quarantineId)}>重放</Button></td></tr>)}
      </RecordTable>}
    </Panel>
    {confirmId && <Modal title="重放隔离消息" description={confirmId} onClose={() => setConfirmId(undefined)}>
      <div className="danger-confirm">
        <p>重放仍会经过 schema 与同意校验，不会绕过资金不变量。</p>
        {replay.isError && <StateBanner tone="error" title="重放失败" detail={problemDetail(replay.error)} />}
        <footer className="action-bar action-bar--end modal-actions">
          <Button onClick={() => setConfirmId(undefined)}>取消</Button>
          <Button tone="danger" disabled={replay.isPending} onClick={() => replay.mutate(confirmId)}>确认重放</Button>
        </footer>
      </div>
    </Modal>}
  </>
}

export function ReconciliationPanel() {
  const reconcile = useQuery({ queryKey: ['reconciliation'], queryFn: api.reconciliation, enabled: !api.demoMode })
  if (api.demoMode) return <PreviewPanel title="资金对账" />
  if (reconcile.isError) return <StateBanner tone="error" title="对账失败" detail={problemDetail(reconcile.error)} />
  if (!reconcile.data) return <EmptyState title="正在核对资金守恒" detail="读取 /api/v1/funding/reconciliation。" />
  return <Panel className="reconciliation-report">
    <PanelHeader eyebrow="账本核对" title={reconcile.data.balanced ? '本货主资金守恒成立' : '存在不变量差异'} aside={<Badge tone={reconcile.data.balanced ? 'good' : 'danger'}>{reconcile.data.balanced ? 'PASS' : `${reconcile.data.violations.length} VIOLATIONS`}</Badge>} />
    <dl className="reconciliation-summary">
      <div><dt>Ledger movement</dt><dd>{reconcile.data.ledgerMovement ?? '—'}</dd></div>
      <div><dt>核对时间（北京时间）</dt><dd><RecordTime value={reconcile.data.checkedAt} /></dd></div>
    </dl>
    {reconcile.data.violations.length > 0
      ? <ol className="reconciliation-violations" aria-label="全部对账差异">{reconcile.data.violations.map((violation, index) => <li key={`${index}-${violation}`}><TriangleAlert size={iconSize.control} /><span>{violation}</span></li>)}</ol>
      : <StateBanner tone="success" title="未发现差异" detail="本次校验返回 violations=[]。" />}
    <p className="reconciliation-footnote">有差异请按业务键到权益账本或流程实例继续排查；对账只报告差异，不执行补发。</p>
  </Panel>
}

function mask(value?: string) {
  if (!value) return '—'
  return value.length <= 8 ? value : `${value.slice(0, 6)}…`
}
