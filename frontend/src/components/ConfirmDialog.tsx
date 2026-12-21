import { useEffect, useRef } from 'react'
import { AlertTriangle, CheckCircle2, X } from 'lucide-react'
import { usePreferences } from '../lib/preferences'

interface Props {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  tone?: 'danger' | 'primary'
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: Props) {
  const { bi } = usePreferences()
  const ref = useRef<HTMLDialogElement>(null)
  const resolvedConfirm = confirmLabel || bi('Hapus', 'Delete')

  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return
    if (open && !dlg.open) dlg.showModal()
    else if (!open && dlg.open) dlg.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="modal-dialog"
      aria-labelledby="confirm-dlg-title"
      aria-describedby="confirm-dlg-desc"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onCancel()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onCancel()
      }}
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-2">
          {tone === 'primary' ? (
            <CheckCircle2 size={18} className="text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle size={18} className="text-[var(--neg-text)] shrink-0" aria-hidden="true" />
          )}
          <h2 id="confirm-dlg-title" className="text-base font-bold m-0">
            {title}
          </h2>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon min-h-[34px] w-[34px]"
          onClick={onCancel}
          disabled={busy}
          aria-label={bi('Tutup dialog', 'Close dialog')}
        >
          <X size={16} />
        </button>
      </div>
      <div className="p-5 space-y-5">
        <p id="confirm-dlg-desc" className="text-sm text-[var(--ink-secondary)] m-0 leading-relaxed">
          {description}
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-secondary"
            autoFocus
            disabled={busy}
            onClick={onCancel}
          >
            {bi('Batal', 'Cancel')}
          </button>
          <button
            type="button"
            className={tone === 'primary' ? 'btn btn-primary rounded-full' : 'btn btn-danger rounded-full'}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? bi('Memproses...', 'Processing...') : resolvedConfirm}
          </button>
        </div>
      </div>
    </dialog>
  )
}
