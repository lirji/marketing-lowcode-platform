import { useDraftSwitch } from '../../components/useDraftSwitch'
import { useEditProtection } from '../../app/leaveState'
import { iconSize } from '../../components/layoutTokens'
import { useSearchParams } from 'react-router-dom'
import { RecordTable } from '../../components/RecordTable'
import { DateTimePicker } from '../../components/DateTimePicker'
import { FieldHint } from '../../components/FieldHint'
import { Select } from '../../components/Select'
import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react'
import { Badge, Button, EmptyState, Panel, PanelHeader, StateBanner } from '../../components/ui'
import { api } from '../../shared/api/client'
import { problemDetail } from '../../shared/api/problem'
import { useAuth } from '../../shared/auth/useAuth'
import { MAX_COMMERCE_SNAPSHOT_MEMBERS, type AudienceView, type FieldDefinition } from '../../shared/api/schemas'
import { DesignerWorkspace } from './DesignerWorkspace'

type Condition = { id: number; field: string; operator: string; value: string }
type ProfileTarget = { segmentId: string; version: number }
const profileTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Shanghai' })

const UI_OPERATORS = ['=', '!=', '>', '>=', '<', '<=', 'IN'] as const
const ORDERED_VALUE_TYPES: ReadonlySet<string> = new Set(['DECIMAL', 'INSTANT'])
function allowedOperators(valueType?: string): readonly string[] {
  return valueType && ORDERED_VALUE_TYPES.has(valueType) ? UI_OPERATORS : ['=', '!=', 'IN']
}
const TO_API: Record<string, string> = { '=': 'EQ', '!=': 'NE', '>': 'GT', '>=': 'GTE', '<': 'LT', '<=': 'LTE', IN: 'IN' }
const TO_UI: Record<string, string> = { EQ: '=', NE: '!=', GT: '>', GTE: '>=', LT: '<', LTE: '<=', IN: 'IN' }

function toApiOperator(value: string) {
  return TO_API[value] ?? value
}

function toUiOperator(value: string) {
  return TO_UI[value] ?? value
}

function fromAudience(item: AudienceView): Condition[] {
  return (item.rule?.conditions ?? []).map((condition, index) => ({
    id: index + 1,
    field: condition.fieldId,
    operator: toUiOperator(condition.operator),
    value: condition.value,
  }))
}

function toRule(match: 'ALL' | 'ANY', conditions: Condition[]) {
  return {
    match,
    conditions: conditions.map((condition) => ({
      fieldId: condition.field,
      operator: toApiOperator(condition.operator),
      value: condition.value,
    })),
  }
}

