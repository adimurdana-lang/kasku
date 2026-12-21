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
