'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Check, Loader2, Pencil, Plus, Search, X } from 'lucide-react';
import {
  createResellerMenuAction,
  getResellerProducts,
  toggleResellerMenuActiveAction,
  updateResellerMenuStockPriceAction,
  type ResellerProductRow,
} from '@/lib/pos/actions/reseller-menu';
import { formatRupiah } from '@/lib/format';

type MenuFilter = 'all' | 'active' | 'inactive' | 'low_stock';

export function ResellerMenuClient({
  initialProducts,
}: {
  initialProducts: ResellerProductRow[];
}) {
  const [products, setProducts] = useState<ResellerProductRow[]>(initialProducts);
  const [filter, setFilter] = useState<MenuFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('10');
  const [leadTimeDays, setLeadTimeDays] = useState('1');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editStock, setEditStock] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function refreshList() {
    const latest = await getResellerProducts();
    setProducts(latest);
  }

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((item) => {
      if (filter === 'active' && !item.isActive) return false;
      if (filter === 'inactive' && item.isActive) return false;
      if (filter === 'low_stock' && item.stock > 5) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, filter, searchQuery]);

  async function handleAddMenu(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);

    const parsedPrice = Number.parseInt(price.replace(/[^0-9]/g, ''), 10);
    const parsedStock = Number.parseInt(stock.replace(/[^0-9]/g, ''), 10);
    const parsedLead = Number.parseInt(leadTimeDays.replace(/[^0-9]/g, ''), 10);

    const res = await createResellerMenuAction({
      name,
      price: Number.isFinite(parsedPrice) ? parsedPrice : 0,
      stock: Number.isFinite(parsedStock) ? parsedStock : 0,
      leadTimeDays: Number.isFinite(parsedLead) ? parsedLead : 1,
      description,
    });

    setSubmitting(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setMessage(res.message);
    setName('');
    setPrice('');
    setStock('10');
    setDescription('');
    await refreshList();
  }

  function startEdit(item: ResellerProductRow) {
    setEditingId(item.id);
    setEditPrice(String(item.price));
    setEditStock(String(item.stock));
    setError(null);
    setMessage(null);
  }

  async function handleSaveEdit(productId: string) {
    setError(null);
    setMessage(null);
    setSavingEdit(true);

    const parsedPrice = Number.parseInt(editPrice.replace(/[^0-9]/g, ''), 10);
    const parsedStock = Number.parseInt(editStock.replace(/[^0-9]/g, ''), 10);

    const res = await updateResellerMenuStockPriceAction({
      productId,
      price: Number.isFinite(parsedPrice) ? parsedPrice : 0,
      stock: Number.isFinite(parsedStock) ? parsedStock : 0,
    });

    setSavingEdit(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setEditingId(null);
    setMessage(res.message);
    await refreshList();
  }

  async function handleToggleActive(item: ResellerProductRow) {
    setError(null);
    setMessage(null);
    const res = await toggleResellerMenuActiveAction(item.id, !item.isActive);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setMessage(res.message);
    await refreshList();
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger-ink">
          {error}
        </p>
      ) : null}

      {message ? (
        <p role="status" className="rounded-xl bg-success-soft px-4 py-3 text-sm font-semibold text-success-ink">
          {message}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.35fr]">
        <form
          onSubmit={handleAddMenu}
          className="h-fit space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6"
        >
          <h2 className="text-lg font-extrabold text-ink">Tambah Menu Baru</h2>

          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">Nama menu</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Es Teh Manis Jumbo"
              className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-ink focus:border-primary"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5 text-sm">
              <span className="font-semibold text-ink">Harga jual (Rp)</span>
              <input
                type="number"
                required
                min={100}
                step={100}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="8000"
                className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-ink focus:border-primary"
              />
            </label>

            <label className="block space-y-1.5 text-sm">
              <span className="font-semibold text-ink">Stok awal</span>
              <input
                type="number"
                required
                min={0}
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-ink focus:border-primary"
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">Estimasi siap (hari, opsional)</span>
            <input
              type="number"
              min={0}
              value={leadTimeDays}
              onChange={(e) => setLeadTimeDays(e.target.value)}
              className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-ink focus:border-primary"
            />
          </label>

          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold text-ink">Deskripsi singkat (opsional)</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Catatan rasa atau porsi..."
              className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-ink focus:border-primary"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 font-bold text-white transition hover:bg-primary-hover disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Plus className="h-4 w-4" aria-hidden />
            )}
            Simpan Menu
          </button>
        </form>

        <section aria-label="Daftar menu reseller" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold text-ink">
              Daftar Menu ({filteredProducts.length}/{products.length})
            </h2>

            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama menu..."
                className="w-full rounded-xl border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink focus:border-primary"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Semua'],
                ['active', 'Aktif'],
                ['inactive', 'Nonaktif'],
                ['low_stock', 'Stok <= 5'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                  filter === key
                    ? 'border-primary bg-primary text-white'
                    : 'border-line bg-surface text-muted hover:bg-soft hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">
              Tidak ada menu yang cocok dengan filter.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {filteredProducts.map((item) => {
                const isEditing = editingId === item.id;
                return (
                  <li
                    key={item.id}
                    className="space-y-3 rounded-2xl border border-line bg-surface p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-ink">{item.name}</p>
                        <p className="text-xs text-muted">
                          {formatRupiah(item.price)} · Stok: <strong>{item.stock}</strong> ·{' '}
                          {item.isActive ? 'Aktif' : 'Nonaktif'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingId(null) : startEdit(item))}
                          className="inline-flex items-center gap-1 rounded-xl border border-line px-3 py-2 text-xs font-bold text-ink transition hover:bg-soft"
                        >
                          {isEditing ? (
                            <>
                              <X className="h-3.5 w-3.5" aria-hidden />
                              Batal
                            </>
                          ) : (
                            <>
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                              Edit Harga & Stok
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleActive(item)}
                          className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                            item.isActive
                              ? 'border-line-strong bg-soft text-ink hover:bg-sunken'
                              : 'border-primary bg-primary/10 text-primary hover:bg-primary/20'
                          }`}
                        >
                          {item.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="flex flex-wrap items-end gap-2.5 border-t border-line pt-3">
                        <label className="space-y-1 text-xs">
                          <span className="block font-semibold text-muted">Harga (Rp)</span>
                          <input
                            type="number"
                            min={100}
                            step={100}
                            value={editPrice}
                            onChange={(e) => setEditPrice(e.target.value)}
                            className="w-36 rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-semibold text-ink"
                          />
                        </label>

                        <label className="space-y-1 text-xs">
                          <span className="block font-semibold text-muted">Stok</span>
                          <input
                            type="number"
                            min={0}
                            value={editStock}
                            onChange={(e) => setEditStock(e.target.value)}
                            className="w-24 rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-semibold text-ink"
                          />
                        </label>

                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void handleSaveEdit(item.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-bold text-white transition hover:bg-primary-hover disabled:opacity-60"
                        >
                          {savingEdit ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                          ) : (
                            <Check className="h-3.5 w-3.5" aria-hidden />
                          )}
                          Simpan
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}