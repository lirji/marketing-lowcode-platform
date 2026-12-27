import { iconSize } from '../../components/layoutTokens'
import { FieldHint } from '../../components/FieldHint'
import { Select } from '../../components/Select'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, LoaderCircle, PackageCheck, RefreshCw } from 'lucide-react'
import { Badge, Button, Modal, StateBanner } from '../../components/ui'
import { api, ApiProblem } from '../../shared/api/client'
import { problemDetail } from '../../shared/api/problem'
import { useAuth } from '../../shared/auth/useAuth'
import { releaseScopeKey } from '../../shared/api/useReleasePages'
import { approvalScopeKey, APPROVAL_STATUS, useApprovalPages } from '../../shared/api/useApprovalPages'
import { ReleaseState } from '../../shared/api/schemas'
import type { ApprovalView, ArtifactReference, DefinitionBundle, ReleaseView } from '../../shared/api/schemas'
import { benefitReferences } from '../../shared/model/offerGraphReferences'

type RuntimeChoice = {
  runtime: 'decision' | 'journey'
  format: 'OFFER_POLICY' | 'JOURNEY_PLAN'
}

const RELEASE_ACK_POLL_MS = 2_000

const STAGE_PROBLEM_HINTS: Record<string, string> = {
  RELEASE_NOT_APPROVED: '审核尚未完成，请回到治理中心补齐审核。',
  APPROVAL_CASE_INVALID: '所选审核单不属于这个冻结版本，请重新选择。',
  BENEFIT_RELEASE_UNBOUND: 'Offer 尚未绑定可发布的权益版本，请回权益编辑器修正。',
  BENEFIT_RELEASE_NOT_ACTIVE: '引用的权益版本不是 ACTIVE，请回权益编辑器修正。',
  BENEFIT_RELEASE_NOT_FOUND: '引用的权益版本不存在，请回权益编辑器重新绑定。',
  SKU_NOT_ACTIVE: '权益 SKU 不再是 ACTIVE，请回权益编辑器刷新并重新选择。',
  BENEFIT_SKU_TYPE_MISMATCH: '策略类型与 SKU 类型不一致，请回权益编辑器修正。',
  ARTIFACT_DEFINITION_MISMATCH: '编译产物不属于所选定义，请重新编译。',
  ARTIFACT_SOURCE_MISMATCH: '冻结图已变化，请重新读取定义并编译。',
  ARTIFACT_SIGNATURE_INVALID: '编译器签名不可信，请停止发布并检查密钥。',
}

function releaseChoice(dialect: string): RuntimeChoice | undefined {
  if (dialect === 'OFFER_DECISION_DAG') return { runtime: 'decision', format: 'OFFER_POLICY' }
  if (dialect === 'JOURNEY_STATE_MACHINE') return { runtime: 'journey', format: 'JOURNEY_PLAN' }
  return undefined
}

function problemHint(error: unknown): string {
  if (error instanceof ApiProblem && error.code && STAGE_PROBLEM_HINTS[error.code]) {
    return `${error.code}：${STAGE_PROBLEM_HINTS[error.code]}`
  }
  return problemDetail(error)
}

type ReleaseWizardProps = { open: boolean; onClose: () => void; onRequestActivate: (release: ReleaseView) => void }
export function ReleaseWizard(props: ReleaseWizardProps) {
  const auth = useAuth()
  return <ScopedReleaseWizard key={approvalScopeKey(auth)} {...props} />
}

