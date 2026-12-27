import { Box, Clock3, Flag, Gift, GitBranch, MousePointerClick, Percent, Play, Radio, Send, Ticket, Webhook, type LucideIcon } from 'lucide-react'
import { iconSize } from '../../components/layoutTokens'

// 工具箱、画布和属性区共用类型图标。未知类型仍由旁边的标签和类型 ID 标识。
const symbols = new Map<string, LucideIcon>([
  ['offer.start', Play], ['offer.fixed', Ticket], ['offer.percentage', Percent],
  ['offer.condition', GitBranch], ['offer.end', Flag],
  ['journey.trigger', MousePointerClick], ['journey.condition', GitBranch],
  ['journey.wait-event', Radio], ['journey.wait-timer', Clock3], ['journey.send', Send],
  ['journey.grant', Gift], ['journey.webhook', Webhook], ['journey.end', Flag],
])

export function NodeGlyph({ type }: { type?: string }) {
  const Icon = symbols.get(type ?? '') ?? Box
  return <Icon size={iconSize.control} aria-hidden="true" />
}
