import { useState } from 'react'
import { Button, Modal } from './ui'

/** 下拉和表格走同一切换路径，确认前保持当前输入和对象不变。 */
export function useDraftSwitch(dirty: boolean, pending: boolean) {
  const [request, setRequest] = useState<{ label: string; apply: () => void }>()
  const switchTo = (label: string, apply: () => void) => {
    if (pending) return
    if (dirty) setRequest({ label, apply })
    else apply()
  }
  const cancel = () => setRequest(undefined)
  const dialog = request && <Modal title="切换编辑对象？" description={`当前修改尚未保存。切换到「${request.label}」将丢失这些修改。`} onClose={cancel}>
    <div className="action-bar action-bar--end modal-actions">
      <Button onClick={cancel}>继续编辑</Button>
      <Button tone="danger" disabled={pending} onClick={() => { request.apply(); cancel() }}>放弃修改并切换</Button>
    </div>
  </Modal>
  return { switchTo, dialog }
}
