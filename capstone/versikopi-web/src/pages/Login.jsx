import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { IconBolt, IconChart, IconCashier, IconShield, IconEye } from '../components/Icons';
import api from '../lib/api';
import { getStoreLogo, getStoreName } from '../lib/branding';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState(null); // pilih role
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [branding, setBranding] = useState({});
  const storeName = getStoreName(branding.store_name);

  // state lupa password
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotPassword, setForgotPassword] = useState('');
  const [forgotPasswordConfirm, setForgotPasswordConfirm] = useState('');
  const [forgotMsg, setForgotMsg] = useState('');
  const [forgotErr, setForgotErr] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);

  const openForgotModal = () => {
    setShowForgotModal(true);
    setForgotStep('request');
    setForgotEmail(email || '');
    setForgotCode('');
    setForgotPassword('');
    setForgotPasswordConfirm('');
    setForgotMsg('');
    setForgotErr('');
  };

  const handleRequestReset = async (e) => {
    e.preventDefault();
    setForgotErr('');
    setForgotMsg('');
    setForgotLoading(true);
    try {
      const { data } = await api.post('/forgot-password', { email: forgotEmail.trim() });
      setForgotMsg(data.message || 'Jika email terdaftar, periksa kotak masuk atau folder spam untuk kode pemulihan.');
      setForgotCode('');
      setForgotStep('confirm');
    } catch (err) {
      setForgotErr(err.response?.data?.message || 'Gagal meminta kode pemulihan.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleConfirmReset = async (e) => {
    e.preventDefault();
    setForgotErr('');
    setForgotMsg('');
    if (forgotPassword !== forgotPasswordConfirm) {
      setForgotErr('Konfirmasi kata sandi baru tidak sama.');
      return;
    }
    setForgotLoading(true);
    try {
      const { data } = await api.post('/reset-password', {
        email: forgotEmail.trim(),
        code: forgotCode.trim(),
        password: forgotPassword,
        password_confirmation: forgotPasswordConfirm,
      });
      setForgotMsg(data.message || 'Kata sandi diperbarui.');
      setTimeout(() => {
        setShowForgotModal(false);
        setEmail(forgotEmail.trim());
        setPassword('');
      }, 1500);
    } catch (err) {
      const firstErr = Object.values(err.response?.data?.errors || {})[0]?.[0];
      setForgotErr(firstErr || err.response?.data?.message || 'Gagal mengubah kata sandi.');
    } finally {
      setForgotLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    api.get('/branding', { signal: controller.signal })
      .then(({ data }) => setBranding(data))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  if (user) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/kasir'} replace />;
  }

  const handleSelectRole = (selectedRole) => {
    setRole(selectedRole);
    setError('');
    setEmail('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Isi email dan kata sandi.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const u = await login({ email: email.trim(), password, role });
      navigate(u.role === 'admin' ? '/admin' : '/kasir', { replace: true });
    } catch (err) {
      const res = err.response;
      setError(
        res?.data?.message ||
          (res ? 'Periksa kembali email dan kata sandi.' : 'Tidak dapat terhubung ke server.')
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-screen">
      <div className="login-blob blob-1"></div>
      <div className="login-blob blob-2"></div>

      <div className="login-card">
        {/* panel identitas */}
        <div className="login-brand-panel">
          <div className="brand-top">
            <div className="logo-ring">
              <img src={getStoreLogo(branding.logo_version)} alt="" />
            </div>
            <div>
              <div className="eyebrow">Sistem kasir</div>
              <div className="brand-name">{storeName}</div>
              {branding.tagline && <div className="brand-tagline">{branding.tagline}</div>}
            </div>
          </div>

          <div className="brand-copy">
            <h2>Kasir dan persediaan</h2>
            <p>Catat pesanan, pembayaran, dan stok harian.</p>
          </div>

          <div className="brand-features">
            <div className="feature">
              <span className="feature-icon">
                <IconBolt size={17} />
              </span>
              <div>
                <strong>Pesanan</strong>
                <small>Pilih menu, terima pembayaran, dan cetak struk.</small>
              </div>
            </div>
            <div className="feature">
              <span className="feature-icon">
                <IconChart size={17} />
              </span>
              <div>
                <strong>Persediaan</strong>
                <small>Pantau jumlah bahan dan stok makanan.</small>
              </div>
            </div>
          </div>

          <div className="brand-foot">
            <span>{storeName} POS</span>
          </div>
        </div>

        {/* form login */}
        <div className="login-form-panel">
          <div className="login-heading">
            <h2>{role ? (role === 'admin' ? 'Masuk sebagai admin' : 'Masuk sebagai kasir') : 'Masuk ke akun'}</h2>
            <p>{role ? 'Masukkan email dan kata sandi.' : 'Pilih peran untuk masuk.'}</p>
          </div>

          <div className="role-grid">
            <button
              type="button"
              className={`role-card ${role === 'kasir' ? 'is-selected' : ''}`}
              aria-pressed={role === 'kasir'}
              onClick={() => handleSelectRole('kasir')}
            >
              <div className="role-icon">
                <IconCashier size={20} />
              </div>
              <div className="role-text">
                <strong>Kasir</strong>
                <small>Catat pesanan dan cetak struk</small>
              </div>
            </button>

            <button
              type="button"
              className={`role-card role-admin ${role === 'admin' ? 'is-selected' : ''}`}
              aria-pressed={role === 'admin'}
              onClick={() => handleSelectRole('admin')}
            >
              <div className="role-icon">
                <IconShield size={20} />
              </div>
              <div className="role-text">
                <strong>Admin</strong>
                <small>Kelola menu, stok, dan penjualan</small>
              </div>
            </button>
          </div>

          {role && (
            <>
              {error && <div className="login-error show" role="alert">{error}</div>}

              <form onSubmit={handleSubmit} className="login-form" noValidate>
                <div className="field">
                  <label htmlFor="email" className="field-label">Alamat email</label>
                  <div className="input-wrap">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <rect x="3" y="5" width="18" height="14" rx="2" />
                      <path d="m3 7 9 6 9-6" />
                    </svg>
                    <input
                      id="email"
                      type="email"
                      required
                      autoComplete="username"
                      placeholder="nama@versikopi.test"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="password" className="field-label">Kata sandi</label>
                  <div className="input-wrap">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <rect x="3" y="11" width="18" height="11" rx="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      placeholder="Masukkan kata sandi"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="toggle-pass"
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      <IconEye size={16} off={showPassword} />
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '-6px', marginBottom: '6px' }}>
                  <button
                    type="button"
                    onClick={openForgotModal}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--brand)',
                      fontSize: '0.84rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    Lupa kata sandi
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className={`btn btn-primary btn-block btn-login ${loading ? 'btn-loading' : ''}`}
                >
                  {loading ? 'Memproses' : 'Masuk'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {/* modal lupa password */}
      {showForgotModal && (
        <div className="modal-backdrop" onClick={() => setShowForgotModal(false)}>
          <div className="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="reset-heading" style={{ maxWidth: '440px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3 id="reset-heading">Atur ulang kata sandi</h3>
                <p>Kasir juga bisa meminta bantuan admin melalui menu Kelola akun.</p>
              </div>
              <button type="button" className="modal-close" aria-label="Tutup" onClick={() => setShowForgotModal(false)}>
                ×
              </button>
            </div>
            <div className="modal-body">
              {forgotErr && <div className="login-error show" role="alert" style={{ marginBottom: '12px' }}>{forgotErr}</div>}
              {forgotMsg && (
                <div
                  role="status"
                  style={{
                    background: '#eef8f1',
                    color: '#1f6f43',
                    border: '1px solid #bfe6cb',
                    borderRadius: '10px',
                    padding: '10px 12px',
                    fontSize: '0.85rem',
                    marginBottom: '12px',
                  }}
                >
                  {forgotMsg}
                </div>
              )}

              {forgotStep === 'request' ? (
                <form onSubmit={handleRequestReset}>
                  <label className="field">
                    <span className="field-label">Email terdaftar</span>
                    <input
                      type="email"
                      required
                      className="input"
                      placeholder="nama@versikopi.test"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="btn btn-primary btn-block"
                    style={{ marginTop: '16px' }}
                  >
                    {forgotLoading ? 'Memproses' : 'Kirim kode'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset}>
                  <label className="field">
                    <span className="field-label">Kode enam digit</span>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      className="input"
                      placeholder="Masukkan kode dari email"
                      value={forgotCode}
                      onChange={(e) => setForgotCode(e.target.value)}
                    />
                  </label>
                  <label className="field" style={{ marginTop: '12px' }}>
                    <span className="field-label">Kata sandi baru (minimal 6 karakter)</span>
                    <input
                      type="password"
                      required
                      minLength={6}
                      className="input"
                      placeholder="Masukkan kata sandi baru"
                      value={forgotPassword}
                      onChange={(e) => setForgotPassword(e.target.value)}
                    />
                  </label>
                  <label className="field" style={{ marginTop: '12px' }}>
                    <span className="field-label">Ulangi kata sandi baru</span>
                    <input
                      type="password"
                      required
                      minLength={6}
                      className="input"
                      placeholder="Ketik ulang kata sandi baru"
                      value={forgotPasswordConfirm}
                      onChange={(e) => setForgotPasswordConfirm(e.target.value)}
                    />
                  </label>
                  <div className="reset-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setForgotMsg('');
                        setForgotErr('');
                        setForgotStep('request');
                      }}
                    >
                      Kirim ulang
                    </button>
                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="btn btn-primary"
                    >
                      {forgotLoading ? 'Menyimpan' : 'Simpan kata sandi'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
