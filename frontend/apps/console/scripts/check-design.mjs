import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import console from 'node:console'
import postcss from 'postcss'
import ts from 'typescript'

const files = readdirSync('src', { recursive: true }).map(name => join('src', name))
const styles = files.filter(file => file.endsWith('.css'))
const tokenFiles = ['src/tokens.css', 'src/features/campaign/tokens.css']
const tokens = new Set()
const problems = []
const parse = file => postcss.parse(readFileSync(file, 'utf8'), { from: file })
for (const file of tokenFiles) parse(file).walkDecls(/^--/, decl => tokens.add(decl.prop))
const local = new Set(['--page-gutter', '--radix-select-trigger-width', '--radix-select-content-available-height', '--radix-popover-content-available-height'])
const size = /^(?:(?:min-|max-)?(?:width|height|inline-size|block-size)|font|flex(?:-basis)?|grid-template-(?:rows|columns)|(?:scroll-)?(?:padding|margin)(?:-.+)?|(?:row-|column-)?gap|border(?:-.+)?-radius|font-size|inset(?:-.+)?|top|bottom|left|right|--page-gutter|--rdp-day-.+)$/
const length = /(?:\d|\.\d)(?:px|rem|em|ch|pt|cm|mm|ex)\b/i
function check(prop, value, report) {
  if (tokens.has(prop) && !['--text-title','--text-metric'].includes(prop)) report('禁止覆盖 '+prop)
  if ((size.test(prop) || tokens.has(prop)) && length.test(value.replace(/--[\w-]+/g,''))) report(prop+' 使用裸值 '+value)
  for (const [, name] of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
    if (!tokens.has(name) && !local.has(name)) report('未定义 '+name)
    else if (prop === 'font-size' && !name.startsWith('--text-')) report('字号令牌类型错误 '+name)
    else if (prop.endsWith('radius') && !name.startsWith('--radius-')) report('圆角令牌类型错误 '+name)
    else if (size.test(prop) && prop !== 'font' && prop !== 'font-size' && !prop.endsWith('radius') &&
      !/^--(?:action-|space-|size-|field-|page-|campaign-|control-|line-height-body|radix-|text-base$)/.test(name)) report('尺寸令牌类型错误 '+name)
  }
}
for (const file of styles) {
  if (tokenFiles.includes(file)) continue
  parse(file).walkDecls(d => check(d.prop,d.value,msg => problems.push(file+':'+d.source.start.line+' '+msg)))
}
// 业务表格以数字相加；运行时定位与数据驱动的长宽保留为表达式。
for (const file of files.filter(f => f !== 'src/components/layoutTokens.ts' && /\.tsx?$/.test(f) && !/\.test\.|\/test\//.test(f))) {
  const source = ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
  function visit(n) {
    const report = msg => problems.push(file+':'+(source.getLineAndCharacterOfPosition(n.getStart()).line+1)+' '+msg)
    if (ts.isJsxAttribute(n) && /^(width|height|size|gap)$/.test(n.name.getText(source)) && n.initializer) {
      const v = ts.isJsxExpression(n.initializer) ? n.initializer.expression : n.initializer
      if (v && ((ts.isNumericLiteral(v) && Number(v.text)) || (ts.isStringLiteral(v) && (length.test(v.text) || Number(v.text))))) report('组件尺寸必须引用令牌')
    }
    if (ts.isPropertyAssignment(n)) {
      const key = n.name.getText(source).replace(/['"]/g,'').replace(/[A-Z]/g,c => '-'+c.toLowerCase())
      const value = n.initializer
      if (size.test(key) && ts.isNumericLiteral(value) && Number(value.text)) report(key+' 使用固定数值')
      if (ts.isStringLiteralLike(value) && size.test(key)) check(key,value.text,report)
    }
    ts.forEachChild(n,visit)
  }
  visit(source)
}
if (problems.length) {
  console.error(problems.join('\n'))
  process.exitCode = 1
} else console.log('设计检查通过 · '+tokens.size+' 个令牌 · '+styles.length+' 份样式')
