import { createContext, useContext, useLayoutEffect } from 'react'

export type EditState = 'changed' | 'pending' | null
export const EditContext = createContext<(state: EditState) => void>(() => {})

/** 只在当前编辑器有实际改动或操作未结束时登记，未操作的空画布不拦截。 */
export function useEditProtection(changed: boolean, pending: boolean) {
  const register = useContext(EditContext)
  useLayoutEffect(() => {
    register(pending ? 'pending' : changed ? 'changed' : null)
    return () => register(null)
  }, [changed, pending, register])
}
