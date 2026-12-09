'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  ImageIcon,
  KeyRound,
  Phone,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Store,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { accountFetch, passwordReset } from '@/lib/account/client';
import { compressToWebPBase64 } from '@/lib/imageUtils';
import { AREAS } from '@/lib/marketplace/areas';
import styles from './toko.module.css';

interface SettingsForm {
  business_name: string;
  business_phone: string;
  business_address: string;
  area_name: string;
  email: string;
  business_logo_url: string;
  payment_cash: boolean;
  payment_qris: boolean;
  qris_image_url: string;
  fulfillment_pickup: boolean;
  fulfillment_delivery: boolean;
  delivery_fee: number;
}

const DEFAULT_SETTINGS: SettingsForm = {
  business_name: '',
  business_phone: '',
  business_address: '',
  area_name: '',
  email: '',
  business_logo_url: '',
  payment_cash: true,
  payment_qris: false,
  qris_image_url: '',
  fulfillment_pickup: true,
  fulfillment_delivery: false,
  delivery_fee: 0,
};

async function settingsApi(method: 'GET' | 'PATCH' = 'GET', body?: Record<string, unknown>) {
  const response = await accountFetch('/api/seller/settings', {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Permintaan gagal.');
  return result;
}

interface SettingSwitchProps {
  id: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

const SettingSwitch = ({ id, checked, disabled, onChange }: SettingSwitchProps) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-labelledby={id}
    disabled={disabled}
    className={styles.switchBtn}
    onClick={() => onChange(!checked)}
  />
);

const ShopSettings = () => {
  const [form, setForm] = useState<SettingsForm>(DEFAULT_SETTINGS);
  const [savedSnapshot, setSavedSnapshot] = useState<SettingsForm>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const [activeSection, setActiveSection] = useState('set-profil');

  useEffect(() => {
    let active = true;
    settingsApi('GET')
      .then(data => {
        if (!active) return;
        const next: SettingsForm = { ...DEFAULT_SETTINGS };
        const biz = data.business ?? {};
        if (typeof biz.business_name === 'string') next.business_name = biz.business_name;
        if (typeof biz.business_phone === 'string') next.business_phone = biz.business_phone;
        if (typeof biz.business_address === 'string') next.business_address = biz.business_address;
        if (typeof biz.area_name === 'string' && AREAS.includes(biz.area_name)) next.area_name = biz.area_name;
        if (typeof biz.email === 'string') next.email = biz.email;
        if (typeof biz.business_logo_url === 'string') next.business_logo_url = biz.business_logo_url;
        if (typeof biz.payment_cash === 'boolean') next.payment_cash = biz.payment_cash;
        if (typeof biz.payment_qris === 'boolean') next.payment_qris = biz.payment_qris;
        if (typeof biz.qris_image_url === 'string') next.qris_image_url = biz.qris_image_url;
        if (typeof biz.fulfillment_pickup === 'boolean') next.fulfillment_pickup = biz.fulfillment_pickup;
        if (typeof biz.fulfillment_delivery === 'boolean') next.fulfillment_delivery = biz.fulfillment_delivery;
        if (typeof biz.delivery_fee === 'number' && Number.isFinite(biz.delivery_fee)) next.delivery_fee = biz.delivery_fee;
        setForm(next);
        setSavedSnapshot(next);
        setError('');
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat pengaturan toko.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [reload]);

  const setField = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => {
    setForm(current => ({ ...current, [key]: value }));
    setMessage('');
  };

  const isDirty = useMemo(
    () => (Object.keys(DEFAULT_SETTINGS) as (keyof SettingsForm)[]).some(key => form[key] !== savedSnapshot[key]),
    [form, savedSnapshot],
  );

  const readinessIssues = useMemo(() => {
    const issues: string[] = [];
    if (!form.area_name) issues.push('Area usaha belum dipilih');
    if (!form.payment_cash && !form.payment_qris) issues.push('Minimal satu metode pembayaran harus aktif');
    if (form.payment_qris && !form.qris_image_url) issues.push('Gambar QRIS belum diunggah');
    if (!form.fulfillment_pickup && !form.fulfillment_delivery) issues.push('Minimal satu opsi pengiriman/pengambilan harus aktif');
    return issues;
  }, [form]);

  async function uploadImage(key: 'business_logo_url' | 'qris_image_url', file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        throw new Error('Pilih PNG/JPEG/WebP maksimal 5 MB.');
      }
      let value: string;
      if (key === 'qris_image_url') {
        if (file.size > 280000) throw new Error('QRIS maksimal 280 KB; gambar disimpan utuh agar tetap terbaca.');
        value = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Gambar gagal dibaca.'));
          reader.readAsDataURL(file);
        });
      } else {
        value = await compressToWebPBase64(file, 800, 0.6);
      }
      if (value.length > 400000) throw new Error('Gambar terlalu besar setelah kompresi.');
      setField(key, value);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload: Record<string, unknown> = { ...form };
      await settingsApi('PATCH', payload);
      setSavedSnapshot({ ...form });
      setMessage('Pengaturan toko berhasil disimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword() {
    setResetBusy(true);
    setError('');
    setMessage('');
    try {
      await passwordReset();
      setMessage('Tautan reset password telah dikirim ke email akun login Anda.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim tautan reset password.');
    } finally {
      setResetBusy(false);
    }
  }

  function handleDiscard() {
    setForm({ ...savedSnapshot });
    setError('');
    setMessage('');
  }

  return (
    <div className={styles.settingsShell}>
      <header className={styles.workspaceHead}>
        <div className={styles.headMeta}>
          <h1 className={styles.title}>Setting Toko</h1>
        </div>
      </header>

      {error && (
        <p role="alert" className={styles.notice}>
          {error}
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => {
              setLoading(true);
              setError('');
              setReload(n => n + 1);
            }}
          >
            Muat ulang
          </button>
        </p>
      )}
      {message && <p role="status" className={styles.notice}>{message}</p>}

      {loading ? (
        <p role="status">Memuat pengaturan toko…</p>
      ) : (
        <div className={styles.settingsLayout}>
          <aside className={styles.settingsRail} aria-label="Navigasi bagian pengaturan">
            <nav className={styles.settingsNav} aria-label="Bagian pengaturan toko">
              {[
                { id: 'set-profil', label: 'Profil Toko', Icon: Store },
                { id: 'set-kontak', label: 'Kontak', Icon: Phone },
                { id: 'set-pembayaran', label: 'Pembayaran', Icon: CreditCard },
                { id: 'set-pengiriman', label: 'Pengiriman', Icon: Truck },
                { id: 'set-keamanan', label: 'Keamanan', Icon: ShieldCheck },
              ].map(({ id, label, Icon }) => (
                <a
                  key={id}
                  className={styles.settingsNavLink}
                  href={`#${id}`}
                  data-active={activeSection === id}
                  onClick={() => setActiveSection(id)}
                >
                  <Icon size={15} aria-hidden />
                  {label}
                </a>
              ))}
            </nav>

            <div
              className={styles.readinessBar}
              data-tone={readinessIssues.length ? 'warn' : undefined}
              role="status"
            >
              <span className={styles.readinessIcon}>
                {readinessIssues.length ? (
                  <AlertCircle size={18} aria-hidden />
                ) : (
                  <CheckCircle2 size={18} aria-hidden />
                )}
              </span>
              <div className={styles.readinessContent}>
                <strong>
                  {readinessIssues.length
                    ? 'Lengkapi pengaturan berikut agar siap checkout:'
                    : 'Pengaturan profil, pembayaran, dan pengiriman siap untuk checkout.'}
                </strong>
                {readinessIssues.length > 0 && (
                  <ul className={styles.readinessList}>
                    {readinessIssues.map(issue => (
                      <li key={issue}>• {issue}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </aside>

          <div className={styles.settingsMain}>
            <form className={styles.stack} onSubmit={event => void handleSave(event)}>
            {/* 1. Profil & Identitas Toko */}
            <section id="set-profil" className={styles.settingsCard} aria-labelledby="head-profil">
              <div className={styles.settingsCardHead}>
                <span className={styles.settingsCardIcon}>
                  <Store size={20} aria-hidden />
                </span>
                <div className={styles.settingsCardTitle}>
                  <h2 id="head-profil">Profil &amp; Identitas Toko</h2>
                  <p>Informasi dasar yang tampil di halaman toko dan katalog pembeli.</p>
                </div>
              </div>

              <fieldset className={styles.settingsRows} disabled={busy}>
                <div className={styles.settingRow} data-align="top">
                  <div className={styles.settingInfo}>
                    <span className={styles.settingLabel}>Logo Usaha</span>
                    <span className={styles.settingDesc}>
                      Tampil sebagai foto profil toko. Format PNG, JPEG, atau WebP maks. 5 MB.
                    </span>
                  </div>
                  <div className={styles.settingControl}>
                    <div className={styles.settingMedia}>
                      {form.business_logo_url ? (
                        <Image
                          className={styles.settingLogo}
                          src={form.business_logo_url}
                          width={64}
                          height={64}
                          unoptimized
                          alt="Logo usaha"
                        />
                      ) : (
                        <span className={styles.settingLogoEmpty}>
                          <ImageIcon size={22} aria-hidden />
                        </span>
                      )}
                      <div className={styles.settingMediaBtns}>
                        <label className={styles.fileBtn}>
                          <Upload size={14} aria-hidden />
                          {form.business_logo_url ? 'Ubah logo' : 'Unggah logo'}
                          <input
                            className={styles.hiddenFile}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={e => {
                              void uploadImage('business_logo_url', e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {form.business_logo_url && (
                          <button
                            type="button"
                            className={styles.ghostBtn}
                            onClick={() => setField('business_logo_url', '')}
                          >
                            <Trash2 size={14} aria-hidden />
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className={styles.settingRow}>
                  <div className={styles.settingInfo}>
                    <label className={styles.settingLabel} htmlFor="set-business-name">
                      Nama Usaha *
                    </label>
                    <span className={styles.settingDesc}>Nama toko yang mudah dikenali pembeli (3–150 karakter).</span>
                  </div>
                  <div className={styles.settingControl}>
                    <input
                      id="set-business-name"
                      type="text"
                      required
                      minLength={3}
                      maxLength={150}
                      placeholder="Contoh: Warung Kopi Banjarsari"
                      value={form.business_name}
                      onChange={e => setField('business_name', e.target.value)}
                    />
                  </div>
                </div>

                <div className={styles.settingRow}>
                  <div className={styles.settingInfo}>
                    <label className={styles.settingLabel} htmlFor="set-area-name">
                      Area Usaha *
                    </label>
                    <span className={styles.settingDesc}>Digunakan pembeli saat menyaring katalog berdasarkan dusun.</span>
                  </div>
                  <div className={styles.settingControl}>
                    <select
                      id="set-area-name"
                      required
                      value={form.area_name}
                      onChange={e => setField('area_name', e.target.value)}
                    >
                      <option value="">Pilih area usaha</option>
                      {AREAS.map(area => (
                        <option key={area} value={area}>{area}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className={styles.settingRow} data-align="top">
                  <div className={styles.settingInfo}>
                    <label className={styles.settingLabel} htmlFor="set-business-address">
                      Alamat Usaha *
                    </label>
                    <span className={styles.settingDesc}>
                      Ditampilkan ke pembeli saat memilih opsi Ambil di Toko (10–500 karakter).
                    </span>
                  </div>
                  <div className={styles.settingControl}>
                    <textarea
                      id="set-business-address"
                      required
                      minLength={10}
                      maxLength={500}
                      placeholder="Tulis alamat lengkap, patokan, atau RT/RW…"
                      value={form.business_address}
                      onChange={e => setField('business_address', e.target.value)}
                    />
                  </div>
                </div>
              </fieldset>
            </section>

            {/* 2. Kontak Toko */}
            <section id="set-kontak" className={styles.settingsCard} aria-labelledby="head-kontak">
              <div className={styles.settingsCardHead}>
                <span className={styles.settingsCardIcon}>
                  <Phone size={20} aria-hidden />
                </span>
                <div className={styles.settingsCardTitle}>
                  <h2 id="head-kontak">Kontak Toko</h2>
                  <p>Saluran komunikasi bagi pembeli untuk bertanya atau menghubungi toko.</p>
                </div>
              </div>

              <fieldset className={styles.settingsRows} disabled={busy}>
                <div className={styles.settingRow}>
                  <div className={styles.settingInfo}>
                    <label className={styles.settingLabel} htmlFor="set-business-phone">
                      WhatsApp Usaha *
                    </label>
                    <span className={styles.settingDesc}>Awali dengan 08 atau 62, 10–15 digit tanpa spasi.</span>
                  </div>
                  <div className={styles.settingControl}>
                    <input
                      id="set-business-phone"
                      type="tel"
                      required
                      placeholder="081234567890"
                      value={form.business_phone}
                      onChange={e => setField('business_phone', e.target.value)}
                    />
                  </div>
                </div>

                <div className={styles.settingRow}>
                  <div className={styles.settingInfo}>
                    <label className={styles.settingLabel} htmlFor="set-business-email">
                      Email Usaha
                    </label>
                    <span className={styles.settingDesc}>Opsional. Digunakan sebagai informasi kontak resmi toko.</span>
                  </div>
                  <div className={styles.settingControl}>
                    <input
                      id="set-business-email"
                      type="email"
                      placeholder="toko@contoh.com"
                      value={form.email}
                      onChange={e => setField('email', e.target.value)}
                    />
                  </div>
                </div>
              </fieldset>
            </section>

            {/* 3. Metode Pembayaran */}
            <section id="set-pembayaran" className={styles.settingsCard} aria-labelledby="head-pembayaran">
              <div className={styles.settingsCardHead}>
                <span className={styles.settingsCardIcon}>
                  <CreditCard size={20} aria-hidden />
                </span>
                <div className={styles.settingsCardTitle}>
                  <h2 id="head-pembayaran">Metode Pembayaran</h2>
                  <p>Aktifkan minimal satu cara pembayaran yang tersedia saat pembeli checkout.</p>
                </div>
              </div>

              <fieldset className={styles.settingsRows} disabled={busy}>
                <div className={`${styles.settingRow} ${styles.settingRowToggle}`}>
                  <div className={styles.settingInfo}>
                    <span id="lbl-payment-cash" className={styles.settingLabel}>Pembayaran Tunai (COD)</span>
                    <span className={styles.settingDesc}>
                      Pembeli membayar tunai langsung saat mengambil atau menerima pesanan.
                    </span>
                  </div>
                  <SettingSwitch
                    id="lbl-payment-cash"
                    checked={form.payment_cash}
                    disabled={busy}
                    onChange={val => setField('payment_cash', val)}
                  />
                </div>

                <div className={`${styles.settingRow} ${styles.settingRowToggle}`}>
                  <div className={styles.settingInfo}>
                    <span id="lbl-payment-qris" className={styles.settingLabel}>Pembayaran QRIS</span>
                    <span className={styles.settingDesc}>
                      Tampilkan kode QRIS toko saat checkout. Pembeli mengunggah bukti transfer untuk Anda validasi.
                    </span>
                  </div>
                  <SettingSwitch
                    id="lbl-payment-qris"
                    checked={form.payment_qris}
                    disabled={busy}
                    onChange={val => setField('payment_qris', val)}
                  />
                </div>

                {form.payment_qris && (
                  <div className={`${styles.settingRow} ${styles.settingRowNested}`} data-align="top">
                    <div className={styles.settingInfo}>
                      <span className={styles.settingLabel}>Gambar QRIS *</span>
                      <span className={styles.settingDesc}>
                        Wajib saat QRIS aktif. Maksimal 280 KB (PNG/JPEG/WebP), disimpan utuh agar tetap tajam saat dipindai.
                      </span>
                    </div>
                    <div className={styles.settingControl}>
                      <div className={styles.settingMedia}>
                        {form.qris_image_url ? (
                          <Image
                            className={styles.settingQris}
                            src={form.qris_image_url}
                            width={120}
                            height={120}
                            unoptimized
                            alt="Gambar QRIS toko"
                          />
                        ) : (
                          <span className={styles.settingQrisEmpty}>
                            <QrCode size={32} aria-hidden />
                          </span>
                        )}
                        <div className={styles.settingMediaBtns}>
                          <label className={styles.fileBtn}>
                            <Upload size={14} aria-hidden />
                            {form.qris_image_url ? 'Ganti QRIS' : 'Unggah QRIS'}
                            <input
                              className={styles.hiddenFile}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={e => {
                                void uploadImage('qris_image_url', e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {form.qris_image_url && (
                            <button
                              type="button"
                              className={styles.ghostBtn}
                              onClick={() => setField('qris_image_url', '')}
                            >
                              <Trash2 size={14} aria-hidden />
                              Hapus
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </fieldset>
            </section>

            {/* 4. Pengiriman & Pengambilan */}
            <section id="set-pengiriman" className={styles.settingsCard} aria-labelledby="head-pengiriman">
              <div className={styles.settingsCardHead}>
                <span className={styles.settingsCardIcon}>
                  <Truck size={20} aria-hidden />
                </span>
                <div className={styles.settingsCardTitle}>
                  <h2 id="head-pengiriman">Pengiriman &amp; Pengambilan</h2>
                  <p>Atur cara pesanan diserahkan ke pembeli. Aktifkan minimal satu pilihan.</p>
                </div>
              </div>

              <fieldset className={styles.settingsRows} disabled={busy}>
                <div className={`${styles.settingRow} ${styles.settingRowToggle}`}>
                  <div className={styles.settingInfo}>
                    <span id="lbl-pickup" className={styles.settingLabel}>Ambil di Toko</span>
                    <span className={styles.settingDesc}>
                      Pembeli datang mengambil pesanan langsung ke alamat usaha Anda tanpa ongkir.
                    </span>
                  </div>
                  <SettingSwitch
                    id="lbl-pickup"
                    checked={form.fulfillment_pickup}
                    disabled={busy}
                    onChange={val => setField('fulfillment_pickup', val)}
                  />
                </div>

                <div className={`${styles.settingRow} ${styles.settingRowToggle}`}>
                  <div className={styles.settingInfo}>
                    <span id="lbl-delivery" className={styles.settingLabel}>Diantar ke Pembeli</span>
                    <span className={styles.settingDesc}>
                      Toko mengantarkan pesanan ke alamat pengantaran pembeli dengan tarif tetap.
                    </span>
                  </div>
                  <SettingSwitch
                    id="lbl-delivery"
                    checked={form.fulfillment_delivery}
                    disabled={busy}
                    onChange={val => setField('fulfillment_delivery', val)}
                  />
                </div>

                {form.fulfillment_delivery && (
                  <div className={`${styles.settingRow} ${styles.settingRowNested}`}>
                    <div className={styles.settingInfo}>
                      <label className={styles.settingLabel} htmlFor="set-delivery-fee">
                        Ongkir Tetap (Rp) *
                      </label>
                      <span className={styles.settingDesc}>
                        Tarif antar per pesanan. Isi 0 jika pengantaran gratis.
                      </span>
                    </div>
                    <div className={styles.settingControl}>
                      <div className={styles.inputPrefixWrap}>
                        <span className={styles.inputPrefix} aria-hidden>Rp</span>
                        <input
                          id="set-delivery-fee"
                          className={styles.inputWithPrefix}
                          type="number"
                          min={0}
                          step={1}
                          required
                          value={form.delivery_fee}
                          onChange={e => setField('delivery_fee', Number(e.target.value))}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </fieldset>
            </section>

            {/* Sticky Save Bar */}
            <div className={styles.saveBar} data-dirty={isDirty}>
              <span className={styles.saveBarText}>
                {isDirty ? (
                  <>
                    <span className={styles.dirtyDot} aria-hidden />
                    Ada perubahan belum disimpan
                  </>
                ) : (
                  'Semua pengaturan toko sudah tersimpan'
                )}
              </span>
              <div className={styles.actions}>
                {isDirty && (
                  <button
                    type="button"
                    className={styles.ghostBtn}
                    disabled={busy}
                    onClick={handleDiscard}
                  >
                    <RotateCcw size={14} aria-hidden />
                    Batalkan
                  </button>
                )}
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  {busy ? 'Menyimpan…' : 'Simpan Pengaturan'}
                </button>
              </div>
            </div>
          </form>

          {/* 5. Keamanan Akun (terpisah dari form pengaturan toko) */}
          <section id="set-keamanan" className={styles.settingsCard} aria-labelledby="head-keamanan">
            <div className={styles.settingsCardHead}>
              <span className={styles.settingsCardIcon}>
                <ShieldCheck size={20} aria-hidden />
              </span>
              <div className={styles.settingsCardTitle}>
                <h2 id="head-keamanan">Keamanan Akun</h2>
                <p>Pengaturan keamanan untuk akun login pengelola toko Anda.</p>
              </div>
            </div>

            <div className={styles.settingsRows}>
              <div className={`${styles.settingRow} ${styles.settingRowAction}`}>
                <div className={styles.settingInfo}>
                  <span className={styles.settingLabel}>Kata Sandi Akun</span>
                  <span className={styles.settingDesc}>
                    Kirim tautan ubah kata sandi ke email akun login Anda melalui Firebase Authentication.
                  </span>
                </div>
                <button
                  type="button"
                  className={styles.ghostBtn}
                  disabled={busy || resetBusy}
                  onClick={() => void handleResetPassword()}
                >
                  <KeyRound size={14} aria-hidden />
                  {resetBusy ? 'Mengirim…' : 'Kirim Tautan Reset Password'}
                </button>
              </div>
            </div>
          </section>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShopSettings;
