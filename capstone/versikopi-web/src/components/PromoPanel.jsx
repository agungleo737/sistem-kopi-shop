import { useState } from 'react';
import api from '../lib/api';
import { apiErrorMessage } from '../lib/inventory.js';
import { IconSearch } from './Icons';

const initialPromo = {
  code: '',
  type: 'percent',
  value: '15',
  min_subtotal: '40000',
  max_discount: '15000',
  active: true,
};

function promoPayload(promo) {
  return {
    code: promo.code.trim().toUpperCase(),
    type: promo.type,
    value: Number(promo.value),
    min_subtotal: Number(promo.min_subtotal),
    max_discount: promo.type === 'percent' ? Number(promo.max_discount || 0) : 0,
    active: promo.active,
  };
}

export default function PromoPanel({ visible, promos, onReload, onNotice, onApply }) {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);

  if (!visible) return null;

  const query = search.trim().toLowerCase();
  const filteredPromos = promos.filter(
    (promo) =>
      (filterType === 'all' || promo.type === filterType) && promo.code.toLowerCase().includes(query),
  );

  function updateField(key, value) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function closeEditor() {
    if (!saving) setDraft(null);
  }

  async function savePromo(event) {
    event.preventDefault();
    if (saving || !draft.code.trim()) return;
    setSaving(true);
    try {
      const payload = promoPayload(draft);
      const { data } = draft.id
        ? await api.put(`/promos/${draft.id}`, payload)
        : await api.post('/promos', payload);
      onNotice(data.message || (draft.id ? 'Promo diperbarui.' : 'Promo ditambahkan.'));
      setDraft(null);
      onReload();
    } catch (error) {
      onNotice(apiErrorMessage(error, 'Gagal menyimpan promo.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function togglePromo(promo) {
    try {
      await api.put(`/promos/${promo.id}`, promoPayload({ ...promo, active: !promo.active }));
      onNotice(`Promo ${promo.code} ${promo.active ? 'dinonaktifkan' : 'diaktifkan'}.`);
      onReload();
    } catch (error) {
      onNotice(apiErrorMessage(error, 'Gagal mengubah status promo.'), 'error');
    }
  }

  async function deletePromo(promo) {
    if (!window.confirm(`Promo ${promo.code} akan dihapus permanen.`)) return;
    try {
      await api.delete(`/promos/${promo.id}`);
      onNotice(`Promo ${promo.code} dihapus.`);
      onReload();
    } catch (error) {
      onNotice(apiErrorMessage(error, 'Gagal menghapus promo.'), 'error');
    }
  }

  return (
    <div>
      <div className="section-head">
        <p>Atur diskon dan minimum belanja untuk setiap promo.</p>
        <button type="button" className="btn btn-primary head-action" onClick={() => setDraft(initialPromo)}>
          Tambah promo
        </button>
      </div>

      <div className="filter-bar">
        <div className="search-box">
          <IconSearch size={16} />
          <input
            type="text"
            placeholder="Cari kode promo"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="search-clear"
              aria-label="Hapus pencarian"
              onClick={() => setSearch('')}
            >
              ×
            </button>
          )}
        </div>
        <div className="chips">
          {[
            { id: 'all', label: 'Semua promo' },
            { id: 'percent', label: 'Persentase' },
            { id: 'fixed', label: 'Potongan tetap' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              className={`chip ${filterType === t.id ? 'active' : ''}`}
              onClick={() => setFilterType(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {filteredPromos.length === 0 ? (
        <div className="card card-pad">
          <div className="empty">
            <strong>Promo tidak ditemukan</strong>
            <p>Periksa kode promo atau ubah filter.</p>
          </div>
        </div>
      ) : (
        <div className="promo-grid">
          {filteredPromos.map((p) => (
            <div key={p.id} className={`promo-card ${!p.active ? 'promo-inactive' : ''}`}>
              <span className={`promo-stamp ${!p.active ? 'off' : ''}`}>
                {p.active ? 'Aktif' : 'Nonaktif'}
              </span>
              <span className="promo-code">{p.code}</span>
              <div className="promo-value">
                {p.type === 'percent' ? `${p.value}%` : `Rp ${Number(p.value).toLocaleString('id-ID')}`}
                <small>{p.type === 'percent' ? ' diskon' : ' potongan'}</small>
              </div>
              <div className="promo-meta">
                Minimum belanja Rp {Number(p.min_subtotal).toLocaleString('id-ID')}
                {Number(p.max_discount) > 0 &&
                  ` • Maks. potongan Rp ${Number(p.max_discount).toLocaleString('id-ID')}`}
              </div>
              <div className="promo-card-actions">
                {p.active && onApply && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onApply(p.code)}>
                    Pakai promo
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setDraft({
                      ...p,
                      value: String(p.value),
                      min_subtotal: String(p.min_subtotal),
                      max_discount: String(p.max_discount ?? 0),
                    })
                  }
                >
                  Ubah promo
                </button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => togglePromo(p)}>
                  {p.active ? 'Nonaktifkan' : 'Aktifkan'}
                </button>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => deletePromo(p)}>
                  Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {draft && (
        <div className="modal-backdrop" onClick={closeEditor}>
          <div
            className="modal-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="promo-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              <div>
                <h3 id="promo-title">{draft.id ? 'Ubah promo' : 'Tambah promo'}</h3>
                <p>Masukkan kode dan ketentuan promo.</p>
              </div>
              <button type="button" className="modal-close" aria-label="Tutup" onClick={closeEditor}>
                ×
              </button>
            </div>
            <form onSubmit={savePromo}>
              <div className="modal-body">
                <div className="form-grid">
                  <label className="field">
                    <span className="field-label">Kode promo</span>
                    <input
                      type="text"
                      required
                      maxLength={32}
                      className="input"
                      placeholder="Misalnya Hemat20"
                      value={draft.code}
                      onChange={(e) => updateField('code', e.target.value)}
                    />
                  </label>

                  <label className="field">
                    <span className="field-label">Jenis potongan</span>
                    <select
                      className="select"
                      value={draft.type}
                      onChange={(e) => updateField('type', e.target.value)}
                    >
                      <option value="percent">Diskon persentase (%)</option>
                      <option value="fixed">Potongan tetap (Rp)</option>
                    </select>
                  </label>

                  <label className="field">
                    <span className="field-label">
                      {draft.type === 'percent' ? 'Besar diskon (%)' : 'Nilai potongan (Rp)'}
                    </span>
                    <input
                      type="number"
                      min="1"
                      max={draft.type === 'percent' ? '100' : '10000000'}
                      required
                      className="input"
                      value={draft.value}
                      onChange={(e) => updateField('value', e.target.value)}
                    />
                  </label>

                  <label className="field">
                    <span className="field-label">Minimum belanja (Rp)</span>
                    <input
                      type="number"
                      min="0"
                      required
                      className="input"
                      value={draft.min_subtotal}
                      onChange={(e) => updateField('min_subtotal', e.target.value)}
                    />
                  </label>

                  {draft.type === 'percent' && (
                    <label className="field span-2">
                      <span className="field-label">
                        Batas potongan (Rp). Isi 0 untuk diskon tanpa batas.
                      </span>
                      <input
                        type="number"
                        min="0"
                        className="input"
                        value={draft.max_discount}
                        onChange={(e) => updateField('max_discount', e.target.value)}
                      />
                    </label>
                  )}

                  <label
                    className="field span-2"
                    style={{ display: 'flex', alignItems: 'center', gap: '10px' }}
                  >
                    <input
                      type="checkbox"
                      checked={draft.active}
                      onChange={(e) => updateField('active', e.target.checked)}
                      style={{ width: '16px', height: '16px', accentColor: 'var(--coffee-700)' }}
                    />
                    <span className="field-label" style={{ margin: 0 }}>
                      Promo aktif
                    </span>
                  </label>
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={closeEditor}>
                  Batal
                </button>
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving ? 'Menyimpan' : 'Simpan promo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
