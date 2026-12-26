import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { queryClient } from './queryClient.js'
import AuthProvider from '../context/AuthContext.jsx'

export default function AppProviders({ children }) {
  return <QueryClientProvider client={queryClient}>
    <AuthProvider>{children}</AuthProvider>
    <Toaster position="bottom-right" richColors closeButton />
  </QueryClientProvider>
}
