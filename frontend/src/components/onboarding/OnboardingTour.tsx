'use client'

import { useEffect, useRef, useState, useCallback, useLayoutEffect } from 'react'
import { useFocusTrap } from '@/lib/useFocusTrap'
import { usePathname } from 'next/navigation'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth/AuthProvider'
import { tourSteps, type PreviewId, type TourStep } from './steps'

interface TargetRect {
  top: number
  left: number
  width: number
  height: number
}

type TooltipPlacement = 'bottom' | 'top' | 'center'

interface TooltipPosition {
  top?: number
  left?: number
  placement: TooltipPlacement
  arrowLeft?: number // px from card's left edge to arrow center
}

const CARD_WIDTH = 440
const CARD_APPROX_HEIGHT = 380
const CARD_GAP = 18
const VIEWPORT_MARGIN = 16

export default function OnboardingTour() {
  const { isAuthenticated, loading } = useAuth()
  const pathname = usePathname()
  const [run, setRun] = useState(false)
  const [checked, setChecked] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)
  const [rect, setRect] = useState<TargetRect | null>(null)
  const step: TourStep | undefined = tourSteps[stepIndex]
  const cardRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)

  // Reset the "checked" gate when leaving /dashboard so returning here
  // (e.g. via the Replay tour button in Settings) re-fetches the flag.
  useEffect(() => {
    if (pathname !== '/dashboard') setChecked(false)
  }, [pathname])

  // ── Fire tour on first login (tour_dismissed_at is null) ──────────────────
  useEffect(() => {
    if (loading || !isAuthenticated || checked) return
    if (pathname !== '/dashboard') return

    let cancelled = false
    ;(async () => {
      try {
        const prefs = await api.settings.onboarding.get()
        if (!cancelled && prefs.tour_dismissed_at === null) {
          setRun(true)
          setStepIndex(0)
        }
      } catch {
        // silent — skip is better than repeated attempts on transient errors
      } finally {
        if (!cancelled) setChecked(true)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, loading, checked, pathname])

  // ── Measure the target rect on every step change, resize, scroll ──────────
  useLayoutEffect(() => {
    if (!run || !step) return
    if (!step.target) {
      setRect(null)
      return
    }

    const measure = () => {
      const el = document.querySelector<HTMLElement>(step.target!)
      if (!el) {
        setRect(null)
        return
      }
      const r = el.getBoundingClientRect()
      const pad = step.padding ?? 6
      setRect({
        top: r.top - pad,
        left: r.left - pad,
        width: r.width + pad * 2,
        height: r.height + pad * 2,
      })
    }
    measure()

    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [run, step])

  const dismissTour = useCallback(async () => {
    try {
      await api.settings.onboarding.patch({
        tour_dismissed_at: new Date().toISOString(),
      })
    } catch {
      // silent
    }
  }, [])

  const handleSkip = useCallback(() => {
    setRun(false)
    void dismissTour()
  }, [dismissTour])

  const handleNext = useCallback(() => {
    if (stepIndex >= tourSteps.length - 1) {
      setRun(false)
      void dismissTour()
      return
    }
    setStepIndex((i) => i + 1)
  }, [stepIndex, dismissTour])

  const handleBack = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1))
  }, [])

  useEffect(() => {
    if (!run) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleSkip()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [run, handleSkip])

  // Trap focus within the tour card while it runs (moves focus to Next).
  useFocusTrap(cardRef, run, nextRef)

  if (!run || !step) return null

  const isFirst = stepIndex === 0
  const isLast = stepIndex === tourSteps.length - 1
  const totalSteps = tourSteps.length
  const isCentered = !step.target || !rect
  const position = isCentered ? null : computePosition(rect!)

  return (
    <>
      <style>{TOUR_CSS}</style>

      {/* Soft dimming layer — clickable dead zone that skips the tour.
          Target stays fully bright and interactive (no cutout needed). */}
      <div className="tour-scrim" onClick={handleSkip} />

      {/* Highlight ring around the anchored target (thin gold, no cutout). */}
      {!isCentered && rect && (
        <div
          className="tour-ring"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          }}
        />
      )}

      {/* Card */}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className={`tour-card ${isCentered ? 'tour-card-center' : 'tour-card-anchored'}`}
        style={
          isCentered
            ? undefined
            : {
                position: 'fixed',
                top: position?.top,
                left: position?.left,
                width: CARD_WIDTH,
              }
        }
        onClick={(e) => e.stopPropagation()}
        data-placement={position?.placement ?? 'center'}
      >
        {/* Arrow — only rendered for anchored placements */}
        {!isCentered && position && position.placement !== 'center' && (
          <div
            className="tour-arrow"
            data-placement={position.placement}
            style={{ left: position.arrowLeft }}
          />
        )}

        <div className="tour-preview">
          <TourPreview id={step.preview} />
        </div>

        <div className="tour-body-area">
          <h2 id="tour-title" className="tour-title">{step.title}</h2>
          <p className="tour-body">{step.content}</p>
        </div>

        <div className="tour-footer">
          <button type="button" className="tour-skip" onClick={handleSkip}>
            Maybe later
          </button>
          <div className="tour-controls">
            <span className="tour-progress">
              {stepIndex + 1} of {totalSteps}
            </span>
            {!isFirst && (
              <button type="button" className="tour-back" onClick={handleBack}>
                Back
              </button>
            )}
            <button
              ref={nextRef}
              type="button"
              className="tour-next"
              onClick={handleNext}
            >
              {isLast ? 'Done' : isFirst ? 'Show me around' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

// ── Positioning helper ───────────────────────────────────────────────────────

function computePosition(rect: TargetRect): TooltipPosition {
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1200

  const spaceBelow = viewportH - (rect.top + rect.height)
  const spaceAbove = rect.top

  const placement: TooltipPlacement =
    spaceBelow >= CARD_APPROX_HEIGHT + CARD_GAP || spaceBelow > spaceAbove
      ? 'bottom'
      : 'top'

  const top =
    placement === 'bottom'
      ? rect.top + rect.height + CARD_GAP
      : rect.top - CARD_APPROX_HEIGHT - CARD_GAP

  // Center horizontally on the target, clamp to viewport.
  const targetCenterX = rect.left + rect.width / 2
  const idealLeft = targetCenterX - CARD_WIDTH / 2
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(idealLeft, viewportW - CARD_WIDTH - VIEWPORT_MARGIN),
  )

  // Arrow points at the target's horizontal center, relative to card's left edge.
  const arrowLeft = Math.max(20, Math.min(targetCenterX - left, CARD_WIDTH - 20))

  return { top, left, placement, arrowLeft }
}

