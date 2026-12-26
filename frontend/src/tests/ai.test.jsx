import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AIResult } from '../features/ai/components/AISuggestions.jsx'

describe('AI output presentation', () => {
  it('renders model text safely and presents actual grounded advice', () => {
    const { container } = render(<AIResult analysis={{ status: 'COMPLETED', summary: '<img src=x onerror=alert(1)>',
      recommendations: [{ findingCode: 'title', title: 'Improve title', category: 'SEO', priority: 'HIGH', difficulty: 'EASY',
        affectedPage: 'https://example.test/', problem: 'Short title', evidence: '5 characters',
        recommendedAction: 'Write a descriptive title.', expectedBenefit: 'Clearer page purpose.' }] }} />)
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('5 characters')).toBeInTheDocument()
  })
  it('handles processing, failure and empty results without fabricated suggestions', () => {
    const view = render(<AIResult analysis={{ status: 'PROCESSING' }} />)
    expect(screen.getByRole('status')).toHaveTextContent('Analyzing')
    view.rerender(<AIResult analysis={{ status: 'FAILED', errorMessage: 'Provider unavailable.' }} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Provider unavailable.')
    view.rerender(<AIResult analysis={{ status: 'COMPLETED', summary: 'No verified findings.', recommendations: [] }} />)
    expect(screen.getByText('No recommendations for this audit.')).toBeInTheDocument()
  })
})
