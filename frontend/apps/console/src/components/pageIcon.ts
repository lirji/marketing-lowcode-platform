import { createContext } from 'react'
import type { LucideIcon } from 'lucide-react'

// 复用当前用户可见的菜单标识，子页面和列表保持一致。
export const PageIcon = createContext<LucideIcon | undefined>(undefined)
