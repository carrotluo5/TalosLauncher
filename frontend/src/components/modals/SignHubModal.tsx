import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  MessageSquareCode,
  Play,
  QrCode,
  RefreshCw,
  ScrollText,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { SignProvider } from '../../bridge/types';
import { useLauncherStore } from '../../store/useLauncherStore';
import { ModalShell } from './ModalShell';

type SkylandLoginMethod = 'qr' | 'sms' | 'password' | 'token';
type SkportLoginMethod = 'password' | 'token';

export function SignHubModal() {
  const closeModal = useLauncherStore((s) => s.closeModal);
  const signTab = useLauncherStore((s) => s.signTab);
  const setSignTab = useLauncherStore((s) => s.setSignTab);
  const skylandState = useLauncherStore((s) => s.skylandState);
  const skportState = useLauncherStore((s) => s.skportState);
  const signBusy = useLauncherStore((s) => s.signBusy);

  const loadSignStates = useLauncherStore((s) => s.loadSignStates);
  const signNow = useLauncherStore((s) => s.signNow);
  const updateSignSettings = useLauncherStore((s) => s.updateSignSettings);
  const addSignTokens = useLauncherStore((s) => s.addSignTokens);
  const removeSignToken = useLauncherStore((s) => s.removeSignToken);
  const clearSignTokens = useLauncherStore((s) => s.clearSignTokens);
  const clearSignLogs = useLauncherStore((s) => s.clearSignLogs);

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
  const [qrStatusText, setQrStatusText] = useState('点击“生成二维码”使用森空岛 App 扫码登录');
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

  const logBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void loadSignStates();
  }, [loadSignStates]);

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
    let cancelled = false;

    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const res = await pollSkylandQr(scanId);
          if (cancelled) return;
          if (res.message) setQrStatusText(res.message);
          if (res.completed || res.expired) {
            setScanId('');
          }
        } catch (err) {
          if (!cancelled) {
            setQrStatusText(err instanceof Error ? err.message : String(err));
          }
        }
      })();
    }, 2200);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [scanId, signTab, skylandMethod, pollSkylandQr]);

  const activeState = signTab === 'skyland' ? skylandState : skportState;
  const isBusySign = signBusy[signTab];
  const logs = activeState?.logs ?? [];

  useEffect(() => {
    const el = logBoxRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs.length, signTab]);

  const handleGenerateQr = async () => {
    setQrLoading(true);
    setQrStatusText('正在创建扫码会话...');
    try {
      const qr = await createSkylandQr();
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
    <ModalShell
      title="森空岛 / SKPORT 每日签到中心"
      subtitle="支持多账号自动签到、开机后台静默签到与森空岛游戏数据同步"
      widthClass="w-[860px]"
      onClose={closeModal}
    >
      <div className="flex flex-col gap-4">
        {/* Provider Tabs + Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-white/[0.04] p-3">
          <div className="flex items-center gap-1.5 rounded-full bg-black/25 p-1">
            {(
              [
                { id: 'skyland' as const, label: '森空岛 (国服)', count: skylandState?.tokenCount ?? 0 },
                { id: 'skport' as const, label: 'SKPORT (国际服)', count: skportState?.tokenCount ?? 0 },
              ] as const
            ).map((t) => {
              const active = signTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSignTab(t.id)}
                  className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    active ? 'shadow' : 'text-zinc-300 hover:text-white'
                  }`}
                  style={
                    active
                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                      : undefined
                  }
                >
                  <span>{t.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-px font-mono-tech text-[10px] ${
                      active ? 'bg-black/20' : 'bg-white/10 text-zinc-300'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono-tech text-xs text-zinc-300">
              上次自动签到：{activeState?.lastAutoSignDate || '尚未自动签到'}
            </span>
            <button
              type="button"
              disabled={isBusySign}
              onClick={() => void signNow(signTab)}
              className="flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold shadow transition hover:brightness-105 disabled:opacity-55"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              {isBusySign ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>{isBusySign ? '签到中...' : '立即全部签到'}</span>
            </button>
          </div>
        </div>

        {/* Auto-sign switches */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
            <div>
              <div className="text-xs font-semibold text-white">启动器打开时每日自动签到</div>
              <div className="text-[11px] text-zinc-400">每天首次打开 TalosLauncher 自动完成全部绑定号签到</div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(activeState?.signEnabled)}
              onChange={(e) =>
                void updateSignSettings(signTab, { signEnabled: e.target.checked })
              }
              className="h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
            <div>
              <div className="text-xs font-semibold text-white">开机后台静默自动签到</div>
              <div className="text-[11px] text-zinc-400">
                写入当前用户开机自启并附带 {signTab === 'skyland' ? '--skyland-auto-sign' : '--skport-auto-sign'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(activeState?.startupSignEnabled)}
              onChange={(e) =>
                void updateSignSettings(signTab, { startupSignEnabled: e.target.checked })
              }
              className="h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
          </label>
        </div>

        {/* 2-Column Main Area */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Left: Login & Credential Binding */}
          <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center gap-1.5 border-b border-white/10 pb-2.5">
              <Sparkles className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <span className="text-sm font-semibold text-white">添加凭据 / 登录账号</span>
            </div>

            {signTab === 'skyland' ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'qr' as const, label: '扫码登录', icon: QrCode },
                      { id: 'sms' as const, label: '短信验证码', icon: MessageSquareCode },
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

                {skylandMethod === 'qr' && (
                  <div className="flex flex-col items-center gap-3 py-2">
                    <div className="flex h-[188px] w-[188px] items-center justify-center rounded-2xl bg-white p-2 shadow-inner">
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
                      className="rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={smsCode}
                        onChange={(e) => setSmsCode(e.target.value)}
                        placeholder="短信验证码"
                        className="min-w-0 flex-1 rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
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
                      className="rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
                    />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="账号密码"
                      className="rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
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
                      className="rounded-xl border border-white/12 bg-black/25 p-3 font-mono-tech text-xs text-white outline-none focus:border-white/30"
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
                      className="rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
                    />
                    <input
                      type="password"
                      value={skportPassword}
                      onChange={(e) => setSkportPassword(e.target.value)}
                      placeholder="账号密码"
                      className="rounded-xl border border-white/12 bg-black/25 px-3 py-2 text-xs text-white outline-none focus:border-white/30"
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
                      className="rounded-xl border border-white/12 bg-black/25 p-3 font-mono-tech text-xs text-white outline-none focus:border-white/30"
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

          {/* Right: Bound Tokens + Live Logs */}
          <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">
                已保存 Token ({activeState?.tokenCount ?? 0})
              </span>
              {(activeState?.tokenCount ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => void clearSignTokens(signTab)}
                  className="flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] text-red-300 transition hover:bg-red-500/15"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>清空全部</span>
                </button>
              )}
            </div>

            <div className="flex max-h-[88px] flex-wrap gap-1.5 overflow-y-auto">
              {(activeState?.maskedTokens ?? []).length === 0 ? (
                <div className="text-xs text-zinc-400">暂无已绑定 Token，请在左侧登录或导入。</div>
              ) : (
                activeState?.maskedTokens.map((masked, idx) => (
                  <span
                    key={`${masked}_${idx}`}
                    className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 font-mono-tech text-[11px] text-zinc-200"
                  >
                    <span>
                      #{idx + 1} {masked}
                    </span>
                    <button
                      type="button"
                      onClick={() => void removeSignToken(signTab, idx)}
                      title="删除此 Token"
                      className="text-zinc-400 transition hover:text-red-300"
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <ScrollText className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                <span>签到日志</span>
              </div>
              {logs.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearSignLogs(signTab)}
                  className="text-[11px] text-zinc-400 transition hover:text-zinc-200"
                >
                  清空日志
                </button>
              )}
            </div>

            <div
              ref={logBoxRef}
              className="h-[155px] overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-2.5 font-mono-tech text-[11px] leading-relaxed text-zinc-300"
            >
              {logs.length === 0 ? (
                <div className="text-zinc-500">暂无签到日志。</div>
              ) : (
                logs.map((line, idx) => (
                  <div key={idx} className="whitespace-pre-wrap break-all">
                    {line}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
