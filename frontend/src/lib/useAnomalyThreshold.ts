'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'

/**
 * The analytics anomaly threshold, server-persisted on user_settings.
 *
 * Two surfaces edit the same number — the analytics anomaly panel and the
 * Settings > Analytics card — but they live on different routes and are never
 * mounted at the same time, so each instance simply refetches on mount. No
 * cross-instance pub/sub (cf. lib/expensesBus.ts) is needed.
 *
 * `draft` is the string the input renders, so a half-typed "1." or a cleared
 * field stays exactly as typed. `threshold` is the committed number every
 * consumer filters on — it only moves when the draft parses to something
 * valid, which is what makes the anomaly list re-filter live while typing.
 */

// Mirrors the column DEFAULT in migration 009 — the value shown before the
// first fetch resolves, so the panel never flashes a 0-threshold list.
export const DEFAULT_THRESHOLD = 100

const SAVE_DEBOUNCE_MS = 600

export interface AnomalyThreshold {
  threshold: number
  draft: string
  loading: boolean
  saving: boolean
  error: string
  /** Feed every keystroke here; commits + schedules a save when parseable. */
  setDraft: (next: string) => void
  /** Flush a pending save now (blur / Enter / form submit). */
  commit: () => void
}

function parse(raw: string): number | null {
  const n = Number(raw)
  if (!raw.trim() || !Number.isFinite(n) || n <= 0) return null
  // Column is NUMERIC(10,2); reject anything it can't store rather than
  // letting the backend 422.
  if (n > 99999999.99) return null
  return Math.round(n * 100) / 100
}

export function useAnomalyThreshold(): AnomalyThreshold {
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD)
  const [draft, setDraftState] = useState(String(DEFAULT_THRESHOLD))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<number | null>(null)
  // Last value known to be on the server — restored if a save fails.
  const committed = useRef(DEFAULT_THRESHOLD)

  useEffect(() => {
    let cancelled = false
    api.settings.anomaly
      .get()
      .then((prefs) => {
        if (cancelled) return
        setThreshold(prefs.anomaly_threshold)
        setDraftState(String(prefs.anomaly_threshold))
        committed.current = prefs.anomaly_threshold
      })
      .catch(() => {
        // Non-fatal: fall back to the default so the panel still works
        // read-only rather than blocking on a settings fetch.
        if (!cancelled) setError('Could not load your threshold.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const save = useCallback(async (value: number) => {
    setSaving(true)
    setError('')
    try {
      const prefs = await api.settings.anomaly.patch(value)
      committed.current = prefs.anomaly_threshold
      setThreshold(prefs.anomaly_threshold)
    } catch {
      // Roll back to the last server-confirmed value so the UI never claims a
      // threshold that isn't actually persisted.
      setThreshold(committed.current)
      setDraftState(String(committed.current))
      setError('Could not save your threshold.')
    } finally {
      setSaving(false)
    }
  }, [])

  const setDraft = useCallback(
    (next: string) => {
      setDraftState(next)
      const parsed = parse(next)
      if (parsed === null) return
      setThreshold(parsed)
      pending.current = parsed
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        timer.current = null
        const value = pending.current
        pending.current = null
        if (value !== null && value !== committed.current) save(value)
      }, SAVE_DEBOUNCE_MS)
    },
    [save]
  )

  const commit = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    const value = pending.current
    pending.current = null
    if (value !== null && value !== committed.current) {
      save(value)
      return
    }
    // Draft was cleared or invalid — snap the input back to the live value so
    // the field can't be left showing something that isn't in effect.
    if (parse(draft) === null) setDraftState(String(committed.current))
  }, [draft, save])

  // On unmount, flush a still-pending save rather than dropping it — otherwise
  // typing a new threshold and immediately navigating to Settings would show
  // the stale value there. Fired bare (no state updates) since the component
  // is going away; a failure is silent by necessity.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
      const value = pending.current
      pending.current = null
      if (value !== null && value !== committed.current) {
        api.settings.anomaly.patch(value).catch(() => {})
      }
    },
    []
  )

  return { threshold, draft, loading, saving, error, setDraft, commit }
}
