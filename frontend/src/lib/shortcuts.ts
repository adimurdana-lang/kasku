export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable) return true
  if (target.closest('[contenteditable="true"]')) return true
  return false
}

export function hasOpenBlockingOverlay(): boolean {
  if (typeof document === 'undefined') return false
  return Boolean(
    document.querySelector(
      'dialog[open], [data-kasku-tour="open"], [data-kasku-ai-open="true"], [data-kasku-overlay-open="true"]',
    ),
  )
}
