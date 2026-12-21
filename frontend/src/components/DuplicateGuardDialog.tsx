import { useEffect, useRef } from 'react'
import { AlertTriangle, ArrowUpRight, Clock, X } from 'lucide-react'
import type { DuplicateMatch } from '../lib/duplicateCheck'
import { usePreferences } from '../lib/preferences'
import { KasKuMascot } from './KasKuMascot'

interface Props {
  match: DuplicateMatch | null
  busy?: boolean
  onViewExisting?: () => void
  onParkCooling?: () => void
  onProceed: () => void
  onCancel: () => void
}

export function DuplicateGuardDialog({
  match,
  busy = false,
  onViewExisting,
  onParkCooling,
  onProceed,
  onCancel,
}: Props) {
  const { bi } = usePreferences()
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return
    if (match && !dlg.open) dlg.showModal()
    else if (!match && dlg.open) dlg.close()
  }, [match])

  const isNeg = match?.overspendTone === 'neg'

  return (
    <dialog
      ref={ref}
      className="modal-dialog"
      aria-labelledby="dup-guard-title"
      aria-describedby="dup-guard-desc"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onCancel()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onCancel()
      }}
    >
      {match && (
        <>
          <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-hairline)] gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <KasKuMascot mood="alert" size={30} />
              <h2 id="dup-guard-title" className="text-[15.5px] font-bold m-0 text-[var(--ink-primary)] truncate">
                {bi(match.titleId, match.titleEn)}
              </h2>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon min-h-[34px] w-[34px] shrink-0"
              onClick={onCancel}
              disabled={busy}
              aria-label={bi('Tutup peringatan', 'Close warning')}
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-5 flex flex-col gap-4 overflow-y-auto">
            <p id="dup-guard-desc" className="text-[13px] text-[var(--ink-secondary)] m-0 leading-relaxed">
              {bi(match.descriptionId, match.descriptionEn)}
            </p>

            {/* Existing record preview */}
            <div className="rounded-[12px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--ink-muted)]">
                  {bi('Data yang Sudah Tercatat', 'Existing Entry')}
                </div>
                <div className="text-[13.5px] font-bold text-[var(--ink-primary)] truncate mt-0.5">
                  {match.existingTitle}
                </div>
                <div className="text-[11.5px] text-[var(--ink-muted)] truncate mt-0.5">
                  {match.existingMeta}
                </div>
              </div>
              <div className="font-mono-num font-bold text-[14.5px] text-[var(--ink-primary)] whitespace-nowrap shrink-0 money-val">
                {match.existingAmountText}
              </div>
            </div>

            {/* Overspend / Boros check */}
            {(match.overspendNoteId || match.overspendNoteEn) && (
              <div
                className={`rounded-[12px] p-3.5 flex items-start gap-2.5 text-xs leading-relaxed border ${
                  isNeg
                    ? 'bg-[var(--neg-bg)] border-[var(--neg-border)] text-[var(--neg-text)]'
                    : 'bg-[var(--warn-bg)] border-[var(--warn-border)] text-[var(--warn-text)]'
                }`}
              >
                <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <strong className="block mb-0.5">
                    {bi('Cek Pola Boros', 'Spending Check')}
                  </strong>
                  <span>{bi(match.overspendNoteId || '', match.overspendNoteEn || '')}</span>
                </div>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                className="btn btn-secondary text-xs min-h-[38px]"
                disabled={busy}
                onClick={onCancel}
              >
                {bi('Batal', 'Cancel')}
              </button>
              {onParkCooling && (
                <button
                  type="button"
                  className="btn btn-secondary text-xs min-h-[38px]"
                  disabled={busy}
                  onClick={onParkCooling}
                >
                  <Clock size={14} aria-hidden="true" />
                  <span>{bi('Parkir 48 Jam', 'Pause 48h')}</span>
                </button>
              )}
              {onViewExisting && (
                <button
                  type="button"
                  className="btn btn-secondary text-xs min-h-[38px]"
                  disabled={busy}
                  onClick={onViewExisting}
                >
                  <span>{bi(match.viewLabelId || 'Lihat Data yang Ada', match.viewLabelEn || 'View Existing')}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary rounded-full text-xs min-h-[38px] px-4"
                disabled={busy}
                onClick={onProceed}
              >
                {busy
                  ? bi('Menyimpan...', 'Saving...')
                  : bi(match.proceedLabelId || 'Tetap Tambah Baru', match.proceedLabelEn || 'Add Anyway')}
              </button>
            </div>
          </div>
        </>
      )}
    </dialog>
  )
}