function ScopedReleaseWizard({ open, onClose, onRequestActivate }: ReleaseWizardProps) {
  const auth = useAuth()
  const queryClient = useQueryClient()
  const [caseId, setCaseId] = useState('')
  const [environment, setEnvironment] = useState('local')
  const [cell, setCell] = useState('cell-a')
  const [namespace, setNamespace] = useState('main')
  const [compileKey, setCompileKey] = useState(() => crypto.randomUUID())
  const [stageKey, setStageKey] = useState(() => crypto.randomUUID())

  const approvals = useApprovalPages(APPROVAL_STATUS.APPROVED, open && auth.hasPermission('definition:read'))
  const approved = approvals.items
  const selected = approved.find((item) => item.caseId === caseId)
  const definition = useQuery({
    queryKey: ['definition-version', approvalScopeKey(auth), selected?.definitionId, selected?.definitionVersion],
    queryFn: () => api.getDefinition(selected!.definitionId, selected!.definitionVersion),
    enabled: open && Boolean(selected),
  })
  const choice = definition.data ? releaseChoice(definition.data.dialect) : undefined
  const benefits = useQuery({
    queryKey: ['benefits', releaseScopeKey(auth)],
    queryFn: api.benefits,
    enabled: open && choice?.runtime === 'decision' && auth.hasPermission('benefit:read'),
  })
  const skus = useQuery({
    queryKey: ['benefit-skus', 'ACTIVE', releaseScopeKey(auth)],
    queryFn: () => api.benefitSkus('ACTIVE'),
    enabled: open && choice?.runtime === 'decision' && auth.hasPermission('benefit:read'),
  })

  const compile = useMutation({
    mutationFn: async (bundle: DefinitionBundle) => {
      const runtimeChoice = releaseChoice(bundle.dialect)
      if (!runtimeChoice || !bundle.graph) throw new Error('所选定义缺少可编译的冻结图或不支持该 dialect。')
      const report = await api.compile({
        definitionId: bundle.definitionId,
        definitionVersion: bundle.version,
        format: runtimeChoice.format,
        namespace,
        modelName: bundle.definitionId,
        source: null,
        graph: bundle.graph,
      }, compileKey)
      if (!report.valid || !report.artifactId) return { report, artifact: undefined }
      const artifact = await api.getArtifact(report.artifactId)
      return { report, artifact }
    },
  })

  const references = benefitReferences(definition.data?.graph)
  const activeSkuIds = new Set((skus.data ?? []).map((item) => item.skuId))
  const benefitsByReference = new Map((benefits.data ?? []).map((item) => [`${item.benefitId}@${item.version}`, item]))
  const benefitReady = choice?.runtime !== 'decision' || (references.length > 0 && references.every((reference) => {
    const benefit = benefitsByReference.get(reference)
    return benefit?.status === 'ACTIVE' && Boolean(benefit.benefitSkuId && activeSkuIds.has(benefit.benefitSkuId))
  }))
  const preflightPending = choice?.runtime === 'decision' && (benefits.isFetching || skus.isFetching)
  const catalogFailed = choice?.runtime === 'decision' && (benefits.isError || skus.isError)
  const stageBlocker = !selected ? '请选择已批准定义'
    : !choice ? '该定义不是 decision 或 journey runtime 支持的 dialect'
      : choice.runtime === 'decision' && !auth.hasPermission('benefit:read') ? '缺少 benefit:read，无法核对 ACTIVE SKU'
        : preflightPending ? '正在核对权益绑定'
          : catalogFailed ? '权益目录读取失败，暂时无法确认绑定'
          : !benefitReady ? '权益未绑定同租户 ACTIVE SKU，不能暂存'
            : !compile.data?.report.valid || !compile.data.artifact ? '请先完成有效编译并读取制品'
              : !auth.hasPermission('release:write') ? '缺少 release:write'
                : ''

  const stage = useMutation({
    mutationFn: async () => {
      if (!selected || !definition.data || !choice || !compile.data?.artifact) throw new Error('暂存前置条件不完整')
      const artifact = compile.data.artifact
      const reference: ArtifactReference = {
        artifactId: artifact.artifactId,
        type: artifact.type,
        uri: `compiler://${artifact.artifactId}`,
        checksum: artifact.checksum,
        sourceDigest: artifact.sourceDigest,
        signatureKeyId: artifact.signatureKeyId,
        signature: artifact.signature,
        abi: artifact.abi,
        definitionId: artifact.definitionId,
        definitionVersion: artifact.definitionVersion,
      }
      const staged = await api.stageRelease({
        definitionId: definition.data.definitionId,
        definitionVersion: definition.data.version,
        environment,
        cell,
        runtime: choice.runtime,
        namespace,
        artifacts: [reference],
        schemaVersions: { terms: 'terms-v1' },
        canaryBasisPoints: 0,
        activationAt: new Date(Date.now() - 1_000).toISOString(),
        approvalCaseIds: [selected.caseId],
      }, stageKey)
      await queryClient.invalidateQueries({ queryKey: ['releases'] })
      return staged
    },
  })

  // 只轮询本次暂存ID；更多清单产生时也不会让目标掉出最近列表。
  const stagedId = stage.data?.manifest.manifestId
  const stagedQuery = useQuery({
    queryKey: ['release-detail', releaseScopeKey(auth), stagedId],
    queryFn: () => api.getRelease(stagedId!),
    enabled: open && !api.demoMode && auth.authenticated && auth.hasPermission('release:read') && Boolean(stagedId),
    refetchInterval: (query) => query.state.data?.state === ReleaseState.STAGED ? RELEASE_ACK_POLL_MS : false,
  })
  const stagedRelease = stagedQuery.data?.manifest.manifestId === stagedId ? stagedQuery.data : undefined
  const ready = Boolean(stagedQuery.isSuccess && !stagedQuery.isFetching && stagedRelease?.state === ReleaseState.STAGED && stagedRelease.readyReplicas > 0 && stagedRelease.readyCapacity > 0)
  const missingPermissions = ['definition:read', 'definition:compile', 'artifact:read', 'release:write', 'release:read', 'release:activate']
    .filter((permission) => !auth.hasPermission(permission))

  const selectApproval = (value: string) => {
    setCaseId(value)
    compile.reset()
    stage.reset()
    setCompileKey(crypto.randomUUID())
    setStageKey(crypto.randomUUID())
  }

  const changeStageScope = (field: 'environment' | 'cell', value: string) => {
    if (field === 'environment') setEnvironment(value)
    else setCell(value)
    stage.reset()
    setStageKey(crypto.randomUUID())
  }

  const changeNamespace = (value: string) => {
    setNamespace(value)
    // namespace 同时属于编译与暂存请求，修改后必须开启两条新幂等命令并重新读取制品。
    compile.reset()
    stage.reset()
    setCompileKey(crypto.randomUUID())
    setStageKey(crypto.randomUUID())
  }

  if (!open) return null
  return <Modal title="编译并暂存" description="一次只发布一个 decision 或 journey runtime；ACK 只能由 runtime 发送。" onClose={onClose}>
    <div className="release-wizard" aria-label="发布向导">
      {api.demoMode && <StateBanner tone="warn" title="演示模式不编译" detail="连接营销服务后才能编译和发布。" />}
      {missingPermissions.length > 0 && <StateBanner tone="warn" title="权限不足" detail={`缺少 ${missingPermissions.join('、')}`} />}

      <section>
        <header><Badge tone={selected ? 'good' : 'warn'}>1</Badge><strong>选择已批准定义</strong></header>
        {approvals.isError && <StateBanner tone="error" title="审核单加载失败" detail={problemDetail(approvals.error)} />}
        {catalogFailed && <StateBanner tone="error" title="权益绑定核对失败" detail="请重新读取目录后再暂存，重试不会触发编译或发布。"
          action={<Button disabled={preflightPending} onClick={() => {
            if (benefits.isError) void benefits.refetch()
            if (skus.isError) void skus.refetch()
          }}>重试核对目录</Button>} />}
        {definition.isError && <StateBanner tone="error" title="冻结定义加载失败" detail={problemDetail(definition.error)} action={<Button type="button" disabled={definition.isFetching} onClick={() => void definition.refetch()}>重试加载</Button>} />}
        <label className="field"><span>批准单 / 冻结版本</span><Select aria-label="批准单 / 冻结版本" value={caseId} onChange={(event) => selectApproval(event.target.value)} disabled={api.demoMode || !auth.hasPermission('definition:read')}>
          <option value="">请选择</option>
          {approved.map((item: ApprovalView) => <option value={item.caseId} key={item.caseId}>{item.definitionId} · v{item.definitionVersion} · {item.caseId}</option>)}
        </Select></label>
        <div className="action-bar toolbar"><span>已加载 {approved.length} 条批准单{approvals.hasNextPage ? '，还有更多' : ''}</span>{approvals.hasNextPage && <Button disabled={approvals.isFetching} onClick={() => void approvals.fetchNextPage()}>{approvals.isFetchNextPageError ? '重试加载更多批准单' : '加载更多批准单'}</Button>}<Button disabled={api.demoMode || !auth.hasPermission('definition:read') || approvals.isFetching} onClick={() => { selectApproval(''); void approvals.refresh() }}>刷新批准单</Button></div>
        {definition.data && <small>{definition.data.dialect} · {choice?.runtime ?? '不支持'} runtime</small>}
      </section>

      <section>
        <header><Badge tone={compile.data?.report.valid ? 'good' : 'warn'}>2</Badge><strong>编译并读取制品</strong></header>
        <Button onClick={() => definition.data && compile.mutate(definition.data)} disabled={!definition.data || api.demoMode || !auth.hasPermission('definition:compile') || !auth.hasPermission('artifact:read') || compile.isPending} title={!auth.hasPermission('definition:compile') ? '缺少 definition:compile' : !auth.hasPermission('artifact:read') ? '缺少 artifact:read' : '编译冻结图'}>
          {compile.isPending ? <LoaderCircle size={iconSize.control} /> : <PackageCheck size={iconSize.control} />}编译
        </Button>
        {compile.isError && <StateBanner tone="error" title="编译失败" detail={problemDetail(compile.error)} />}
        {compile.data && !compile.data.report.valid && <StateBanner tone="error" title="编译未通过，已停止暂存" detail={compile.data.report.messages.join('；') || '编译器返回 valid=false'} />}
        {compile.data?.artifact && <StateBanner tone="success" title="制品已读取" detail={`${compile.data.artifact.artifactId} · ${compile.data.artifact.abi}`} />}
      </section>

      <section>
        <header><Badge tone={stage.data ? 'good' : 'warn'}>3</Badge><strong>暂存</strong></header>
        <div className="release-wizard-fields">
          <label className="field"><span>Environment</span><input aria-label="Environment" aria-describedby="release-environment-hint" value={environment} onChange={(event) => changeStageScope('environment', event.target.value)} /><FieldHint id="release-environment-hint">填写要发布的环境标识，与现有部署环境一致。</FieldHint></label>
          <label className="field"><span>Cell</span><input aria-label="Cell" aria-describedby="release-cell-hint" value={cell} onChange={(event) => changeStageScope('cell', event.target.value)} /><FieldHint id="release-cell-hint">填写该环境内的部署单元标识，决定流量所在单元。</FieldHint></label>
          <label className="field"><span>Runtime</span><input value={choice?.runtime ?? ''} readOnly /></label>
          <label className="field"><span>Namespace</span><input aria-label="Namespace" aria-describedby="release-namespace-hint" value={namespace} onChange={(event) => changeNamespace(event.target.value)} /><FieldHint id="release-namespace-hint">填写目标命名空间，必须与发布配置中的作用范围一致。</FieldHint></label>
        </div>
        {stageBlocker && <small className="release-blocker">{stageBlocker}</small>}
        <Button tone="primary" onClick={() => stage.mutate()} disabled={Boolean(stageBlocker) || !environment.trim() || !cell.trim() || !namespace.trim() || stage.isPending} title={stageBlocker || '暂存已批准制品'}>暂存</Button>
        {stage.isError && <StateBanner tone="error" title="暂存失败" detail={problemHint(stage.error)} />}
        {stage.data && <StateBanner tone="success" title="已暂存" detail={`${stage.data.businessNo ?? stage.data.manifest.manifestId} · ${stage.data.state}`} />}
      </section>

      <section>
        <header><Badge tone={ready ? 'good' : 'warn'}>4</Badge><strong>等待 runtime ACK</strong></header>
        <p>按本次暂存的清单 ID 读取最新状态；运行时预热并验签后自行回传 ACK。</p>
        <Button onClick={() => void stagedQuery.refetch()} disabled={!stagedId || stagedQuery.isFetching || !auth.hasPermission('release:read')}><RefreshCw size={iconSize.control} />刷新状态</Button>
        {stagedId && stagedQuery.isPending && <p>正在读取本次清单状态…</p>}
        {stagedQuery.isError && <StateBanner tone="error" title="清单状态读取失败" detail={problemDetail(stagedQuery.error)} />}
        {stagedRelease && <div className="release-ready"><CheckCircle2 size={iconSize.control} /><span>{stagedRelease.state} · readyReplicas {stagedRelease.readyReplicas} · capacity {stagedRelease.readyCapacity}</span></div>}
      </section>

      <footer className="action-bar action-bar--end modal-actions">
        <Button onClick={onClose}>关闭</Button>
        <Button tone="primary" disabled={!ready || !auth.hasPermission('release:activate')} title={!auth.hasPermission('release:activate') ? '缺少 release:activate' : ready ? '进入激活确认' : 'RUNTIME_NOT_READY：继续等待 ACK'} onClick={() => stagedRelease && onRequestActivate(stagedRelease)}>
          进入激活确认
        </Button>
      </footer>
    </div>
  </Modal>
}
