import type { CSSProperties } from 'react'

export interface PopoverLayout {
  openUp: boolean
  style: CSSProperties
}

/**
 * Computes viewport-safe horizontal shift and vertical flip for a local-DOM popover
 * so it never clips off the left, right, or bottom edge (including inside <dialog>).
 */
export function computePopoverLayout(
  triggerRect: DOMRect,
  panelWidth: number,
  panelHeight: number,
  preferredAlign: 'left' | 'right' = 'left',
  margin = 12,
): PopoverLayout {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const effectiveW = Math.min(panelWidth, vw - margin * 2)

  const spaceBelow = vh - triggerRect.bottom
  const openUp = spaceBelow < panelHeight && triggerRect.top > spaceBelow

  let desiredLeft =
    preferredAlign === 'right' ? triggerRect.right - effectiveW : triggerRect.left

  if (desiredLeft + effectiveW > vw - margin) {
    desiredLeft = vw - margin - effectiveW
  }
  if (desiredLeft < margin) {
    desiredLeft = margin
  }

  const offsetLeft = desiredLeft - triggerRect.left

  return {
    openUp,
    style: {
      left: `${offsetLeft}px`,
      right: 'auto',
      width: `${effectiveW}px`,
    },
  }
}

/**
 * Computes viewport-safe fixed coordinates for Top-Layer popovers (`popover="manual"`)
 * so floating calendars/dropdowns escape modal `<dialog>` overflow clipping cleanly.
 */
export function computeFixedPopoverLayout(
  triggerRect: DOMRect,
  panelWidth: number,
  panelHeight: number,
  preferredAlign: 'left' | 'right' = 'left',
  margin = 12,
  gap = 8,
): PopoverLayout {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const effectiveW = Math.min(panelWidth, vw - margin * 2)

  const spaceBelow = vh - triggerRect.bottom - margin
  const spaceAbove = triggerRect.top - margin
  const openUp = spaceBelow < panelHeight && spaceAbove > spaceBelow

  let desiredLeft =
    preferredAlign === 'right' ? triggerRect.right - effectiveW : triggerRect.left

  if (desiredLeft + effectiveW > vw - margin) {
    desiredLeft = vw - margin - effectiveW
  }
  if (desiredLeft < margin) {
    desiredLeft = margin
  }

  const availableV = (openUp ? spaceAbove : spaceBelow) - gap
  const maxHeight = Math.max(180, Math.min(panelHeight + 48, availableV))

  return {
    openUp,
    style: {
      position: 'fixed',
      inset: 'auto',
      margin: 0,
      left: `${desiredLeft}px`,
      width: `${effectiveW}px`,
      maxHeight: `${maxHeight}px`,
      ...(openUp
        ? { bottom: `${vh - triggerRect.top + gap}px` }
        : { top: `${triggerRect.bottom + gap}px` }),
    },
  }
}
