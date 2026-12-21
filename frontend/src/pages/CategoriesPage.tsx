import { useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { BucketKey, Category } from '../types'
import { api } from '../lib/api'
import { getBucketMeta, localizeCategoryName } from '../lib/format'
import { usePreferences } from '../lib/preferences'
import { useToast } from '../lib/toast'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { CustomSelect } from '../components/ui/CustomSelect'
import { ColorSwatchPicker } from '../components/ui/ColorSwatchPicker'

interface Props {
  categories: Category[]
  onRefresh: () => void
}

export function CategoriesPage({ categories, onRefresh }: Props) {
  const { lang, bi } = usePreferences()
  const toast = useToast()
  const bucketMeta = getBucketMeta(lang)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [bucket, setBucket] = useState<BucketKey>('needs')
  const [color, setColor] = useState('#137A50')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmCat, setConfirmCat] = useState<Category | null>(null)

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    const trimmed = name.trim()
    if (!trimmed) {
      setErr(bi('Nama kategori wajib diisi.', 'Category name is required.'))
      return
    }
    setBusy(true)
    try {
      await api('/api/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: trimmed,
          kind,
          bucket: kind === 'expense' ? bucket : null,
          color,
        }),
      })
      setName('')
      toast.success(bi(`Kategori "${trimmed}" ditambahkan.`, `Category "${trimmed}" added.`))
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menambah kategori', 'Failed to add category'))
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!confirmCat) return
    setBusy(true)
    try {
      await api(`/api/categories/${confirmCat.id}`, { method: 'DELETE' })
      toast.success(bi('Kategori dihapus.', 'Category deleted.'))
      setConfirmCat(null)
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal menghapus kategori', 'Failed to delete category'))
    } finally {
      setBusy(false)
    }
  }

  const handleChangeColor = async (cat: Category, nextHex: string) => {
    setErr('')
    try {
      await api(`/api/categories/${cat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ color: nextHex }),
      })
      toast.success(bi('Warna kategori diperbarui.', 'Category color updated.'))
      onRefresh()
    } catch (e: any) {
      setErr(e?.message || bi('Gagal mengubah warna kategori', 'Failed to update category color'))
    }
  }

  const active = categories.filter((c) => !c.is_archived)

  return (
    <div className="flex flex-col gap-6">
      <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed">
        {bi(
          'Tiap kategori pengeluaran terhubung ke salah satu pos budget biar ringkasan keisi otomatis.',
          'Each expense category maps to a budget bucket so summaries fill automatically.',
        )}
      </p>

      {err && <div role="alert" className="text-xs font-medium text-[var(--neg-text)] bg-[var(--neg-bg)] px-4 py-3 rounded-[10px]">{err}</div>}

      <section data-tour="cat-form" className="surface-card p-6 flex flex-col gap-5">
        <h2 className="text-base font-bold">{bi('Tambah Kategori', 'Add Category')}</h2>
        <form onSubmit={handleCreate} noValidate className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label htmlFor="cat-name" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Nama', 'Name')}</label>
            <input id="cat-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder={bi('Mis. Kolam Ikan / Sertifikasi', 'e.g. Hobbies / Certifications')} className="input-field" />
          </div>
          <div>
            <label htmlFor="cat-kind" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Tipe', 'Type')}</label>
            <CustomSelect
              id="cat-kind"
              value={kind}
              onChange={(v) => setKind(v as any)}
              ariaLabel={bi('Tipe kategori', 'Category type')}
              options={[
                { value: 'expense', label: bi('Pengeluaran', 'Expense') },
                { value: 'income', label: bi('Pemasukan', 'Income') },
              ]}
            />
          </div>
          {kind === 'expense' && (
            <div>
              <label htmlFor="cat-bucket" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Masuk Pos', 'Bucket')}</label>
              <CustomSelect
                id="cat-bucket"
                value={bucket}
                onChange={(v) => setBucket(v as BucketKey)}
                ariaLabel={bi('Masuk Pos', 'Bucket')}
                options={(Object.keys(bucketMeta) as BucketKey[]).map((k) => ({
                  value: k,
                  label: bucketMeta[k].label,
                  dotColor: bucketMeta[k].color,
                }))}
              />
            </div>
          )}
          <div>
            <label htmlFor="cat-color" className="block text-xs font-semibold text-[var(--ink-secondary)] mb-2">{bi('Warna', 'Color')}</label>
            <ColorSwatchPicker
              id="cat-color"
              value={color}
              onChange={setColor}
              ariaLabel={bi('Pilih warna kategori', 'Choose category color')}
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Plus size={15} /> {bi('Tambah', 'Add')}
            </button>
          </div>
        </form>
      </section>

      <div data-tour="cat-list" className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="surface-card p-6 flex flex-col gap-4 overflow-visible">
          <h2 className="text-base font-bold">{bi('Pengeluaran', 'Expenses')}</h2>
          <ul className="list-none p-0 m-0 divide-y divide-[var(--border-hairline)]">
            {active
              .filter((c) => c.kind === 'expense')
              .map((c) => {
                const label = localizeCategoryName(c.name, lang)
                return (
                  <li key={c.id} className="py-3 min-h-[52px] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="flex items-center justify-center shrink-0">
                        <ColorSwatchPicker
                          compact
                          value={c.color}
                          onChange={(hex) => handleChangeColor(c, hex)}
                          ariaLabel={bi(`Ubah warna ${label}`, `Change color for ${label}`)}
                        />
                      </div>
                      <span className="font-medium text-sm leading-5 truncate">{label}</span>
                      {c.bucket && (
                        <span className="inline-flex items-center leading-none text-[11px] font-semibold px-2 py-1 rounded-[7px] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] shrink-0">
                          {bucketMeta[c.bucket].short}
                        </span>
                      )}
                    </div>
                    <button type="button" className="btn btn-ghost btn-icon shrink-0 md:min-h-[34px] md:w-[34px]" onClick={() => setConfirmCat(c)} aria-label={bi(`Hapus kategori ${label}`, `Delete category ${label}`)}>
                      <Trash2 size={14} />
                    </button>
                  </li>
                )
              })}
          </ul>
        </div>

        <div className="surface-card p-6 flex flex-col gap-4 overflow-visible">
          <h2 className="text-base font-bold">{bi('Pemasukan', 'Income')}</h2>
          <ul className="list-none p-0 m-0 divide-y divide-[var(--border-hairline)]">
            {active
              .filter((c) => c.kind === 'income')
              .map((c) => {
                const label = localizeCategoryName(c.name, lang)
                return (
                  <li key={c.id} className="py-3 min-h-[52px] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="flex items-center justify-center shrink-0">
                        <ColorSwatchPicker
                          compact
                          value={c.color}
                          onChange={(hex) => handleChangeColor(c, hex)}
                          ariaLabel={bi(`Ubah warna ${label}`, `Change color for ${label}`)}
                        />
                      </div>
                      <span className="font-medium text-sm leading-5 truncate">{label}</span>
                    </div>
                    <button type="button" className="btn btn-ghost btn-icon shrink-0 md:min-h-[34px] md:w-[34px]" onClick={() => setConfirmCat(c)} aria-label={bi(`Hapus kategori ${label}`, `Delete category ${label}`)}>
                      <Trash2 size={14} />
                    </button>
                  </li>
                )
              })}
          </ul>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmCat)}
        title={bi(`Hapus kategori "${confirmCat ? localizeCategoryName(confirmCat.name, lang) : ''}"?`, `Delete category "${confirmCat ? localizeCategoryName(confirmCat.name, lang) : ''}"?`)}
        description={bi(
          'Jika kategori sudah dipakai pada transaksi atau anggaran, kategori akan diarsipkan agar riwayat tetap utuh.',
          'If this category is already used by transactions or budgets, it will be archived to preserve history.',
        )}
        confirmLabel={bi('Lanjutkan', 'Continue')}
        busy={busy}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmCat(null)}
      />
    </div>
  )
}
