import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      gcTime: 300000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (error.code === 'INVALID_RESPONSE') return false
        if (error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) return false
        return failureCount < 1
      },
      retryDelay: 1000,
    },
    mutations: { retry: false },
  },
})
