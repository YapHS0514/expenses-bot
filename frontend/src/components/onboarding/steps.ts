// Preview IDs map to <TourPreview /> variants in OnboardingTour.tsx.
export type PreviewId = 'welcome' | 'add' | 'entries' | 'analytics' | 'telegram'

export interface TourStep {
  // CSS selector for the element to spotlight. Omit for centered welcome/finish steps.
  target?: string
  title: string
  content: string
  // Extra pixels around the target's highlight ring.
  padding?: number
  // Which mini-illustration to render at the top of the card.
  preview: PreviewId
}

// 4 steps for PR5. PR4 (category management modal) will add a 5th step
// targeting `[data-tour="manage-categories"]` — plan.md:130.
export const tourSteps: TourStep[] = [
  {
    title: 'Welcome to The Ledger',
    content:
      'A two-minute tour of the essentials — add an expense, review entries, and connect Telegram if you prefer chat.',
    preview: 'welcome',
  },
  {
    target: '[data-tour="add-expense"]',
    title: 'Log an expense',
    content:
      'Amount, category, and an optional note — one form, thirty seconds.',
    padding: 8,
    preview: 'add',
  },
  {
    target: '[data-tour="entries-tab"]',
    title: 'Review your history',
    content:
      'The Entries tab lists every expense with filters. Click a row to edit or delete.',
    padding: 6,
    preview: 'entries',
  },
  {
    target: '[data-tour="analytics-tab"]',
    title: 'Analyze your spending',
    content:
      'The Analytics tab shows a concise pie chart of your spending per category. Hover a slice to see the details.',
    padding: 6,
    preview: 'analytics',
  },
  {
    target: '[data-tour="settings-gear"]',
    title: 'Log via Telegram',
    content:
      'Prefer chat? Link your account in Settings → Integrations and message the bot instead.',
    padding: 4,
    preview: 'telegram',
  },
]
