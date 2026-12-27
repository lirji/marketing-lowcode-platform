// 表格用数值合计最小宽度，宽度来自原各页列定义，单位为 CSS 像素。
export const tableSizes = {
  minimum: 560, defaultColumn: 160, decisionMinimum: 720, decisionColumn: 180, decisionActions: 250,
  compact: 76, scenario: 80, status: 84, deployment: 92, type: 94, author: 96,
  count: 100, payable: 102, amount: 104, shop: 105, reference: 110,
  timestamp: 146, money: 148, identifier: 150, name: 154, actions: 168, release: 184, objective: 190,
} as const

// 图表库按像素设置边距，画布 fitView 则使用相对比例。
export const chartMargin = { top: 8, right: 12, bottom: 4, left: 0 }
export const canvasFit = { maxZoom: 1, padding: 0.2 }
export const canvasGrid = { gap: 22, size: 1 }

// 图标按使用位置选择，避免工具栏同一行的视觉基线漂移。
export const iconSize = { shortcut: 12, inline: 14, control: 16, navigation: 18, menu: 20 } as const
