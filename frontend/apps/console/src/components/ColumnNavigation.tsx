import { useLayoutEffect, useState, type RefObject } from 'react'

export function ColumnNavigation({ target, label }: { target: RefObject<HTMLDivElement | null>; label: string }) {
  const [edges, setEdges] = useState('')

  useLayoutEffect(() => {
    const node = target.current
    if (!node) return
    const measure = () => {
      const max = node.scrollWidth - node.clientWidth
      setEdges(max <= 1 ? '' : node.scrollLeft <= 1 ? 'start' : node.scrollLeft >= max - 1 ? 'end' : 'middle')
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(node)
    if (node.firstElementChild) observer?.observe(node.firstElementChild)
    node.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer?.disconnect()
      node.removeEventListener('scroll', measure)
    }
  }, [target])

  function move(direction: number) {
    const node = target.current
    if (!node) return
    const fixed = node.querySelector('table.has-actions thead th:last-child')?.getBoundingClientRect().width ?? 0
    // 操作列不参与可见范围，窄屏逐段浏览时相邻两屏保留上下文。
    node.scrollLeft += direction * Math.max(1, Math.floor((node.clientWidth - fixed) * 0.85))
  }

  return edges ? (
    <div className="column-navigation" role="group" aria-label={label + '横向浏览'}>
      <button type="button" disabled={edges === 'start'} onClick={() => move(-1)}>← 左侧列</button>
      <button type="button" disabled={edges === 'end'} onClick={() => move(1)}>右侧列 →</button>
    </div>
  ) : null
}
