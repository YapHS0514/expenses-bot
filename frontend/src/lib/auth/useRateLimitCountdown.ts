'use client'

import { useEffect, useRef, useState } from 'react'

export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}:${rem.toString().padStart(2, '0')}`
}

// Tracks a rate-limit retry deadline as an absolute timestamp so that
// tab-switch / clock-drift doesn't skew the countdown.
export function useRateLimitCountdown() {
  const [remaining, setRemaining] = useState(0)
  const deadlineRef = useRef<number | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [])

  function start(seconds: number) {
    deadlineRef.current = Date.now() + seconds * 1000
    setRemaining(seconds)
    if (intervalRef.current) clearInterval(intervalRef.current)
    intervalRef.current = setInterval(() => {
      const deadline = deadlineRef.current
      if (deadline == null) return
      const secs = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setRemaining(secs)
      if (secs <= 0 && intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }, 1000)
  }

  return { remaining, start, formatted: formatCountdown(remaining) }
}
