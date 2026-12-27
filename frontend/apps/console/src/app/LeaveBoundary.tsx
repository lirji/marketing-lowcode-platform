import { useEffect, useState, type ReactNode } from 'react'
import { useBlocker } from 'react-router-dom'
import { Button, Modal } from '../components/ui'
import { EditContext, type EditState } from './leaveState'

export function LeaveBoundary({ children }: { children: ReactNode }) {
  const [edit, register] = useState<EditState>(null)
  const pending = edit === 'pending'
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    Boolean(edit) && !['/login', '/auth/callback'].includes(nextLocation.pathname)
      && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))
  useEffect(() => {
    if (!edit) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [edit])
  // 请求完成后留在原页，避免用户未见操作结果就自动跳走。
  useEffect(() => {
    if (!edit && blocker.state === 'blocked') blocker.reset()
  }, [edit, blocker])

  return <EditContext.Provider value={register}>
    {children}
    {edit && blocker.state === 'blocked' && <Modal
      title={pending ? '操作尚未完成' : '离开当前编辑页？'}
      description={pending ? '请先查看操作结果，再离开此页。' : '当前修改尚未保存，离开后将丢失这些修改。'}
      onClose={blocker.reset}>
      <div className="action-bar action-bar--end modal-actions">
        <Button onClick={blocker.reset}>{pending ? '返回查看' : '继续编辑'}</Button>
        {!pending && <Button tone="danger" onClick={blocker.proceed}>放弃修改并离开</Button>}
      </div>
    </Modal>}
  </EditContext.Provider>
}