// ── Preview illustrations ────────────────────────────────────────────────────

function TourPreview({ id }: { id: PreviewId }) {
  return (
    <div className="tour-preview-inner">
      {id === 'welcome' && <WelcomePreview />}
      {id === 'add' && <AddPreview />}
      {id === 'entries' && <EntriesPreview />}
      {id === 'analytics' && <AnalyticsPreview />}
      {id === 'telegram' && <TelegramPreview />}
    </div>
  )
}

function WelcomePreview() {
  return (
    <svg viewBox="0 0 260 140" aria-hidden preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="wgold" x1="0" x2="1">
          <stop offset="0" stopColor="#c9942b" stopOpacity="0.3" />
          <stop offset="1" stopColor="#c9942b" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Stacked category chips */}
      <g transform="translate(28 32)">
        {['food', 'coffee', 'subs'].map((label, i) => (
          <g key={label} transform={`translate(0 ${i * 26})`}>
            <rect
              x="0"
              y="0"
              width="120"
              height="20"
              rx="10"
              fill="#161616"
              stroke="#2a2a2a"
            />
            <circle cx="14" cy="10" r="2.5" fill="#c9942b" />
            <text
              x="26"
              y="14"
              fill="#e5e1d8"
              fontFamily="var(--font-jetbrains), monospace"
              fontSize="10.5"
              letterSpacing="0.02em"
            >
              {label}
            </text>
          </g>
        ))}
      </g>
      {/* Amount bar chart */}
      <g transform="translate(180 30)">
        {[52, 82, 38, 68].map((h, i) => (
          <rect
            key={i}
            x={i * 15}
            y={90 - h}
            width="9"
            height={h}
            fill="url(#wgold)"
            stroke="#c9942b"
            strokeOpacity="0.4"
          />
        ))}
      </g>
    </svg>
  )
}

