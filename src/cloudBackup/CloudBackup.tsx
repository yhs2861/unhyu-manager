import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { restoreBackup, validateBackup } from '../storage/backup';
import { withDataWrite, withStorageRollback } from '../storage/dataWrite';
import { getRecords } from '../storage/LocalStorage';
import { backupClient } from './client';
import { backupDataChanged, backupDataKeys } from './changeSignal';
import { currentSnapshot, snapshotFingerprint } from './snapshot';

const enabledKey = 'unhyu-cloud-backup-enabled-user';
const localOwnerKey = 'unhyu-cloud-local-record-owner';
const receiptKey = (id: string) => 'unhyu-cloud-receipt:' + id;
const pendingKey = (id: string) => 'unhyu-cloud-pending:' + id;

type Receipt = { fingerprint: string; savedAt: string };
type Pending = { fingerprint: string; id: string };
type Row = { id: string; created_at: string; record_count: number };
type Phase = 'disabled' | 'checking' | 'pending' | 'saving' | 'saved' | 'error';

function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; }
  catch { return null; }
}
function backupTime(timestamp: string) {
  return new Date(timestamp).toLocaleString('ko-KR');
}

const BackupContext = createContext<{
  user: User | null;
  enabled: boolean;
  phase: Phase;
  receipt: Receipt | null;
  changeEnabled: (userId: string | null) => void;
}>({ user: null, enabled: false, phase: 'disabled', receipt: null, changeEnabled: () => {} });

export function CloudBackupProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [enabledFor, setEnabledFor] = useState(() => backupClient ? localStorage.getItem(enabledKey) : null);
  const [phase, setPhase] = useState<Phase>('disabled');
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const uid = user?.id;
  const enabled = Boolean(uid && enabledFor === uid);

  function changeEnabled(userId: string | null) {
    if (userId) {
      localStorage.setItem(localOwnerKey, userId);
      localStorage.setItem(enabledKey, userId);
    }
    else localStorage.removeItem(enabledKey);
    setEnabledFor(userId);
  }

  useEffect(() => {
    if (!backupClient) return;
    const subscription = backupClient.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const client = backupClient;
    if (!client || !uid) {
      setReceipt(null);
      setPhase('disabled');
      return;
    }
    setReceipt(read<Receipt>(receiptKey(uid)));
    setPhase(enabled ? 'checking' : 'disabled');
    if (!enabled) return;

    let stopped = false, running = false, dirty = false;
    let timer: number | undefined;
    const update = (next: Phase) => { if (!stopped) setPhase(next); };
    const allowed = () => !stopped && localStorage.getItem(enabledKey) === uid
      && localStorage.getItem(localOwnerKey) === uid;

    async function upload() {
      if (!allowed() || !client || !uid) return;
      if (!navigator.onLine) { update('pending'); return; }
      const snapshot = await withDataWrite(currentSnapshot);
      const fingerprint = await snapshotFingerprint(snapshot);
      const last = read<Receipt>(receiptKey(uid));
      if (last?.fingerprint === fingerprint) {
        if (!stopped) setReceipt(last);
        update('saved');
        return;
      }
      if (!allowed()) return;
      // Bind the upload to the account that opted in on this device.
      const { data: { session } } = await client.auth.getSession();
      if (session?.user.id !== uid || !allowed()) return;
      let attempt = read<Pending>(pendingKey(uid));
      if (attempt?.fingerprint !== fingerprint) {
        attempt = { fingerprint, id: crypto.randomUUID() };
        localStorage.setItem(pendingKey(uid), JSON.stringify(attempt));
      }
      update('saving');
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      try {
        const inserted = await client.from('work_backups').upsert({
          id: attempt.id, owner_id: uid, record_count: snapshot.records.length,
          payload: { ...snapshot, exportedAt: new Date().toISOString() },
        }, { onConflict: 'id', ignoreDuplicates: true }).abortSignal(controller.signal);
        if (inserted.error) throw inserted.error;
        const { data, error } = await client.from('work_backups')
          .select('id,created_at').eq('owner_id', uid).eq('id', attempt.id)
          .abortSignal(controller.signal).single();
        if (error || !data?.created_at) throw error ?? new Error('Missing backup receipt');
        const result = { fingerprint, savedAt: data.created_at };
        localStorage.setItem(receiptKey(uid), JSON.stringify(result));
        localStorage.removeItem(pendingKey(uid));
        if (!stopped) setReceipt(result);
        update('saved');
      } finally {
        window.clearTimeout(timeout);
      }
    }

    function kick(delay = 0) {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (!allowed()) return;
        if (running) { dirty = true; return; }
        running = true;
        try {
          if (navigator.locks) await navigator.locks.request('unhyu-cloud-upload', upload);
          else await upload();
        } catch {
          update(navigator.onLine ? 'error' : 'pending');
        } finally {
          running = false;
          if (dirty) { dirty = false; kick(400); }
        }
      }, delay);
    }
    const changed = () => { update('pending'); kick(700); };
    const offline = () => update('pending');
    const wake = () => { if (document.visibilityState !== 'hidden') kick(); };
    const storage = (event: StorageEvent) => {
      if (event.key === enabledKey || event.key === null) setEnabledFor(localStorage.getItem(enabledKey));
      if (event.key === null || backupDataKeys.includes(event.key)) changed();
    };

    kick();
    const interval = window.setInterval(wake, 30000);
    window.addEventListener(backupDataChanged, changed);
    window.addEventListener('online', wake);
    window.addEventListener('offline', offline);
    window.addEventListener('focus', wake);
    window.addEventListener('storage', storage);
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener(backupDataChanged, changed);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', offline);
      window.removeEventListener('focus', wake);
      window.removeEventListener('storage', storage);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [uid, enabled]);

  return <BackupContext.Provider value={{ user, enabled, phase, receipt, changeEnabled }}>
    {children}
  </BackupContext.Provider>;
}

