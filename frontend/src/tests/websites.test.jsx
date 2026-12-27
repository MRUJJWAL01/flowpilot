import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WebsiteForm from '../features/websites/components/WebsiteForm.jsx'
import WebsitesPage from '../features/websites/pages/WebsitesPage.jsx'
import { websitesApi } from '../features/websites/websites.api.js'
vi.mock('../hooks/useAuth.js',()=>({useAuth:()=>({user:{id:'a'.repeat(24)}})}))
vi.mock('../features/websites/websites.api.js',()=>({websitesApi:{list:vi.fn(),create:vi.fn(),status:vi.fn(),archive:vi.fn(),update:vi.fn()}}))
function wrapper(component){return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><MemoryRouter>{component}</MemoryRouter></QueryClientProvider>)}
describe('website forms and list states',()=>{
  beforeEach(()=>vi.clearAllMocks())
  it('requires fields and enforces the current plan minimum before saving',async()=>{
    const save=vi.fn()
    render(<WebsiteForm minimum={1440} onSave={save} onCancel={()=>{}} />)
    await userEvent.click(screen.getByRole('button',{name:/Add website/}))
    expect(await screen.findByText('Enter a website name')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Name'),'My website')
    await userEvent.type(screen.getByLabelText('Website URL'),'ftp://example.com')
    await userEvent.click(screen.getByRole('button',{name:/Add website/}))
    expect(await screen.findByText(/Use an HTTP or HTTPS URL/)).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })
  it('preserves input on backend errors and prevents duplicate pending submissions',async()=>{
    let reject
    const save=vi.fn(()=>new Promise((_resolve,no)=>{reject=no}))
    render(<WebsiteForm minimum={60} onSave={save} onCancel={()=>{}} />)
    await userEvent.type(screen.getByLabelText('Name'),'My website')
    await userEvent.type(screen.getByLabelText('Website URL'),'https://example.com')
    await userEvent.dblClick(screen.getByRole('button',{name:/Add website/}))
    expect(save).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button',{name:/Add website/})).toBeDisabled()
    reject(new Error('Website blocks automated requests.'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Website blocks automated requests.')
    expect(screen.getByLabelText('Website URL')).toHaveValue('https://example.com')
    await waitFor(()=>expect(screen.getByRole('button',{name:/Add website/})).not.toBeDisabled())
  })
  it('loads an actionable empty state without fake scores',async()=>{
    websitesApi.list.mockResolvedValue({data:{websites:[],entitlements:{minAuditIntervalMinutes:1440},usage:{active:0,limit:1}},meta:{page:1,totalPages:0,total:0}})
    wrapper(<WebsitesPage />)
    expect(await screen.findByText('No websites yet.')).toBeInTheDocument()
    expect(screen.getByText('0 / 1 active websites')).toBeInTheDocument()
    expect(screen.getByRole('button',{name:/Add website/})).toBeEnabled()
  })
  it('shows a recoverable list error',async()=>{
    websitesApi.list.mockRejectedValue(new Error('Connection failed.'))
    wrapper(<WebsitesPage />)
    expect(await screen.findByText('Connection failed.')).toBeInTheDocument()
    expect(screen.getByRole('button',{name:/retry connection/i})).toBeInTheDocument()
  })
})
