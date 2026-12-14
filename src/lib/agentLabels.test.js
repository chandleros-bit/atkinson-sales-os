import { describe, it, expect } from 'vitest'
import { AGENT_LABEL } from './agentLabels'
import { AGENT_LABEL as again } from './loanAgents'

describe('AGENT_LABEL', () => {
  it('names the two agent kinds, and loanAgents re-exports it', () => {
    expect(AGENT_LABEL).toEqual({ buyer_agent: "Buyer's agent", seller_agent: "Seller's agent" })
    expect(again).toBe(AGENT_LABEL)
  })
})
