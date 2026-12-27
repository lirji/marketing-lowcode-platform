# Meridian 营销中台 · Web 控制台

## Selected system(s) + justification
2026-12-27 核对。外部只采用 [Fluent 2 布局](https://fluent2.microsoft.design/layout) 和 [Web 排版](https://fluent2.microsoft.design/typography)。项目契约见 [frontend/AGENTS.md](frontend/AGENTS.md)，已有数值基线为 b3d74b4 的 frontend/apps/console/src/ 下五份 CSS、RecordTable 和各页列定义。

- 运营与审核人员需要密集比对，Body 1 和 Subtitle 2 的字号契合现有 14/16px 层级。
- 沿用 React、Radix、React Flow，采用 Meridian 新版夜蓝导航与靛蓝操作色，直接用 CSS 令牌，无需引入另一套组件。
- 网页同时服务宽表与窄屏操作，采用间距分组和自适应列。Apple、M3、Carbon、Ant、Atlassian 不参与本项目尺度。

## Spacing scale
Fluent 基数 4px，非负尺度 0/2/4/6/8/10/12/16/20/24/28/32/36/40/48/52/56px。0 用于复位。新布局用该尺度，保留焦点、负偏移和库内部定位的项目值。控件内 8/12，字段说明 6，卡片间 20，桌面页头与内容间 20，窄屏页边距 16。

## Grid & breakpoints
项目断点优先于外部建议。src/console-layout.css 在 720px 及以下折叠侧栏，1080px 及以下摘要变两列，640px 调整分析筛选，1179/1180px 切换内容密度。src/feature-styles.css 和 styles.css 保留 600/720/1100/1250px 的编辑器、表单与布局适配，登录页 860px。活动工作台导航在 600px 及以下两列，范围卡片内容宽度不超过 720px 时两列，避免侧栏占宽。条件行和活动表格使用 600/1434px 容器断点。卡片按 DOM 单列排列，表格内部横滚并保留操作列。断点字面量仅用于媒体和容器查询。

## Alignment & visual hierarchy rules
标题、摘要、操作和内容区域共用页边线。页标题 26px、区块 16px、弹窗 18px、正文与控件 14px、提示 12px、指标 28px，小屏标题和指标均 24px。保持标签可见、说明独立成行，键盘焦点可辨。试跑应付突出显示，金额按位对齐，保持原值与状态含义。登录、空态、权限失败与错误回退沿用同一阅读层级。

导航可折叠至 72px 图标栏，720px 及以下使用抽屉。总览以纸飞机与山景识别产品，图形只用于装饰。摘要容器宽度不超过 320px 时每行展示一个指标，防止货币小数被拆开。图表共享收入序列，负数强制切换明细。计划页状态快捷筛选与原下拉共享 URL，数量按当前检索结果计算。活动表在 600px 以内将操作列收至 110px，并使用保留无障碍名称的短标签。Offer 与 Journey 使用同一组节点图标，展开画布时隐藏编辑面板并保留节点、选中项和修改历史。

项目交互约定（业务行为）

- 从活动列表或资产分类进入编辑器时，保留当前用户与权限范围内的返回路径。切换编辑对象或离开前保护未保存内容，保存中避免重复操作。
- 表单校验定位首个错误。目录请求失败时提供单独重试并保留输入。窄屏标签可用键盘和滚动按钮访问，选中项保持可见。

## Whitespace principles
同组字段靠近，区域之间留出停顿。列表用行线与悬停辅助横向阅读，不靠合并字段省宽。画布、工具栏、属性面板保持操作空间，窄屏优先保证输入和动作可达。

## Forbidden practices
不在业务样式新增裸间距、圆角、字号和固定尺寸，不用任意变量或回退字面量规避检查。不得用全局裁切隐藏溢出。允许零值、固有尺寸、流式百分比、视口比例、fr 分配、运行时坐标与库提供的变量。改动令牌先核对上述来源与项目契约，再更新使用处及回归测试。官方更新只复核相关表，禁止自动覆盖已确认的项目约定。

## Token map
路径相对 frontend/apps/console/src。tokens.css 是共享入口。--space-N 为上述 px 间距；--radius-sm/md 保留 7/12px；--text-title/section/dialog/base/xs/metric/brand 对应标题、区块、弹窗、正文、提示、指标、品牌。--control-height 为 38px，--action-gap/--action-section-gap 为 8/12px。其余尺寸与圆角保留原库和组件几何，具体值见令牌声明。features/campaign/tokens.css 限活动工作台。其中 --campaign-tight/room/panel 用于工作台间距，--campaign-anchor/hint/border/accent 用于定位、文本宽度与边线。components/layoutTokens.ts 中 tableSizes 管理表格列宽，chartMargin 管理图表边距，canvasFit 与 canvasGrid 管理画布缩放和网格，iconSize 管理各位置图标尺寸。新版原创品牌色使用 --night、--night-muted、--night-line、--primary、--primary-soft、--chart。成功状态与主色分离。沿用已登记的尺寸和字号，品牌插图坐标与趋势图绘制参数不作为布局值。

执行 pnpm --filter @marketing/console check:design，随后运行根目录 frontend:lint、frontend:test、frontend:build、frontend:e2e。视觉改动需查看桌面、移动和相关断点截图，并复验失败恢复和焦点。真实服务与测试拦截结果分别记录。
