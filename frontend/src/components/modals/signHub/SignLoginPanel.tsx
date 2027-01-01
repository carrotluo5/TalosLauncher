import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  MessageSquareCode,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { pollQrSession } from '../../../utils/pollQrSession';
import type { SignProvider } from '../../../bridge/types';
import { useLauncherStore } from '../../../store/useLauncherStore';

type SkylandLoginMethod = 'qr' | 'sms' | 'password' | 'token';
type SkportLoginMethod = 'password' | 'token';

export function SignLoginPanel({ signTab }: { signTab: SignProvider }) {
  const addSignTokens = useLauncherStore((s) => s.addSignTokens);
  const createSkylandQr = useLauncherStore((s) => s.createSkylandQr);
  const pollSkylandQr = useLauncherStore((s) => s.pollSkylandQr);
  const sendSkylandCode = useLauncherStore((s) => s.sendSkylandCode);
  const loginSkylandCode = useLauncherStore((s) => s.loginSkylandCode);
  const loginSkylandPassword = useLauncherStore((s) => s.loginSkylandPassword);
  const loginSkportPassword = useLauncherStore((s) => s.loginSkportPassword);
  const pushToast = useLauncherStore((s) => s.pushToast);

  const [skylandMethod, setSkylandMethod] = useState<SkylandLoginMethod>('qr');
  const [skportMethod, setSkportMethod] = useState<SkportLoginMethod>('password');

  // QR state
  const [scanId, setScanId] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrStatusText, setQrStatusText] = useState('使用森空岛 App 扫码登录');
  const [qrLoading, setQrLoading] = useState(false);

  // SMS / Password / Manual Token states
  const [phone, setPhone] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [smsCooldown, setSmsCooldown] = useState(0);
  const [password, setPassword] = useState('');
  const [skportAccount, setSkportAccount] = useState('');
  const [skportPassword, setSkportPassword] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Clear QR polling session when leaving modal or switching provider/method.
  useEffect(() => {
    if (signTab !== 'skyland' || skylandMethod !== 'qr') {
      setScanId('');
    }
  }, [signTab, skylandMethod]);

  // SMS 60s countdown
  useEffect(() => {
    if (smsCooldown <= 0) return;
    const t = window.setTimeout(() => setSmsCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [smsCooldown]);

  // Poll active Skyland QR session every 2.2s
  useEffect(() => {
    if (!scanId || signTab !== 'skyland' || skylandMethod !== 'qr') return;
    return pollQrSession(
      () => pollSkylandQr(scanId),
      setQrStatusText,
      () => setScanId(''),
    );
  }, [scanId, signTab, skylandMethod, pollSkylandQr]);

  const handleGenerateQr = async () => {
    setScanId('');
    setQrLoading(true);
    setQrStatusText('正在创建扫码会话...');
    try {
      const [qr, { default: QRCode }] = await Promise.all([createSkylandQr(), import('qrcode')]);
      const dataUrl = await QRCode.toDataURL(qr.scanUrl, {
        width: 176,
        margin: 1,
        color: { dark: '#111111', light: '#ffffff' },
      });
      setScanId(qr.scanId);
      setQrDataUrl(dataUrl);
      setQrStatusText('请打开森空岛 App 扫一扫确认登录');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setQrStatusText(msg);
      pushToast('error', msg);
    } finally {
      setQrLoading(false);
    }
  };

  const handleSendSms = async () => {
    if (!phone.trim()) {
      pushToast('warn', '请输入手机号');
      return;
    }
    setAuthBusy(true);
    try {
      await sendSkylandCode(phone.trim());
      setSmsCooldown(60);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLoginSms = async () => {
    if (!phone.trim() || !smsCode.trim()) {
      pushToast('warn', '请输入手机号和短信验证码');
      return;
    }
    setAuthBusy(true);
    try {
      await loginSkylandCode(phone.trim(), smsCode.trim());
      setSmsCode('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLoginSkylandPassword = async () => {
    if (!phone.trim() || !password) {
      pushToast('warn', '请输入手机号与密码');
      return;
    }
    setAuthBusy(true);
    try {
      await loginSkylandPassword(phone.trim(), password);
      setPassword('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLoginSkportPassword = async () => {
    if (!skportAccount.trim() || !skportPassword) {
      pushToast('warn', '请输入 SKPORT 邮箱 / 账号与密码');
      return;
    }
    setAuthBusy(true);
    try {
      await loginSkportPassword(skportAccount.trim(), skportPassword);
      setSkportPassword('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleImportTokens = async (provider: SignProvider) => {
    if (!tokenInput.trim()) {
      pushToast('warn', '请粘贴至少一个 Token');
      return;
    }
    setAuthBusy(true);
    try {
      await addSignTokens(provider, tokenInput);
      setTokenInput('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-white/[0.03] p-4">
      <div className="border-b border-white/10 pb-2.5 text-xs font-semibold text-zinc-200">
        添加凭据 / 登录账号
      </div>

      {signTab === 'skyland' ? (
        <>
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'qr' as const, label: '扫码登录', icon: QrCode },
                { id: 'sms' as const, label: '短信登录', icon: MessageSquareCode },
                { id: 'password' as const, label: '密码登录', icon: KeyRound },
                { id: 'token' as const, label: '手动导入', icon: CheckCircle2 },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = skylandMethod === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSkylandMethod(m.id)}
                  className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs transition ${
                    active
                      ? 'bg-white/18 font-semibold text-white'
                      : 'bg-white/[0.04] text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {skylandMethod === 'qr' && (
            <div className="flex flex-col items-center gap-3 py-2">
              <div
                className={`flex h-[188px] w-[188px] items-center justify-center rounded-2xl ${
                  qrDataUrl
                    ? 'bg-white p-2 shadow-inner'
                    : 'border border-dashed border-white/15 bg-white/[0.04]'
                }`}
              >
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="森空岛登录二维码" className="h-full w-full" />
                ) : (
                  <QrCode className="h-14 w-14 text-zinc-400" />
                )}
              </div>
              <p className="text-center text-xs text-zinc-300">{qrStatusText}</p>
              <button
                type="button"
                disabled={qrLoading}
                onClick={() => void handleGenerateQr()}
                className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-medium text-white transition hover:bg-white/18 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${qrLoading ? 'animate-spin' : ''}`} />
                <span>{qrDataUrl ? '刷新二维码' : '生成二维码'}</span>
              </button>
            </div>
          )}

          {skylandMethod === 'sms' && (
            <div className="flex flex-col gap-3 pt-1">
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="输入森空岛绑定手机号"
                className="rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-white/30"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={smsCode}
                  onChange={(e) => setSmsCode(e.target.value)}
                  placeholder="短信验证码"
                  className="min-w-0 flex-1 rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-white/30"
                />
                <button
                  type="button"
                  disabled={authBusy || smsCooldown > 0}
                  onClick={() => void handleSendSms()}
                  className="shrink-0 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs text-zinc-100 hover:bg-white/15 disabled:opacity-50"
                >
                  {smsCooldown > 0 ? `${smsCooldown}s 后重发` : '发送验证码'}
                </button>
              </div>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleLoginSms()}
                className="rounded-full py-2 text-xs font-bold transition hover:brightness-105 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {authBusy ? '登录中...' : '验证码登录并保存'}
              </button>
            </div>
          )}

          {skylandMethod === 'password' && (
            <div className="flex flex-col gap-3 pt-1">
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="手机号"
                className="rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-white/30"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="账号密码"
                className="rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-white/30"
              />
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleLoginSkylandPassword()}
                className="rounded-full py-2 text-xs font-bold transition hover:brightness-105 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {authBusy ? '登录中...' : '密码登录并保存'}
              </button>
            </div>
          )}

          {skylandMethod === 'token' && (
            <div className="flex flex-col gap-2.5 pt-1">
              <textarea
                rows={4}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="粘贴森空岛 Token（支持换行或英文逗号分隔多个）"
                className="rounded-xl border border-white/12 bg-black/25 p-3 font-mono-tech text-xs text-white placeholder:text-zinc-400 outline-none focus:border-white/30"
              />
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleImportTokens('skyland')}
                className="rounded-full py-2 text-xs font-bold transition hover:brightness-105 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                导入并去重 Token
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'password' as const, label: '账号密码登录', icon: KeyRound },
                { id: 'token' as const, label: '手动导入 Token', icon: CheckCircle2 },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = skportMethod === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSkportMethod(m.id)}
                  className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs transition ${
                    active
                      ? 'bg-white/18 font-semibold text-white'
                      : 'bg-white/[0.04] text-zinc-400 hover:bg-white/10 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {skportMethod === 'password' && (
            <div className="flex flex-col gap-3 pt-1">
              <input
                type="text"
                value={skportAccount}
                onChange={(e) => setSkportAccount(e.target.value)}
                placeholder="SKPORT / Gryphline 邮箱"
                className="rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-white/30"
              />
              <input
                type="password"
                value={skportPassword}
                onChange={(e) => setSkportPassword(e.target.value)}
                placeholder="账号密码"
                className="rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-white/30"
              />
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleLoginSkportPassword()}
                className="rounded-full py-2 text-xs font-bold transition hover:brightness-105 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {authBusy ? '登录中...' : '登录 SKPORT 并保存'}
              </button>
            </div>
          )}

          {skportMethod === 'token' && (
            <div className="flex flex-col gap-2.5 pt-1">
              <textarea
                rows={4}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="粘贴 SKPORT Token（支持换行或英文逗号分隔多个）"
                className="rounded-xl border border-white/12 bg-black/25 p-3 font-mono-tech text-xs text-white placeholder:text-zinc-400 outline-none focus:border-white/30"
              />
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleImportTokens('skport')}
                className="rounded-full py-2 text-xs font-bold transition hover:brightness-105 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                导入并去重 Token
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
