#!/usr/bin/env node
// Fail if any web-facing Next route touches the Supabase service_role key.
// service_role bypasses RLS. It belongs in the FastAPI Telegram webhook
// (no user JWT to work with) and nowhere else that a browser can hit.
// Wire into CI so a future footgun trips the build.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = new URL('../src/app/api/', import.meta.url).pathname
// On Windows the pathname starts with a leading slash — strip it.
const API_DIR = process.platform === 'win32' && ROOT.startsWith('/')
  ? ROOT.slice(1)
  : ROOT

const NEEDLES = [/SUPABASE_SERVICE_ROLE_KEY/, /service_role/]

/** @type {string[]} */
const hits = []

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    const st = statSync(path)
    if (st.isDirectory()) {
      walk(path)
      continue
    }
    if (!/\.(ts|tsx|js|mjs)$/.test(entry)) continue
    const src = readFileSync(path, 'utf8')
    for (const needle of NEEDLES) {
      if (needle.test(src)) {
        hits.push(`${path}: matches ${needle}`)
        break
      }
    }
  }
}

walk(API_DIR)

if (hits.length > 0) {
  console.error('service_role guard: forbidden references found:')
  for (const h of hits) console.error('  ' + h)
  console.error('\nservice_role bypasses RLS. Use per-request anon-key client instead.')
  process.exit(1)
}

console.log('service_role guard: clean.')