function AddPreview() {
  return (
    <svg viewBox="0 0 260 140" aria-hidden preserveAspectRatio="xMidYMid meet">
      {/* Mock form */}
      <g transform="translate(28 20)">
        <text
          x="0"
          y="8"
          fill="#888"
          fontFamily="var(--font-ibm-plex), sans-serif"
          fontSize="8"
          letterSpacing="0.15em"
        >
          AMOUNT
        </text>
        <rect
          x="0"
          y="14"
          width="100"
          height="26"
          fill="#0f0f0f"
          stroke="#2a2a2a"
        />
        <text
          x="10"
          y="32"
          fill="#e5e1d8"
          fontFamily="var(--font-jetbrains), monospace"
          fontSize="13"
        >
          $ 7.50
        </text>

        <text
          x="120"
          y="8"
          fill="#888"
          fontFamily="var(--font-ibm-plex), sans-serif"
          fontSize="8"
          letterSpacing="0.15em"
        >
          CATEGORY
        </text>
        <rect
          x="120"
          y="14"
          width="90"
          height="26"
          fill="#0f0f0f"
          stroke="#2a2a2a"
        />
        <text
          x="130"
          y="32"
          fill="#e5e1d8"
          fontFamily="var(--font-jetbrains), monospace"
          fontSize="12"
        >
          food
        </text>
        <path
          d="M 198 25 l 4 5 l 4 -5"
          stroke="#888"
          strokeWidth="1.2"
          fill="none"
        />

        {/* CTA button */}
        <rect
          x="0"
          y="60"
          width="80"
          height="26"
          fill="#c9942b"
          rx="2"
        />
        <text
          x="18"
          y="76"
          fill="#0f0f0f"
          fontFamily="var(--font-ibm-plex), sans-serif"
          fontSize="10"
          fontWeight="500"
          letterSpacing="0.06em"
        >
          + ADD
        </text>
      </g>
    </svg>
  )
}

function EntriesPreview() {
  const rows = [
    { d: 'jul 10', c: 'food', a: '$ 7.50' },
    { d: 'jul 09', c: 'subs', a: '$ 12.99' },
    { d: 'jul 08', c: 'coffee', a: '$ 4.20' },
    { d: 'jul 07', c: 'food', a: '$ 22.10' },
  ]
  return (
    <svg viewBox="0 0 260 140" aria-hidden preserveAspectRatio="xMidYMid meet">
      <g transform="translate(24 16)">
        {/* Column headers */}
        <text
          x="0"
          y="6"
          fill="#c9942b"
          fontFamily="var(--font-ibm-plex), sans-serif"
          fontSize="7"
          letterSpacing="0.2em"
          opacity="0.75"
        >
          DATE
        </text>
        <text
          x="88"
          y="6"
          fill="#c9942b"
          fontFamily="var(--font-ibm-plex), sans-serif"
          fontSize="7"
          letterSpacing="0.2em"
          opacity="0.75"
        >
          CATEGORY
        </text>
        <text
          x="212"
          y="6"
          fill="#c9942b"
          fontFamily="var(--font-ibm-plex), sans-serif"
          fontSize="7"
          letterSpacing="0.2em"
          opacity="0.75"
          textAnchor="end"
        >
          AMOUNT
        </text>
        <line x1="0" y1="12" x2="212" y2="12" stroke="#2a2a2a" />
        {rows.map((r, i) => (
          <g key={i} transform={`translate(0 ${22 + i * 26})`}>
            <text
              x="0"
              y="8"
              fill="#888"
              fontFamily="var(--font-jetbrains), monospace"
              fontSize="10"
            >
              {r.d}
            </text>
            <text
              x="88"
              y="8"
              fill="#e5e1d8"
              fontFamily="var(--font-jetbrains), monospace"
              fontSize="10"
            >
              {r.c}
            </text>
            <text
              x="212"
              y="8"
              fill="#c9942b"
              fontFamily="var(--font-jetbrains), monospace"
              fontSize="10.5"
              textAnchor="end"
            >
              {r.a}
            </text>
            <line
              x1="0"
              y1="16"
              x2="212"
              y2="16"
              stroke="#1e1e1e"
            />
          </g>
        ))}
      </g>
    </svg>
  )
}

