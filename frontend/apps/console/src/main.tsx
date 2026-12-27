import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { LeaveBoundary } from './app/LeaveBoundary'
import App from './App'
import { AuthProvider } from './shared/auth/AuthContext'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ApiProblem } from './shared/api/client'
import { reportUnknownError } from './shared/observability/report'
import { runtimeConfigError } from './shared/config/runtime'
import './styles.css'
import './feature-styles.css'
import './console-layout.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => error instanceof ApiProblem && (error.status === 401 || error.status === 403) ? false : count < 1,
    },
    mutations: {
      retry: false,
    },
  },
})

window.addEventListener('error', (event) => {
  reportUnknownError(event.error ?? event.message, { code: 'WINDOW_ERROR' })
})
window.addEventListener('unhandledrejection', (event) => {
  reportUnknownError(event.reason, { code: 'UNHANDLED_REJECTION' })
})

const router = createBrowserRouter([{
  path: '*',
  element: <AuthProvider><LeaveBoundary><App /></LeaveBoundary></AuthProvider>,
}])

const root = document.getElementById('root')!
createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        {runtimeConfigError ? (
          <div className="auth-error" role="alert"><h1>无法启动营销中枢</h1><p>{runtimeConfigError.message}</p></div>
        ) : (
          // 嵌套路由以 URL 驱动受控筛选。避免延迟提交导致连续操作读取上一轮列表。
          <RouterProvider router={router} useTransitions={false} />
        )}
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
)
