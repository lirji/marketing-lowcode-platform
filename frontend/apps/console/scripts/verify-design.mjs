import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'

test('样式和组件只允许已登记的布局值', () => {
  const dir = mkdtempSync(join(tmpdir(), 'marketing-design-'))
  try {
    mkdirSync(join(dir, 'src/features/campaign'), { recursive: true })
    const write = (name, text) => writeFileSync(join(dir, 'src', name), text)
    write('tokens.css', ':root{--space-8:8px;--text-base:14px}')
    write('features/campaign/tokens.css', '')
    write('page.css', '.panel{padding:var(--space-8);font-size:var(--text-base)}')
    const run = () => spawnSync(process.execPath, [fileURLToPath(new URL('./check-design.mjs', import.meta.url))], { cwd: dir, encoding: 'utf8' })
    const ok = run()
    assert.equal(ok.status, 0, ok.stderr)
    const cases = ['padding:8px','margin-inline:var(--missing)','border-radius:7px','font-size:var(--space-8)','width:calc(100% - 4px)','height:var(--space-8,12px)','flex:0 0 45px']
    write('page.css', cases.map(d => '.bad{'+d+'}').join('\n'))
    write('Page.tsx', 'const page = <main style={{ marginTop: 4 }}><Icon size={15} /></main>')
    const bad = run()
    assert.equal(bad.status, 1)
    cases.forEach((_, i) => assert.ok(bad.stderr.includes('page.css:'+(i+1)+' '), bad.stderr))
    assert.match(bad.stderr, /Page.tsx:1 margin-top/)
    assert.match(bad.stderr, /Page.tsx:1 组件尺寸/)
  } finally {
    rmSync(dir, { recursive: true })
  }
})