function AnalyticsPreview() {
  // Circumference-normalized donut: pathLength=100 lets dasharray use percents.
  // Three slices: food 45%, subs 30%, entertainment 25%.
  return (
    <svg viewBox="0 0 260 140" aria-hidden preserveAspectRatio="xMidYMid meet">
      {/* Donut */}
      <g transform="translate(70 70)">
        <circle r="42" fill="none" stroke="#161616" strokeWidth="12" />
        <circle
          r="42"
          fill="none"
          strokeWidth="12"
          pathLength="100"
          stroke="#c9942b"
          strokeDasharray="45 100"
          transform="rotate(-90)"
        />
        <circle
          r="42"
          fill="none"
          strokeWidth="12"
          pathLength="100"
          stroke="#22c55e"
          strokeDasharray="30 100"
          strokeDashoffset="-45"
          transform="rotate(-90)"
        />
        <circle
          r="42"
          fill="none"
          strokeWidth="12"
          pathLength="100"
          stroke="#3b82f6"
          strokeDasharray="25 100"
          strokeDashoffset="-75"
          transform="rotate(-90)"
        />
        {/* Center total */}
        <text
          textAnchor="middle"
          y="0"
          fill="#e5e1d8"
          fontFamily="var(--font-jetbrains), monospace"
          fontSize="13"
        >
          $85.73
        </text>
        <text
          textAnchor="middle"
          y="14"
          fill="#444"
          fontFamily="var(--font-ibm-plex), sans-serif"
          fontSize="7"
          letterSpacing="0.25em"
        >
          TOTAL
        </text>
      </g>
      {/* Legend */}
      <g transform="translate(150 34)">
        {[
          { color: '#c9942b', label: 'food', pct: '45%' },
          { color: '#22c55e', label: 'subs', pct: '30%' },
          { color: '#3b82f6', label: 'ent.', pct: '25%' },
        ].map((row, i) => (
          <g key={row.label} transform={`translate(0 ${i * 24})`}>
            <rect x="0" y="0" width="10" height="10" rx="2" fill={row.color} />
            <text
              x="20"
              y="9"
              fill="#e5e1d8"
              fontFamily="var(--font-jetbrains), monospace"
              fontSize="10.5"
              letterSpacing="0.02em"
            >
              {row.label}
            </text>
            <text
              x="86"
              y="9"
              fill="#888"
              fontFamily="var(--font-jetbrains), monospace"
              fontSize="10.5"
              textAnchor="end"
            >
              {row.pct}
            </text>
          </g>
        ))}
      </g>
    </svg>
  )
}

function TelegramPreview() {
  return (
    <svg viewBox="0 0 260 140" aria-hidden preserveAspectRatio="xMidYMid meet">
      {/* Chat bubble — user */}
      <g transform="translate(24 22)">
        <rect
          x="0"
          y="0"
          width="170"
          height="32"
          rx="16"
          fill="#161616"
          stroke="#2a2a2a"
        />
        <text
          x="16"
          y="20"
          fill="#e5e1d8"
          fontFamily="var(--font-jetbrains), monospace"
          fontSize="12"
        >
          /add coffee 4.50
        </text>
      </g>
      {/* Bot reply */}
      <g transform="translate(66 74)">
        <rect
          x="0"
          y="0"
          width="170"
          height="32"
          rx="16"
          fill="rgba(201, 148, 43, 0.09)"
          stroke="rgba(201, 148, 43, 0.4)"
        />
        <text
          x="16"
          y="20"
          fill="#c9942b"
          fontFamily="var(--font-jetbrains), monospace"
          fontSize="12"
        >
          logged · $4.50 coffee
        </text>
      </g>
    </svg>
  )
}

// ── Styles ───────────────────────────────────────────────────────────────────

