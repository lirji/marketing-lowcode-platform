import { ChevronLeft, ChevronRight } from 'lucide-react'
import { iconSize } from './layoutTokens'
import { useLayoutEffect, useState, useId, useRef, type ReactNode } from 'react'

/** 横向页签共用键盘行为，确保窄屏滚动后仍能定位当前内容。 */
export function PageTabs<T extends string>({ label, items, value, onChange, children }: {
  label: string; items: readonly { value: T; label: string }[]; value?: T
  onChange: (value: T) => void; children: ReactNode
}) {
  const id = useId()
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const strip = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState(false)
  useLayoutEffect(() => {
    const row = strip.current
    if (!row) return
    // 用完整可用宽度判断，避免出现箭头后反复收放。
    const measure = () => {
      const elements = Array.from(row.querySelectorAll<HTMLElement>('[role=tab]'))
      const first = elements[0], last = elements.at(-1)
      if (!first || !last) return
      const bar = first.parentElement!
      const style = getComputedStyle(bar)
      const required = last.getBoundingClientRect().right - first.getBoundingClientRect().left +
        parseFloat(style.paddingInlineStart || '0') + parseFloat(style.paddingInlineEnd || '0')
      setOverflow(required > row.clientWidth)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    row.querySelectorAll('[role=tab]').forEach(tab => observer.observe(tab))
    return () => observer.disconnect()
  }, [items.length])
  const selected = items.findIndex(item => item.value === value)
  useLayoutEffect(() => {
    const button = buttons.current[selected]
    const bar = button?.parentElement
    if (!bar || !button) return
    // 只滚动标签栏，避免深链和返回时把整个文档拉回页首。
    const bounds = bar.getBoundingClientRect()
    const tab = button.getBoundingClientRect()
    if (tab.right > bounds.right) bar.scrollLeft += tab.right - bounds.right
    else if (tab.left < bounds.left) bar.scrollLeft += tab.left - bounds.left
  }, [selected, value, overflow])
  return <>
    <div className="tab-strip" ref={strip}>
      {overflow && <button className="tab-step" type="button" disabled={selected <= 0}
        aria-label="上一个标签" onClick={() => onChange(items[selected - 1].value)}><ChevronLeft size={iconSize.control} /></button>}
    <div className="page-tabs" role="tablist" aria-label={label}>
      {items.map((item, index) => <button key={item.value} ref={(node) => { buttons.current[index] = node }} id={`${id}-${item.value}`} type="button" role="tab" tabIndex={item.value === value ? 0 : -1} aria-selected={item.value === value} aria-controls={`${id}-panel`} onClick={() => onChange(item.value)} onKeyDown={(event) => {
        const next = event.key === 'ArrowRight' ? (index + 1) % items.length
          : event.key === 'ArrowLeft' ? (index - 1 + items.length) % items.length
            : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : undefined
        if (next === undefined) return
        event.preventDefault()
        onChange(items[next].value)
        buttons.current[next]?.focus()
      }}>{item.label}</button>)}
    </div>
      {overflow && <button className="tab-step" type="button" disabled={selected < 0 || selected === items.length - 1}
        aria-label="下一个标签" onClick={() => onChange(items[selected + 1].value)}><ChevronRight size={iconSize.control} /></button>}
    </div>
    <div className="page-tab-content" id={`${id}-panel`} role="tabpanel" aria-labelledby={value ? `${id}-${value}` : undefined}>{children}</div>
  </>
}
