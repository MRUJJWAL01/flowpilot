import { QueryClient } from '@tanstack/react-query'
import { isAuthFailure, isCancelled } from '../api/apiErrors.js'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000, gcTime: 300000, refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (isAuthFailure(error) || isCancelled(error) || error.code === 'INVALID_RESPONSE') return false
        if (error.status >= 400 && error.status < 500 && error.status !== 408) return false
        return failureCount < 1
      },
      retryDelay: 1000,
    },
    mutations: { retry: false },
  },
})
