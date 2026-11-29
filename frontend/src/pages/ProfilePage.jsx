import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Check, Copy, LogOut, RotateCcw, Trash2 } from 'lucide-react';
import { Button, Field, Input, Modal, PageHeader } from '../components/ui';
import { displayName, useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fieldError } from '../api/client';
import { date } from '../lib/format';

function initials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'U';
  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function FormError({ error }) {
  if (!error || Object.keys(error.fieldErrors || {}).length > 0) return null;
  return (
    <p role="alert" className="animate-fade-up flex items-center gap-2 rounded-lg border border-down/30 bg-down/[0.06] px-3 py-2 text-xs text-down">
      <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
      <span>{error.message}</span>
    </p>
  );
}

function CopyIdBadge({ userId }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleCopy = async () => {
    if (userId === undefined || userId === null) return;
    try {
      await navigator.clipboard?.writeText(String(userId));
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Abaikan jika izin clipboard dibatasi browser
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Salin ID Pengguna"
      className={`group num inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-0.5 text-xs font-medium transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris ${
        copied
          ? 'border-iris/40 bg-iris/10 text-iris'
          : 'border-border bg-bg text-text-muted hover:border-border-strong hover:bg-surface-2 hover:text-text'
      }`}
    >
      <span>{copied ? `ID #${userId} disalin` : `ID Pengguna #${userId ?? '–'}`}</span>
      {copied ? (
        <Check className="animate-pop-in h-3 w-3" strokeWidth={2.25} aria-hidden="true" />
      ) : (
        <Copy className="h-3 w-3 opacity-55 transition-opacity duration-150 group-hover:opacity-100" strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}

function ProfileForm({ user, onSave }) {
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const savedTimerRef = useRef(null);

  useEffect(() => {
    setName(user?.name || '');
    setEmail(user?.email || '');
  }, [user?.name, user?.email]);

  useEffect(() => () => clearTimeout(savedTimerRef.current), []);

  const nameChanged = name.trim() !== (user?.name || '').trim();
  const emailChanged = email.trim().toLowerCase() !== (user?.email || '').toLowerCase();
  const isDirty = nameChanged || emailChanged;

  const resetForm = () => {
    setName(user?.name || '');
    setEmail(user?.email || '');
    setCurrentPassword('');
    setError(null);
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!isDirty) return;
    setError(null);
    setSaving(true);
    try {
      await onSave({ name, email, currentPassword }, 'Profil berhasil diperbarui.');
      setCurrentPassword('');
      setJustSaved(true);
      clearTimeout(savedTimerRef.current);
      savedTimerRef.current = setTimeout(() => setJustSaved(false), 2400);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="relative overflow-hidden rounded-cards bg-surface shadow-subtle">
      {saving && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-surface-2" aria-hidden="true">
          <div className="animate-scan-bar h-full w-1/3 rounded-full bg-iris/80" />
        </div>
      )}

      <div className="space-y-4 p-5 sm:p-6">
        <FormError error={error} />
        <Field label="Nama" htmlFor="profile-name" error={fieldError(error, 'name')}>
          <Input
            id="profile-name"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (justSaved) setJustSaved(false);
            }}
            autoComplete="name"
          />
        </Field>
        <Field label="Email" htmlFor="profile-email" error={fieldError(error, 'email')}>
          <Input
            id="profile-email"
            type="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (justSaved) setJustSaved(false);
            }}
            autoComplete="email"
          />
        </Field>
        {emailChanged && (
          <div className="animate-dropdown-in rounded-lg border border-iris/25 bg-iris/[0.04] p-3.5">
            <Field
              label="Kata sandi saat ini"
              htmlFor="profile-current-password"
              hint="Diperlukan untuk memverifikasi pergantian email."
              error={fieldError(error, 'current_password')}
            >
              <Input
                id="profile-current-password"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
              />
            </Field>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-bg/40 px-5 py-3.5 sm:px-6">
        <div className="min-h-5">
          {isDirty ? (
            <span className="animate-fade-up inline-flex items-center gap-1.5 text-xs text-text-muted">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-iris" aria-hidden="true" />
              Perubahan belum disimpan
            </span>
          ) : justSaved ? (
            <span className="animate-fade-up inline-flex items-center gap-1.5 text-xs font-medium text-up">
              <Check className="animate-pop-in h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
              Profil tersimpan
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {isDirty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={RotateCcw}
              onClick={resetForm}
              disabled={saving}
              className="animate-pop-in transition-transform duration-150 active:scale-95"
            >
              Batal
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            disabled={saving || !isDirty || (emailChanged && !currentPassword)}
            className="transition-transform duration-150 active:scale-[0.98]"
          >
            {saving ? 'Menyimpan…' : 'Simpan perubahan'}
          </Button>
        </div>
      </div>
    </form>
  );
}

const PASSWORD_CHECKS = [
  { key: 'length', label: 'Min. 8 karakter', test: (v) => v.length >= 8 },
  { key: 'case', label: 'Huruf besar & kecil', test: (v) => /[a-z]/.test(v) && /[A-Z]/.test(v) },
  { key: 'number', label: 'Angka', test: (v) => /\d/.test(v) },
  { key: 'symbol', label: 'Simbol (!@#$…)', test: (v) => /[^A-Za-z0-9]/.test(v) },
];

const STRENGTH_META = [
  { label: 'Lemah', bar: 'bg-down', text: 'text-down' },
  { label: 'Lemah', bar: 'bg-down', text: 'text-down' },
  { label: 'Cukup', bar: 'bg-warn', text: 'text-warn' },
  { label: 'Baik', bar: 'bg-iris', text: 'text-iris' },
  { label: 'Kuat', bar: 'bg-up', text: 'text-up' },
];

function PasswordForm({ user, onSave }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const savedTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(savedTimerRef.current), []);

  const checks = PASSWORD_CHECKS.map((rule) => ({ ...rule, passed: rule.test(password) }));
  const score = checks.filter((c) => c.passed).length;
  const strength = STRENGTH_META[score];

  const hasConfirm = passwordConfirmation.length > 0;
  const passwordsMatch = password === passwordConfirmation;
  const canSubmit = Boolean(currentPassword && password && passwordConfirmation && passwordsMatch) && !saving;

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!passwordsMatch) return;
    setError(null);
    setSaving(true);
    try {
      await onSave(
        { name: user?.name || '', email: user?.email || '', currentPassword, password, passwordConfirmation },
        'Kata sandi berhasil diubah.',
      );
      setCurrentPassword('');
      setPassword('');
      setPasswordConfirmation('');
      setJustSaved(true);
      clearTimeout(savedTimerRef.current);
      savedTimerRef.current = setTimeout(() => setJustSaved(false), 2600);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="relative overflow-hidden rounded-cards bg-surface shadow-subtle">
      {saving && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-surface-2" aria-hidden="true">
          <div className="animate-scan-bar h-full w-1/3 rounded-full bg-iris/80" />
        </div>
      )}

      <div className="space-y-4 p-5 sm:p-6">
        <FormError error={error} />
        <Field label="Kata sandi saat ini" htmlFor="password-current" error={fieldError(error, 'current_password')}>
          <Input
            id="password-current"
            type="password"
            required
            value={currentPassword}
            onChange={(e) => {
              setCurrentPassword(e.target.value);
              if (justSaved) setJustSaved(false);
            }}
            autoComplete="current-password"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Kata sandi baru" htmlFor="password-new" error={fieldError(error, 'password')}>
            <Input
              id="password-new"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (justSaved) setJustSaved(false);
              }}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Ulangi kata sandi baru" htmlFor="password-confirm">
            <Input
              id="password-confirm"
              type="password"
              required
              value={passwordConfirmation}
              onChange={(e) => setPasswordConfirmation(e.target.value)}
              autoComplete="new-password"
            />
            {hasConfirm && (
              <p
                key={passwordsMatch ? 'match' : 'mismatch'}
                className={`animate-fade-up mt-1.5 flex items-center gap-1 text-xs ${passwordsMatch ? 'text-up' : 'text-down'}`}
              >
                {passwordsMatch ? (
                  <>
                    <Check className="animate-pop-in h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
                    <span>Kata sandi cocok</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>Kata sandi belum cocok</span>
                  </>
                )}
              </p>
            )}
          </Field>
        </div>

        {/* Progressive password strength & criteria checklist */}
        {password.length > 0 && (
          <div className="animate-dropdown-in rounded-lg border border-border bg-bg/70 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-text-muted">Kekuatan kata sandi</span>
              <span key={strength.label} className={`animate-pop-in font-medium ${strength.text}`}>
                {strength.label}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden="true">
              {[0, 1, 2, 3].map((idx) => (
                <span
                  key={idx}
                  className={`h-1 rounded-full transition-colors duration-200 ${idx < score ? strength.bar : 'bg-surface-3'}`}
                />
              ))}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
              {checks.map((rule) => (
                <li
                  key={rule.key}
                  className={`flex items-center gap-1.5 text-[11px] transition-colors duration-150 ${
                    rule.passed ? 'text-text' : 'text-text-muted'
                  }`}
                >
                  <span
                    className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
                      rule.passed ? 'border-up bg-up text-white' : 'border-border-strong bg-surface'
                    }`}
                    aria-hidden="true"
                  >
                    {rule.passed && <Check className="animate-pop-in h-2.5 w-2.5" strokeWidth={2.5} />}
                  </span>
                  <span>{rule.label}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-bg/40 px-5 py-3.5 sm:px-6">
        <div className="min-h-5">
          {justSaved && (
            <span className="animate-fade-up inline-flex items-center gap-1.5 text-xs font-medium text-up">
              <Check className="animate-pop-in h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
              Kata sandi berhasil diperbarui
            </span>
          )}
        </div>
        <Button
          type="submit"
          variant="primary"
          disabled={!canSubmit}
          className="transition-transform duration-150 active:scale-[0.98]"
        >
          {saving ? 'Menyimpan…' : 'Ubah kata sandi'}
        </Button>
      </div>
    </form>
  );
}

function DeleteAccountModal({ open, onClose, onConfirm }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const close = () => {
    if (deleting) return;
    setPassword('');
    setError(null);
    onClose();
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    setDeleting(true);
    try {
      await onConfirm(password);
    } catch (err) {
      setError(err);
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Hapus akun"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={deleting} className="transition-transform duration-150 active:scale-95">
            Batal
          </Button>
          <Button
            type="submit"
            form="delete-account-form"
            variant="danger"
            disabled={deleting || !password}
            className="transition-transform duration-150 active:scale-[0.98]"
          >
            {deleting ? 'Memproses…' : 'Hapus akun'}
          </Button>
        </>
      }
    >
      <form id="delete-account-form" onSubmit={onSubmit} className="space-y-4">
        <p className="text-sm text-text-muted">
          Akun, watchlist, dan riwayat analisis Anda tidak bisa diakses lagi setelah dihapus. Masukkan kata sandi untuk
          melanjutkan.
        </p>
        <FormError error={error} />
        <Field label="Kata sandi" htmlFor="delete-password" error={fieldError(error, 'password')}>
          <Input
            id="delete-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </Field>
      </form>
    </Modal>
  );
}

export default function ProfilePage() {
  const { user, logout, updateProfile, deleteAccount } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const onSave = async (changes, message) => {
    await updateProfile(changes);
    addToast(message, 'success');
  };

  const onDelete = async (password) => {
    await deleteAccount(password);
    addToast('Akun berhasil dihapus.', 'success');
    navigate('/login', { replace: true });
  };

  const name = user?.name || displayName(user);

  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader title="Profil" description="Kelola informasi akun yang aktif pada sesi ini." />

      <DeleteAccountModal open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={onDelete} />

      <div className="space-y-8">
        {/* 1. Executive Identity Banner */}
        <section className="animate-fade-up flex flex-col justify-between gap-5 rounded-cards bg-surface p-6 shadow-subtle sm:flex-row sm:items-center">
          <div className="flex items-start gap-4 sm:items-center sm:gap-5">
            <div
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-badges border border-border bg-accent text-lg font-semibold text-accent-ink ring-4 ring-bg transition-transform duration-200 hover:scale-105"
              aria-hidden="true"
            >
              {initials(name)}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-xl font-semibold tracking-tight text-text">{name}</h2>
              <p className="mt-0.5 truncate text-sm text-text-muted">{user?.email || '–'}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <CopyIdBadge userId={user?.user_id} />
                {user?.created_at && (
                  <span className="num inline-flex items-center rounded-[6px] border border-border bg-bg px-2.5 py-0.5 text-xs font-medium text-text-muted">
                    Bergabung {date(user.created_at)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center">
            <Button
              variant="secondary"
              icon={LogOut}
              onClick={onLogout}
              disabled={loggingOut}
              className="transition-transform duration-150 active:scale-[0.98]"
            >
              {loggingOut ? 'Memproses…' : 'Keluar'}
            </Button>
          </div>
        </section>

        {/* 2. Two-Column Editorial Settings Sections */}
        <div className="space-y-8 divide-y divide-border">
          {/* Section 1: Ubah Profil */}
          <section className="animate-fade-up grid grid-cols-1 gap-6 lg:grid-cols-12" style={{ animationDelay: '60ms' }}>
            <div className="lg:col-span-4">
              <h2 className="text-base font-medium text-text">Ubah profil</h2>
              <p className="mt-1 text-sm text-text-muted">
                Perbarui nama dan alamat email yang terhubung dengan akun ZainSaham Anda.
              </p>
            </div>
            <div className="lg:col-span-8">
              <ProfileForm user={user} onSave={onSave} />
            </div>
          </section>

          {/* Section 2: Ubah Kata Sandi */}
          <section className="animate-fade-up grid grid-cols-1 gap-6 pt-8 lg:grid-cols-12" style={{ animationDelay: '120ms' }}>
            <div className="lg:col-span-4">
              <h2 className="text-base font-medium text-text">Ubah kata sandi</h2>
              <p className="mt-1 text-sm text-text-muted">
                Gunakan minimal 8 karakter kombinasi huruf, angka, dan simbol untuk menjaga keamanan akun.
              </p>
            </div>
            <div className="lg:col-span-8">
              <PasswordForm user={user} onSave={onSave} />
            </div>
          </section>

          {/* Section 3: Zona Berbahaya */}
          <section className="animate-fade-up grid grid-cols-1 gap-6 pt-8 lg:grid-cols-12" style={{ animationDelay: '180ms' }}>
            <div className="lg:col-span-4">
              <h2 className="text-base font-medium text-text">Zona berbahaya</h2>
              <p className="mt-1 text-sm text-text-muted">
                Tindakan permanen yang akan menghapus seluruh data akun, daftar pantau, dan riwayat analisis Anda.
              </p>
            </div>
            <div className="lg:col-span-8">
              <div className="flex flex-col justify-between gap-4 rounded-cards border border-down/30 bg-down/[0.03] p-5 transition-colors duration-200 hover:border-down/50 hover:bg-down/[0.05] sm:flex-row sm:items-center sm:p-6">
                <div>
                  <h3 className="text-sm font-semibold text-text">Hapus akun</h3>
                  <p className="mt-1 text-xs leading-relaxed text-text-muted">
                    Menonaktifkan akun ini secara permanen. Tindakan ini tidak dapat dibatalkan.
                  </p>
                </div>
                <div className="shrink-0">
                  <Button
                    variant="danger"
                    icon={Trash2}
                    onClick={() => setConfirmDelete(true)}
                    className="transition-transform duration-150 active:scale-[0.98]"
                  >
                    Hapus akun
                  </Button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}