const TOUR_CSS = `
.tour-scrim {
  position: fixed;
  inset: 0;
  z-index: 9998;
  background: rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(1px);
  -webkit-backdrop-filter: blur(1px);
  animation: tour-fade 220ms ease-out both;
}

/* Thin gold ring around the anchored target — target stays fully bright */
.tour-ring {
  position: fixed;
  z-index: 9999;
  pointer-events: none;
  border: 1px solid var(--accent);
  border-radius: 4px;
  box-shadow:
    0 0 0 1px rgba(201, 148, 43, 0.25),
    0 0 24px 4px rgba(201, 148, 43, 0.15);
  transition: top 220ms cubic-bezier(0.16, 1, 0.3, 1),
              left 220ms cubic-bezier(0.16, 1, 0.3, 1),
              width 220ms cubic-bezier(0.16, 1, 0.3, 1),
              height 220ms cubic-bezier(0.16, 1, 0.3, 1);
  animation: tour-ring-pulse 2s ease-in-out infinite;
}

/* Card */
.tour-card {
  z-index: 10000;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text-1);
  border-radius: 3px;
  box-shadow:
    0 24px 60px -20px rgba(0, 0, 0, 0.75),
    0 0 0 1px rgba(201, 148, 43, 0.04) inset;
  padding: 0;
  animation: tour-card-in 260ms cubic-bezier(0.16, 1, 0.3, 1) both;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  min-height: 380px;
}

.tour-card::before {
  content: '';
  position: absolute;
  inset: 5px;
  border: 1px solid rgba(201, 148, 43, 0.1);
  border-radius: 2px;
  pointer-events: none;
  z-index: 1;
}

.tour-card-center {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: ${CARD_WIDTH}px;
}

/* Arrow (rotated square) */
.tour-arrow {
  position: absolute;
  width: 10px;
  height: 10px;
  background: var(--surface);
  transform: rotate(45deg) translateX(-50%);
  z-index: 2;
}
.tour-arrow[data-placement="bottom"] {
  top: -6px;
  border-top: 1px solid var(--border);
  border-left: 1px solid var(--border);
}
.tour-arrow[data-placement="top"] {
  bottom: -6px;
  border-bottom: 1px solid var(--border);
  border-right: 1px solid var(--border);
}

/* Preview panel — flex-grows so it visually dominates the card */
.tour-preview {
  position: relative;
  z-index: 2;
  background:
    linear-gradient(to bottom, rgba(201, 148, 43, 0.06), transparent 80%),
    #0a0a0a;
  border-bottom: 1px solid var(--border);
  padding: 1rem;
  flex: 1;
  min-height: 210px;
  display: flex;
}
.tour-preview-inner {
  flex: 1;
  border: 1px solid var(--border);
  border-radius: 2px;
  background: var(--surface);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
}
.tour-preview-inner svg {
  width: 100%;
  height: 100%;
  display: block;
}

/* Body */
.tour-body-area {
  position: relative;
  z-index: 2;
  padding: 1rem 1.25rem 0.5rem;
}

.tour-title {
  font-family: var(--font-playfair), 'Playfair Display', Georgia, serif;
  font-size: 1.15rem;
  font-weight: 500;
  color: var(--text-1);
  margin: 0 0 0.35rem;
  letter-spacing: -0.015em;
  line-height: 1.15;
}

.tour-body {
  font-family: var(--font-ibm-plex), sans-serif;
  font-size: 0.8125rem;
  line-height: 1.5;
  color: var(--text-2);
  margin: 0;
}

/* Footer */
.tour-footer {
  position: relative;
  z-index: 2;
  padding: 0.75rem 1.25rem 1rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
.tour-controls {
  display: flex;
  gap: 0.6rem;
  align-items: center;
}
.tour-progress {
  font-family: var(--font-jetbrains), monospace;
  font-size: 0.6875rem;
  letter-spacing: 0.05em;
  color: var(--text-2);
  margin-right: 0.35rem;
  white-space: nowrap;
}

.tour-skip {
  background: transparent;
  border: 1px solid transparent;
  color: var(--text-2);
  font-family: var(--font-ibm-plex), sans-serif;
  font-size: 0.75rem;
  font-weight: 500;
  letter-spacing: 0.04em;
  padding: 0.5rem 1rem;
  border-radius: 999px;
  cursor: pointer;
  transition: color 140ms ease, background 140ms ease;
  white-space: nowrap;
}
.tour-skip:hover {
  color: var(--text-1);
  background: var(--surface-2);
}

.tour-back {
  background: transparent;
  color: var(--text-2);
  border: 1px solid var(--border);
  font-family: var(--font-ibm-plex), sans-serif;
  font-size: 0.6875rem;
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 0.5rem 0.9rem;
  border-radius: 999px;
  cursor: pointer;
  transition: color 140ms ease, border-color 140ms ease, background 140ms ease;
  white-space: nowrap;
}
.tour-back:hover {
  color: var(--text-1);
  border-color: var(--border-light);
  background: var(--surface-2);
}

.tour-next {
  background: var(--accent);
  color: #0f0f0f;
  border: 1px solid var(--accent);
  font-family: var(--font-ibm-plex), sans-serif;
  font-size: 0.6875rem;
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 0.5rem 1.1rem;
  border-radius: 999px;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease;
  white-space: nowrap;
}
.tour-next:hover {
  background: #e0a830;
  border-color: #e0a830;
}

@keyframes tour-fade {
  from { opacity: 0 }
  to { opacity: 1 }
}
@keyframes tour-card-in {
  from { opacity: 0; transform: translateY(6px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
.tour-card-center {
  animation: tour-card-center-in 260ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
@keyframes tour-card-center-in {
  from { opacity: 0; transform: translate(-50%, -46%) scale(0.98); }
  to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
}

@keyframes tour-ring-pulse {
  0%, 100% { box-shadow: 0 0 0 1px rgba(201, 148, 43, 0.25), 0 0 24px 4px rgba(201, 148, 43, 0.15); }
  50%      { box-shadow: 0 0 0 2px rgba(201, 148, 43, 0.4),  0 0 32px 6px rgba(201, 148, 43, 0.25); }
}

/* Reduced motion: the card just appears at rest, and the ring holds a steady
   glow with no pulse and no slide between targets (instant reposition). */
@media (prefers-reduced-motion: reduce) {
  .tour-scrim,
  .tour-card,
  .tour-card-center { animation: none; }
  .tour-ring { animation: none; transition: none; }
}
`
