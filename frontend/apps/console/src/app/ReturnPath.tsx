import { ArrowLeft } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { iconSize } from '../components/layoutTokens'
import { campaignWorkbenchPath } from '../features/campaign/thresholdOffer'
import { releaseScopeKey } from '../shared/api/useReleasePages'
import { useAuth } from '../shared/auth/useAuth'

/** 仅重建已知站内入口。来源放在当前历史条目中，复制链接不携带上一个用户的筛选。 */
export function ReturnPath() {
  const { state, pathname } = useLocation()
  const auth = useAuth()
  if (!state || state.returnScope !== releaseScopeKey(auth)) return null
  const arrow = <ArrowLeft size={iconSize.control} aria-hidden="true" />
  if (state.fromAssetTab && ['audience', 'benefit'].includes(state.fromAssetTab) && pathname.startsWith('/designers/')) {
    return <Link className="return-path" to={'/assets?tab=' + state.fromAssetTab}>{arrow}返回营销资产</Link>
  }
  if (!auth.hasPermission('campaign:read') || pathname.startsWith('/campaigns')) return null
  const listSearch = typeof state.listSearch === 'string' ? state.listSearch : ''
  if (typeof state.fromWorkbench === 'string' && state.fromWorkbench) {
    return <Link className="return-path" to={campaignWorkbenchPath(state.fromWorkbench)}
      state={{ listSearch, returnScope: state.returnScope }}>{arrow}返回活动工作台</Link>
  }
  return <Link className="return-path" to={{ pathname: '/campaigns', search: listSearch }}>{arrow}返回计划与活动</Link>
}