export function CloudBackupLink() {
  const { enabled, phase, receipt } = useContext(BackupContext);
  if (!backupClient) return null;
  const label = !enabled ? '자동백업 설정 / 새 폰 복원'
    : phase === 'saved' && receipt ? '마지막 백업: ' + backupTime(receipt.savedAt)
    : phase === 'error' ? '백업 실패 · 재시도 예정'
    : phase === 'saving' ? '자동백업 중' : '백업 대기 중';
  return <Link to="/cloud-backup" className="cloud-backup-link">{label}
    {enabled && receipt && phase !== 'saved' ? ' · 최근 성공: ' + backupTime(receipt.savedAt) : ''}
  </Link>;
}

export function CloudBackupPage() {
  const { user, enabled, receipt, phase, changeEnabled } = useContext(BackupContext);
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => { setRows([]); }, [user?.id]);

  function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    void action().catch(() => setMessage('처리하지 못했습니다. 인터넷 연결과 로그인 상태를 확인해 주세요.'))
      .finally(() => setBusy(false));
  }

  if (!backupClient) return <main className="app-shell"><p>자동백업을 사용할 수 없습니다.</p><Link to="/">돌아가기</Link></main>;
  const client = backupClient;

  return <main className="app-shell settings-page cloud-backup-page">
    <header className="settings-header"><h1>자동백업 / 복원</h1><Link to="/">돌아가기</Link></header>
    <p>테스트 모드입니다. 실제 근무 기록은 업로드하지 마세요.</p>
    {!user ? <section className="settings-card">
      {!sentTo ? <form onSubmit={event => {
        event.preventDefault();
        run(async () => {
          const address = email.trim();
          const { error } = await client.auth.signInWithOtp({
            email: address, options: { shouldCreateUser: false },
          });
          if (error) throw error;
          setSentTo(address);
          setMessage('이메일로 받은 코드를 입력하세요.');
        });
      }}>
        <label>이메일 <input type="email" value={email} onChange={event => setEmail(event.target.value)} required /></label>
        <button disabled={busy}>인증 코드 받기</button>
      </form> : <form onSubmit={event => {
        event.preventDefault();
        run(async () => {
          const { error } = await client.auth.verifyOtp({ email: sentTo, token: code.trim(), type: 'email' });
          if (error) throw error;
          setCode('');
        });
      }}>
        <p>{sentTo}</p>
        <label>인증 코드 <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={event => setCode(event.target.value)} required /></label>
        <button disabled={busy}>로그인</button>
        <button type="button" onClick={() => { setSentTo(''); setCode(''); }}>이메일 변경</button>
      </form>}
    </section> : <>
      <section className="settings-card">
        <p>계정: {user.email}</p>
        <p>{receipt ? '마지막 백업 성공: ' + backupTime(receipt.savedAt) : '이 기기에서 아직 성공한 백업이 없습니다.'}</p>
        {enabled && <p>{phase === 'saved' ? '현재 기록의 백업 완료' : phase === 'error' ? '백업 실패 · 앱 사용 중 재시도' : '서버 백업 대기 또는 진행 중'}</p>}
        <button disabled={busy} onClick={() => {
          if (enabled) { changeEnabled(null); return; }
          const boundOwner = localStorage.getItem(localOwnerKey);
          if (boundOwner && boundOwner !== user.id) {
            setMessage('이 기기의 기록은 다른 백업 계정에 연결돼 있습니다. 기존 계정으로 로그인해 주세요.');
            return;
          }
          const count = getRecords().length;
          if (!count) {
            setMessage('이 기기에 기록이 없습니다. 새 폰이라면 먼저 기존 백업을 조회하고 복원하세요.');
            return;
          }
          if (window.confirm('이 기기의 근무 기록 ' + count + '건과 설정을 ' + user.email + ' 계정에 자동백업할까요?')) {
            changeEnabled(user.id);
          }
        }}>{enabled ? '이 기기의 자동백업 끄기' : '이 기기의 자동백업 켜기'}</button>
        <button disabled={busy} onClick={() => run(async () => {
          changeEnabled(null);
          const { error } = await client.auth.signOut({ scope: 'local' });
          if (error) throw error;
          setRows([]);
          setSentTo('');
          setCode('');
        })}>로그아웃</button>
      </section>
      <section className="settings-card">
        <button disabled={busy} onClick={() => run(async () => {
          const { data, error } = await client.from('work_backups')
            .select('id,created_at,record_count').eq('owner_id', user.id)
            .order('created_at', { ascending: false }).order('id').limit(20);
          if (error) throw error;
          setRows(data ?? []);
          if (!data?.length) setMessage('이 계정에 저장된 백업이 없습니다.');
        })}>내 백업 조회</button>
        {rows.map(row => <div key={row.id}>
          <p>{backupTime(row.created_at)} · 근무 기록 {row.record_count}건</p>
          <button disabled={busy} onClick={() => run(async () => {
            const boundOwner = localStorage.getItem(localOwnerKey);
            if (boundOwner && boundOwner !== user.id && getRecords().length) {
              setMessage('다른 계정의 기록을 덮어쓸 수 없습니다. 기존 계정으로 로그인해 주세요.');
              return;
            }
            const { data, error } = await client.from('work_backups')
              .select('payload').eq('owner_id', user.id).eq('id', row.id).single();
            if (error) throw error;
            const backup = validateBackup(data.payload);
            if (!window.confirm('이 기기의 기록과 설정을 선택한 백업으로 교체할까요? 근무 기록 ' + backup.records.length + '건입니다.')) return;
            changeEnabled(null);
            await withDataWrite(() => withStorageRollback([...backupDataKeys, localOwnerKey], () => {
              restoreBackup(backup);
              localStorage.setItem(localOwnerKey, user.id);
            }));
            navigate('/');
          })}>이 백업 복원</button>
        </div>)}
      </section>
    </>}
    {message && <p role="status">{message}</p>}
  </main>;
}
