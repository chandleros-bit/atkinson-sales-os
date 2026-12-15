import { describe, it, expect } from 'vitest'
import { pace, swipeAction } from './todayPace'

const at = (h, m = 0) => new Date(2026, 11, 10, h, m).getTime()

describe('pace', () => {
  it('is on pace when done keeps up with the 8-to-6 day', () => {
    expect(pace(6, 15, at(12))).toEqual({ done: 6, target: 15, pct: 40, status: 'On pace' })
    expect(pace(5, 15, at(12)).status).toBe('Behind')
  })
  it('before 8 AM nothing is expected; after 6 PM the whole target is', () => {
    expect(pace(0, 15, at(7)).status).toBe('On pace')
    expect(pace(14, 15, at(19)).status).toBe('Behind')
    expect(pace(15, 15, at(19)).status).toBe('On pace')
  })
  it('caps the bar at 100', () => {
    expect(pace(20, 15, at(12)).pct).toBe(100)
  })
  it('a zero or missing target is 0 percent and on pace', () => {
    for (const t of [0, undefined, null, NaN, -3]) {
      expect(pace(4, t, at(19))).toEqual({ done: 4, target: 0, pct: 0, status: 'On pace' })
    }
  })
  it('negative or NaN done counts as 0', () => {
    expect(pace(-2, 15, at(12))).toEqual({ done: 0, target: 15, pct: 0, status: 'Behind' })
    expect(pace(NaN, 15, at(7))).toEqual({ done: 0, target: 15, pct: 0, status: 'On pace' })
    expect(pace(undefined, 15, at(19)).done).toBe(0)
  })
})

describe('swipeAction', () => {
  it('right is Done, left is Tomorrow, short moves are nothing', () => {
    expect(swipeAction(90)).toBe('done')
    expect(swipeAction(-90)).toBe('tomorrow')
    expect(swipeAction(30)).toBeNull()
  })
  it('triggers exactly at the 80px threshold', () => {
    expect(swipeAction(80)).toBe('done')
    expect(swipeAction(-80)).toBe('tomorrow')
    expect(swipeAction(79.9)).toBeNull()
    expect(swipeAction(-79.9)).toBeNull()
  })
  it('NaN or missing is nothing', () => {
    expect(swipeAction(NaN)).toBeNull()
    expect(swipeAction(undefined)).toBeNull()
  })
})
