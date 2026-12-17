// @vitest-environment jsdom
import React from 'react'
import express from 'express'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { mountAsk } from '../server/ask.js'
import OpenUIReport from '../src/components/OpenUIReport.jsx'

// Replay e2e: the real route streams a code-built program into the real <Renderer> and library.
let server
let base
beforeAll(async () => {
  const app = express()
  app.use(express.json())
  mountAsk(app, { env: {}, delayMs: 0 })
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s))
  })
  base = `http://127.0.0.1:${server.address().port}`
})
afterAll(() => {
  cleanup()
  server?.close()
})

describe('OPENUI REPORT tab (replay mode)', () => {
  it('shows the DEMO DATA banner before anything is asked', () => {
    render(<OpenUIReport onNavigate={() => {}} askUrl={`${base}/api/ask`} />)
    expect(screen.getByText(/DEMO DATA/)).toBeTruthy()
    cleanup()
  })

  it('renders the leverage screen with figures from the facts, and its action only navigates', async () => {
    const onNavigate = vi.fn()
    render(<OpenUIReport onNavigate={onNavigate} askUrl={`${base}/api/ask`} />)
    fireEvent.click(screen.getByRole('button', { name: 'Is BTC leverage crowded?' }))
    const answer = await screen.findByTestId('ask-answer')
    await waitFor(() => expect(within(answer).getByLabelText('Perpetual positioning')).toBeTruthy())
    // Actions work only once the validated program has arrived.
    await screen.findByText(/Replay layout/)
    // Figures come from the host facts, formatted by code: funding 0.0042 -> 0.420%, long share 62%.
    expect(within(answer).getByText('0.420%')).toBeTruthy()
    expect(within(answer).getAllByText('62%').length).toBeGreaterThan(0)
    expect(screen.getByText(/Replay layout/)).toBeTruthy()
    fireEvent.click(within(answer).getByRole('button', { name: 'Open the Alpha Briefing tab' }))
    expect(onNavigate).toHaveBeenCalledWith('briefing')
    expect(onNavigate).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it('renders a different screen for the wallet question', async () => {
    render(<OpenUIReport onNavigate={() => {}} askUrl={`${base}/api/ask`} />)
    fireEvent.click(screen.getByRole('button', { name: 'Profile this wallet' }))
    const answer = await screen.findByTestId('ask-answer')
    await waitFor(() => expect(within(answer).getByLabelText('Demo wallet profile')).toBeTruthy())
    expect(within(answer).queryByLabelText('Perpetual positioning')).toBeNull()
    cleanup()
  })
})
