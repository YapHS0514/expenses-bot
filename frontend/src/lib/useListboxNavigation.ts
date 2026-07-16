import * as React from 'react'

/**
 * Keyboard navigation for a vertical listbox / menu popup driven by
 * `aria-activedescendant` — DOM focus stays on the list container while an
 * `activeIndex` tracks the "virtually focused" option.
 *
 * The hook owns the index model and the key → action mapping
 * (Arrow / Home / End / Enter / Space / Escape / Tab). The consumer owns
 * rendering, opening, focus, `aria-activedescendant`, and scroll-into-view.
 *
 * Reuse for any single-select popup list: category pickers, comboboxes,
 * command palettes, context menus, etc.
 */
export interface ListboxNavigation {
  activeIndex: number
  setActiveIndex: React.Dispatch<React.SetStateAction<number>>
  /** Attach to the focused list container's `onKeyDown`. */
  handleKeyDown: (e: React.KeyboardEvent) => void
}

export function useListboxNavigation(params: {
  /** Number of options currently rendered. */
  itemCount: number
  /** Commit the option at `index` (Enter / Space). */
  onSelect: (index: number) => void
  /** Escape pressed — close and typically return focus to the trigger. */
  onEscape: () => void
  /** Tab pressed — close but let focus move on naturally (do not refocus). */
  onTab?: () => void
  /** Wrap around at the ends instead of clamping. Default false. */
  loop?: boolean
}): ListboxNavigation {
  const { itemCount, onSelect, onEscape, onTab, loop = false } = params
  const [activeIndex, setActiveIndex] = React.useState(0)

  const handleKeyDown = React.useCallback(
    (e: React.KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault()
          setActiveIndex((i) => (loop ? (i + 1) % itemCount : Math.min(itemCount - 1, i + 1)))
          break
        case 'ArrowUp':
          e.preventDefault()
          setActiveIndex((i) => (loop ? (i - 1 + itemCount) % itemCount : Math.max(0, i - 1)))
          break
        case 'Home':
          e.preventDefault()
          setActiveIndex(0)
          break
        case 'End':
          e.preventDefault()
          setActiveIndex(itemCount - 1)
          break
        case 'Enter':
        case ' ':
          e.preventDefault()
          onSelect(activeIndex)
          break
        case 'Escape':
          e.preventDefault()
          onEscape()
          break
        case 'Tab':
          onTab?.()
          break
      }
    },
    [itemCount, activeIndex, onSelect, onEscape, onTab, loop],
  )

  return { activeIndex, setActiveIndex, handleKeyDown }
}
