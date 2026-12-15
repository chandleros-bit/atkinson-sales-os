import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0089_queue_snoozes.sql', import.meta.url)), 'utf8')

describe('migration 0089', () => {
  it('creates queue_snoozes keyed by user and item', () => {
    expect(sql).toMatch(/create table if not exists public\.queue_snoozes/)
    expect(sql).toMatch(/primary key \(user_id, item_key\)/)
    expect(sql).toMatch(/alter table public\.queue_snoozes enable row level security/)
  })
  it('queue_snoozes is the owner\'s own rows only', () => {
    const start = sql.indexOf('create policy "owner own queue_snoozes"')
    const block = sql.slice(start, sql.indexOf('create table if not exists public.bad_numbers'))
    expect(sql).toMatch(/drop policy if exists "owner own queue_snoozes"/)
    expect(block).toMatch(/using \(public\.is_owner\(\) and user_id = auth\.uid\(\)\)/)
    expect(block).toMatch(/with check \(public\.is_owner\(\) and user_id = auth\.uid\(\)\)/)
  })
  it('creates bad_numbers keyed by user and contact', () => {
    expect(sql).toMatch(/create table if not exists public\.bad_numbers/)
    expect(sql).toMatch(/contact_id\s+uuid not null references public\.contacts\(id\) on delete cascade/)
    expect(sql).toMatch(/phone_digits\s+text,/)
    expect(sql.slice(sql.indexOf('create table if not exists public.bad_numbers'))).toMatch(/user_id\s+uuid not null default auth\.uid\(\)/)
    expect(sql).toMatch(/primary key \(user_id, contact_id\)/)
    expect(sql).toMatch(/alter table public\.bad_numbers enable row level security/)
  })
  it('bad_numbers is the owner\'s own rows only', () => {
    const block = sql.slice(sql.indexOf('create policy "owner own bad_numbers"'))
    expect(block).toMatch(/using \(public\.is_owner\(\) and user_id = auth\.uid\(\)\)/)
    expect(block).toMatch(/with check \(public\.is_owner\(\) and user_id = auth\.uid\(\)\)/)
    expect(sql).toMatch(/drop policy if exists "owner own bad_numbers"/)
  })
})