function fieldAge(seconds?: number) {
  if (seconds == null) return '—'
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`
  return `${Math.round(seconds / 3600)}h`
}

function fieldOptionsFrom(fields: FieldDefinition[] | undefined) {
  return (fields ?? []).map((item) => ({ id: item.fieldId, label: item.fieldId }))
}

export function AudienceBuilderPage() {
  const [params] = useSearchParams()
  const auth = useAuth()
  const selectedId = params.get('segmentId')?.trim() || ''
  return <AudienceEditor key={`${auth.tenantId}:${auth.subject}:${selectedId}`} selectedId={selectedId} />
}

function AudienceEditor({ selectedId }: { selectedId: string }) {
  const auth = useAuth()
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [segmentId, setSegmentId] = useState('')
  const [version, setVersion] = useState<number>()
  const [conditions, setConditions] = useState<Condition[]>([])
  const [match, setMatch] = useState<'ALL' | 'ANY'>('ALL')
  const [notice, setNotice] = useState('')
  const [selectionError, setSelectionError] = useState('')
  const [hydrated, setHydrated] = useState(false)
  const [savedName, setSavedName] = useState('')
  const [savedRule, setSavedRule] = useState('')
  const pendingSnapshot = useRef<{ target: ProfileTarget; key: string } | undefined>(undefined)
  const canWrite = auth.hasPermission('audience:write')
  const identity = `${auth.tenantId}:${auth.subject}`
  const canRead = !api.demoMode && auth.hasPermission('audience:read')
  const audiences = useQuery({ queryKey: ['audiences', identity], queryFn: api.audiences, enabled: canRead })
  const fields = useQuery({ queryKey: ['fields', identity], queryFn: api.fields, enabled: !api.demoMode && auth.hasPermission('audience-field:read') })
  const profileSource = useQuery({ queryKey: ['audience-profile-source', identity], queryFn: api.audienceProfileSource, enabled: canRead })
  const fieldOptions = fieldOptionsFrom(fields.data)
  const resetDraft = () => {
    setSegmentId('')
    setVersion(undefined)
    setName('')
    setMatch('ALL')
    setConditions([])
    setSavedName('')
    setSavedRule('')
  }
  const applySegment = (item: AudienceView) => {
    setSelectionError('')
    setSegmentId(item.segmentId)
    setVersion(item.version)
    setName(item.name)
    setSavedName(item.name)
    const selectedMatch = item.rule?.match === 'ANY' ? 'ANY' : 'ALL'
    const selectedConditions = fromAudience(item)
    setMatch(selectedMatch)
    setConditions(selectedConditions)
    setSavedRule(JSON.stringify(toRule(selectedMatch, selectedConditions)))
  }

  useEffect(() => {
    if (hydrated || api.demoMode) {
      if (api.demoMode && !hydrated) setHydrated(true)
      return
    }
    if (audiences.isPending || audiences.isError) return
    const selected = selectedId ? audiences.data?.find((item) => item.segmentId === selectedId || item.businessNo === selectedId) : audiences.data?.[0]
    if (selected) applySegment(selected)
    else if (selectedId) setSelectionError('所选人群不存在或当前身份无权访问，请从已保存版本中重新选择。')
    setHydrated(true)
  }, [audiences.data, audiences.isPending, audiences.isError, hydrated, selectedId])

  const update = (id: number, key: keyof Condition, value: string) => setConditions((items) => items.map((item) => {
    if (item.id !== id) return item
    const updated = { ...item, [key]: value }
    if (key === 'field' && !allowedOperators(fields.data?.find((field) => field.fieldId === value)?.valueType).includes(item.operator)) updated.operator = '='
    return updated
  }))
  const save = useMutation({
    mutationFn: api.createAudience,
    onSuccess: (value, input) => {
      setSegmentId(value.segmentId)
      setVersion(value.version)
      setSavedName(input.name)
      setSavedRule(JSON.stringify(input.rule))
      setNotice(`已写入 ${value.businessNo ?? value.segmentId} v${value.version}`)
      void queryClient.invalidateQueries({ queryKey: ['audiences'] })
    },
  })
  const estimate = useMutation({
    mutationFn: (target: ProfileTarget) => api.audienceProfileEstimate(target.segmentId, target.version),
  })
  const snapshot = useMutation({
    mutationFn: ({ target, key }: { target: ProfileTarget; key: string }) => api.audienceProfileSnapshot(target.segmentId, target.version, key),
    onSuccess: () => { pendingSnapshot.current = undefined },
  })
  const sameTarget = (target?: ProfileTarget) => target?.segmentId === segmentId && target.version === version
  const currentRule = toRule(match, conditions)
  const configured = profileSource.data?.enabled === true
  const supported = conditions.length > 0 && conditions.every((condition) => profileSource.data?.fieldIds.includes(condition.field))
  const clean = !!segmentId && version !== undefined && !selectionError && JSON.stringify(currentRule) === savedRule
  const busy = save.isPending || estimate.isPending || snapshot.isPending
  const changed = name !== savedName || (savedRule ? JSON.stringify(currentRule) !== savedRule : !!conditions.length || match !== 'ALL')
  useEditProtection(changed, save.isPending || snapshot.isPending)
  const { switchTo, dialog } = useDraftSwitch(changed, busy)
  const canCompute = configured && supported && clean && !busy
  const shownEstimate = clean && sameTarget(estimate.variables) ? estimate.data : undefined
  const shownSnapshot = clean && sameTarget(snapshot.variables?.target) ? snapshot.data : undefined
  const fieldMeta = (fieldId: string) => fields.data?.find((item) => item.fieldId === fieldId)

  return <DesignerWorkspace
    eyebrow="低代码设计"
    title={name.trim() || '新人群'}
    description="保存圈选规则与字段用途；真实人群的计算需要已接入的画像来源。"
    meta={version ? `v${version}` : undefined}
    actions={<>
      <Button disabled={!canCompute || !auth.hasPermission('audience:preview')} onClick={() => {
        if (version !== undefined) estimate.mutate({ segmentId, version })
      }}><Eye size={iconSize.control} />预估人数</Button>
      <Button disabled={!canCompute || !auth.hasPermission('audience:snapshot')} onClick={() => {
        if (version === undefined) return
        const target = { segmentId, version }
        const operation = pendingSnapshot.current
        const key = operation && sameTarget(operation.target) ? operation.key : crypto.randomUUID()
        pendingSnapshot.current = { target, key }
        snapshot.mutate({ target, key })
      }}><ShieldCheck size={iconSize.control} />保存快照</Button>
      {!api.demoMode && canWrite && <Button tone="primary" disabled={busy || !name.trim() || Boolean(selectionError)} onClick={() => save.mutate({
        segmentId: segmentId || undefined, name, rule: currentRule,
      })}><Save size={iconSize.control} />保存规则</Button>}
    </>}
    notices={<>
      {dialog}
      {selectionError && <StateBanner tone="error" title="无法打开所选人群" detail={selectionError} />}
      {canRead && profileSource.data?.enabled === false && <StateBanner tone="info" title="画像来源尚未接入" detail="当前租户可以保存圈选规则。开通商城会员画像后可预估人数和生成快照。" />}
      {profileSource.isError && <StateBanner tone="error" title="画像来源状态加载失败" detail={problemDetail(profileSource.error)} action={<Button type="button" disabled={profileSource.isFetching} onClick={() => void profileSource.refetch()}>重试加载</Button>} />}
      {clean && estimate.isError && sameTarget(estimate.variables) && <StateBanner tone="error" title="人数预估失败" detail={problemDetail(estimate.error)} />}
      {clean && snapshot.isError && sameTarget(snapshot.variables?.target) && <StateBanner tone="error" title="快照保存失败" detail={problemDetail(snapshot.error)} />}
      {notice && <StateBanner tone="success" title="已写入控制面" detail={notice} />}
      {audiences.isError && <StateBanner tone="error" title="人群加载失败" detail={problemDetail(audiences.error)} action={<Button type="button" disabled={audiences.isFetching} onClick={() => void audiences.refetch()}>重试加载</Button>} />}
      {fields.isError && <StateBanner tone="error" title="字段目录加载失败" detail={problemDetail(fields.error)} action={<Button type="button" disabled={fields.isFetching} onClick={() => void fields.refetch()}>重试加载</Button>} />}
      {save.isError && <StateBanner tone="error" title="保存失败" detail={problemDetail(save.error)} />}
    </>}
  >
    {!api.demoMode && <Panel className="form-grid designer-fields">
      <label className="field"><span>人群名称</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="未命名人群" /></label>
      <label className="field"><span>已保存版本</span>
        <Select aria-label="已保存版本" disabled={busy} value={segmentId} onChange={(event) => {
          const item = (audiences.data ?? []).find((row) => row.segmentId === event.target.value)
          switchTo(item?.name || '新人群', () => {
            setNotice('')
            if (item) applySegment(item)
            else resetDraft()
          })
        }}>
          <option value="">新人群（保存后分配）</option>
          {(audiences.data ?? []).map((item) => <option key={item.segmentId} value={item.segmentId}>{item.name} · {item.businessNo ?? item.segmentId} v{item.version}</option>)}
        </Select>
      </label>
    </Panel>}
    <div className="designer-content">
      <Panel className="condition-panel"><PanelHeader eyebrow="条件树" title="圈选规则" aside={<div className="segmented"><button className={match === 'ALL' ? 'active' : ''} onClick={() => setMatch('ALL')}>同时满足</button><button className={match === 'ANY' ? 'active' : ''} onClick={() => setMatch('ANY')}>任一满足</button></div>} />
        <div className="condition-group">
          <div className="group-rail"><span>{match === 'ALL' ? 'AND' : 'OR'}</span></div>
          <div className="condition-list">
            {conditions.length === 0 ? <EmptyState title="还没有圈选条件" detail={fieldOptions.length ? '从已注册字段添加条件，保存后才会写入控制面。' : '暂无已注册字段，字段目录加载完成前无法添加条件。'} /> : conditions.map((condition, index) => <div className="condition-row" key={condition.id}>
              <span>{index + 1}</span>
              <Select className="condition-field" aria-label={`条件 ${index + 1} 字段`} value={condition.field} onChange={(event) => update(condition.id, 'field', event.target.value)}>
                {fieldOptions.map((field) => <option key={field.id} value={field.id}>{field.label}</option>)}
                {fieldOptions.some((field) => field.id === condition.field) ? null : condition.field ? <option value={condition.field}>{condition.field}</option> : null}
              </Select>
              <Select className="condition-operator" aria-label={`条件 ${index + 1} 算子`} value={condition.operator} onChange={(event) => update(condition.id, 'operator', event.target.value)}>
                {allowedOperators(fieldMeta(condition.field)?.valueType).map((item) => <option key={item}>{item}</option>)}
                {!allowedOperators(fieldMeta(condition.field)?.valueType).includes(condition.operator) && <option value={condition.operator}>{condition.operator}（当前字段不支持）</option>}
              </Select>
              <div className="condition-value">
                {fieldMeta(condition.field)?.valueType === 'INSTANT' ? <div className="condition-instants">
                  {(condition.operator === 'IN' ? condition.value.split(',') : [condition.value]).map((instant, valueIndex, values) => <div className="instant-entry" key={valueIndex}>
                    <DateTimePicker label={`条件 ${index + 1} 时间 ${valueIndex + 1}`} describedBy={`condition-${condition.id}-hint`} value={instant.trim()} onChange={(value) => update(condition.id, 'value', values.map((existing, i) => i === valueIndex ? value : existing).join(','))} />
                    {condition.operator === 'IN' && values.length > 1 && <button type="button" aria-label={`删除条件 ${index + 1} 时间 ${valueIndex + 1}`} onClick={() => update(condition.id, 'value', values.filter((_, i) => i !== valueIndex).join(','))}><Trash2 size={iconSize.inline} /></button>}
                  </div>)}
                  {condition.operator === 'IN' && <button className="row-action" type="button" onClick={() => update(condition.id, 'value', `${condition.value},`)}>添加时间</button>}
                </div> : <input aria-label={`条件 ${index + 1} 值`} aria-describedby={`condition-${condition.id}-hint`} value={condition.value} onChange={(event) => update(condition.id, 'value', event.target.value)} />}
              </div>
              <Badge tone={fieldMeta(condition.field)?.classification === 'PERSONAL' || fieldMeta(condition.field)?.classification === 'SENSITIVE' ? 'warn' : 'neutral'}>{fieldAge(fieldMeta(condition.field)?.maxAgeSeconds)}</Badge>
              <button aria-label={`删除条件 ${index + 1}`} onClick={() => setConditions((items) => items.filter((item) => item.id !== condition.id))}><Trash2 size={iconSize.inline} /></button>
              <FieldHint id={`condition-${condition.id}-hint`}>{fieldMeta(condition.field)?.valueType === 'INSTANT' ? '按北京时间选择；多个时间表示满足其中任意一个。' : condition.operator === 'IN' ? '多个候选值用英文逗号分隔，例如 GOLD,PLUS。' : fieldMeta(condition.field)?.valueType === 'BOOLEAN' ? '填写 true（是）或 false（否）。' : fieldMeta(condition.field)?.valueType === 'DECIMAL' ? '填写数值，按所选字段的业务单位计算。' : '填写与所选字段匹配的值，例如会员等级 GOLD。'}</FieldHint>
            </div>)}
          </div>
        </div>
        <Button tone="ghost" disabled={!fieldOptions[0]?.id} title={fieldOptions[0]?.id ? '添加条件' : '暂无已注册字段'} onClick={() => {
          const fieldId = fieldOptions[0]?.id
          if (!fieldId) return
          setConditions((items) => [...items, { id: Date.now(), field: fieldId, operator: '=', value: '' }])
        }}><Plus size={iconSize.inline} />添加条件</Button>
        <p className="muted">排除集尚未接入控制面，不会显示虚构快照。</p>
      </Panel>
      <aside className="designer-content">
        <Panel>
          <PanelHeader title="人群预估" aside={configured ? <Badge tone="good">商城会员画像</Badge> : undefined} />
          {estimate.isPending && <p role="status">正在读取商城会员画像…</p>}
          {shownEstimate && <p>{shownEstimate.memberCount.toLocaleString('zh-CN')} 人 · 数据时间 {profileTime.format(new Date(shownEstimate.asOf))}</p>}
          {shownEstimate && shownEstimate.memberCount > MAX_COMMERCE_SNAPSHOT_MEMBERS && <p className="field-hint">本次预估人数已超过同步快照的 {MAX_COMMERCE_SNAPSHOT_MEMBERS.toLocaleString('zh-CN')} 人上限。</p>}
          {configured && !clean && <p>保存当前规则后可预估人数和生成快照。</p>}
          {configured && clean && !supported && <p>商城画像当前支持会员等级字段，调整圈选规则后重试。</p>}
          {shownSnapshot && <p role="status">已保存快照 {shownSnapshot.businessNo ?? shownSnapshot.snapshotId}，共 {shownSnapshot.memberCount.toLocaleString('zh-CN')} 人，有效至 {profileTime.format(new Date(shownSnapshot.expiresAt))}。</p>}
        </Panel>
        <Panel><PanelHeader title="字段来源与用途" /><LiveProvenance fields={fields.data ?? []} used={conditions.map((item) => item.field)} /></Panel>
      </aside>
    </div>
  </DesignerWorkspace>
}

function LiveProvenance({ fields, used }: { fields: FieldDefinition[]; used: string[] }) {
  const rows = used.map((fieldId) => fields.find((item) => item.fieldId === fieldId) ?? { fieldId, classification: 'UNKNOWN' })
  if (rows.length === 0) return <EmptyState title="没有引用字段" detail="添加条件后显示字段治理信息。" />
  return <RecordTable label="字段来源" columns={['字段 ID', '所属方', '分类', '最大有效期', '数据来源']}>{rows.map((item) => <tr key={item.fieldId}><td>{item.fieldId}</td><td>{item.owner ?? '—'}</td><td><Badge tone={item.classification === 'PERSONAL' || item.classification === 'SENSITIVE' ? 'warn' : 'good'}>{item.classification ?? '—'}</Badge></td><td>{fieldAge(item.maxAgeSeconds)}</td><td>{item.provenance ?? '已注册'}</td></tr>)}</RecordTable>
}
