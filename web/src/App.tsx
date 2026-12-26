import { useEffect, useMemo, useState } from 'react';

type User = {
  id: number;
  username: string;
  role: string;
  status: number;
  created_at: number;
};

type Me = {
  user: User;
  wallet: { balance: number };
  stats: {
    requests: number;
    cost: number;
    tokens: number;
    todayRequests: number;
    todayCost: number;
  };
};

type Model = {
  id: number;
  model: string;
  display_name: string;
  provider: string;
  input_price?: number;
  output_price?: number;
  cache_hit_price?: number;
  enabled: number;
  description: string;
  group_key?: string;
  group_name?: string;
  service_fee_rate?: number;
  sell_input_price?: number;
  sell_output_price?: number;
  sell_cache_hit_price?: number;
  display_multiplier?: number | null;
  cache_supported?: boolean;
};

type ModelGroup = {
  key: string;
  name: string;
};

type KeyRow = {
  id: number;
  name: string;
  key_prefix: string;
  status: number;
  quota: number;
  used_quota: number;
  allowed_models: string;
  model_group?: string;
  created_at: number;
  last_used_at: number | null;
};

type UsageLog = {
  id: number;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  cost: number;
  provider_cost: number;
  status: string;
  created_at: number;
};

type Transaction = {
  id: number;
  type: string;
  amount: number;
  balance_after: number;
  note: string;
  created_at: number;
};

type PaymentOrder = {
  id: number;
  user_id: number;
  amount: number;
  pay_amount: number;
  credits: number;
  method: string;
  status: string;
  payer_note: string;
  created_at: number;
  submitted_at: number | null;
  username?: string;
};

async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: 'include',
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new Error('请求超时，请刷新页面重试');
    throw err;
  } finally {
    window.clearTimeout(timeout);
  }
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { success: false, message: text };
  }
  if (!res.ok || data?.success === false) {
    throw new Error(data?.message || `请求失败 (${res.status})`);
  }
  return data as T;
}

function formatCredits(n: number) {
  const value = Number(n || 0) / 100;
  return `${value < 0 ? '-¥' : '¥'}${Math.abs(value).toFixed(2)}`;
}

function formatTime(ts: number | null | undefined) {
  if (!ts) return '-';
  return new Date(ts).toLocaleString('zh-CN', { hour12: false });
}

function formatPrice(p: number) {
  return `${Number(p || 0)} 元 / 百万 tokens`;
}

function formatUnitPrice(p: number) {
  return `¥${Number(p || 0).toLocaleString('zh-CN', { maximumFractionDigits: 4 })}`;
}

function NavIcon({ name }: { name: string }) {
  const map: Record<string, string> = {
    dashboard: '◈',
    wallet: '¥',
    models: '▦',
    keys: '⚿',
    playground: '▶',
    messages: '✉',
    usage: '≡',
    tutorial: '?',
    admin: '⚙',
  };
  return <span className="nav-icon">{map[name] || '•'}</span>;
}

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [models, setModels] = useState<Model[]>([]);
  const [groups, setGroups] = useState<ModelGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState('dashboard');
  const [toast, setToast] = useState('');

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 3200);
  };

  const refreshMe = async () => {
    try {
      const data = await api<Me>('/api/me');
      setMe(data);
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  };

  const refreshModels = async () => {
    try {
      const data = await api<{ models: Model[]; groups?: ModelGroup[] }>('/api/models');
      setModels(data.models || []);
      setGroups(data.groups || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshMe();
    refreshModels();
  }, []);

  if (loading) return <div className="loading-screen">正在加载平台...</div>;
  if (!me) return <AuthPage onAuth={refreshMe} />;

  const logout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setMe(null);
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">ik</div>
          <div>
            <div className="brand-name">ik API</div>
            <div className="brand-sub">AI 模型聚合平台</div>
          </div>
        </div>
        <nav className="nav">
          {[
            ['dashboard', '概览'],
            ['tutorial', '使用教程'],
            ['wallet', '钱包'],
            ['keys', 'API Key'],
            ['models', '模型广场'],
            ['playground', 'Playground'],
            ['messages', '消息'],
            ['usage', '用量日志'],
          ].map(([key, label]) => (
            <button
              key={key}
              className={`nav-item ${page === key ? 'active' : ''}`}
              onClick={() => setPage(key)}
            >
              <NavIcon name={key} />
              <span>{label}</span>
            </button>
          ))}
          {me.user.role === 'admin' && (
            <button
              className={`nav-item ${page === 'admin' ? 'active' : ''}`}
              onClick={() => setPage('admin')}
            >
              <NavIcon name="admin" />
              <span>管理后台</span>
            </button>
          )}
        </nav>
        <div className="sidebar-foot">
          <div className="balance-mini">
            <span>平台内余额</span>
            <strong>{formatCredits(me.wallet.balance)}</strong>
          </div>
          <div className="sidebar-contact">
            未到账请联系管理员vx：<strong>dfzrak</strong>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <div className="topbar-title">{pageTitle(page)}</div>
            <div className="topbar-sub">统一 API 网关 · {models.length} 个模型</div>
          </div>
          <div className="user-chip">
            <div className="avatar">{me.user.username.slice(0, 1).toUpperCase()}</div>
            <div className="user-meta">
              <div>{me.user.username}</div>
              <span>{me.user.role === 'admin' ? '管理员' : '普通用户'}</span>
            </div>
            <button className="btn btn-ghost btn-small" onClick={logout}>
              退出
            </button>
          </div>
        </header>

        <div className="content">
          {page === 'dashboard' && <Dashboard me={me} onNavigate={setPage} />}
          {page === 'tutorial' && <TutorialPage onNavigate={setPage} />}
          {page === 'wallet' && (
            <WalletPage me={me} onRefresh={refreshMe} notify={notify} />
          )}
          {page === 'models' && (
            <ModelsPage models={models} groups={groups} onNavigate={setPage} />
          )}
          {page === 'keys' && <KeysPage models={models} groups={groups} notify={notify} />}
          {page === 'playground' && (
            <PlaygroundPage models={models} onRefresh={refreshMe} />
          )}
          {page === 'usage' && <UsagePage />}
          {page === 'messages' && <MessagesPage me={me} />}
          {page === 'admin' && (
            <AdminPage notify={notify} onModelsChange={refreshModels} onNavigate={setPage} />
          )}
        </div>
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function pageTitle(page: string) {
  return (
    {
      dashboard: '概览',
      wallet: '钱包',
      models: '模型广场',
      keys: 'API Key 管理',
      playground: 'Playground',
      messages: '消息',
      usage: '用量日志',
      admin: '管理后台',
    }[page] || '概览'
  );
}

function AuthPage({ onAuth }: { onAuth: () => Promise<void> }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api(`/api/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      await onAuth();
    } catch (err: any) {
      setError(err.message || '操作失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-glow" />
      <div className="auth-card">
        <div className="brand auth-brand">
          <div className="brand-mark">ik</div>
          <div>
            <div className="brand-name">ik API</div>
            <div className="brand-sub">AI 模型聚合平台</div>
          </div>
        </div>
        <h1>{mode === 'login' ? '登录你的工作台' : '创建平台账号'}</h1>
        <p className="muted">
          统一管理多种模型，余额、API Key 和用量都在一个地方。
        </p>
        <form onSubmit={submit} className="form-stack">
          <label className="field">
            <span>用户名</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="3-20 位字母、数字或下划线"
              autoComplete="username"
            />
          </label>
          <label className="field">
            <span>密码</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="至少 8 位"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </label>
          {error && <div className="form-error">{error}</div>}
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? '请稍候...' : mode === 'login' ? '登录' : '注册并登录'}
          </button>
        </form>
        <div className="auth-switch">
          {mode === 'login' ? (
            <>
              还没有账号？
              <button className="link-btn" onClick={() => setMode('register')}>
                注册
              </button>
            </>
          ) : (
            <>
              已有账号？
              <button className="link-btn" onClick={() => setMode('login')}>
                登录
              </button>
            </>
          )}
        </div>
        <div className="auth-tip">
          首次登录后请在「安全设置」中修改默认密码。
        </div>
      </div>
    </div>
  );
}

type Savings = {
  recharged: number;
  spent: number;
  official_cost: number;
  saved: number;
  saved_percent: number;
  requests: number;
  balance: number;
};

function Dashboard({
  me,
  onNavigate,
}: {
  me: Me;
  onNavigate: (page: string) => void;
}) {
  const stats = me.stats;
  const [savings, setSavings] = useState<Savings | null>(null);
  useEffect(() => {
    api<{ savings: Savings }>('/api/me/savings')
      .then((data) => setSavings(data.savings))
      .catch(() => {});
  }, [me.user.id]);
  return (
    <div className="page-stack">
      <div className="hero-panel">
        <div>
          <div className="eyebrow">UNIFIED AI GATEWAY</div>
          <h1>一个 API，接入多种模型</h1>
          <p>
            多种模型统一接入。使用平台 API Key 即可通过统一兼容接口调用，余额和用量实时可见。
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary" onClick={() => onNavigate('playground')}>
              去 Playground 测试
            </button>
            <button className="btn btn-ghost" onClick={() => onNavigate('keys')}>
              创建 API Key
            </button>
            <div className="hero-value" title="同样预算，在本站约能跑 3 倍用量">
              <div className="hero-value-num">3×</div>
              <div className="hero-value-copy">
                <strong>同样预算</strong>
                <span>在本站约能跑 3 倍用量</span>
              </div>
            </div>
          </div>
        </div>
        <div className="hero-orbit">
          <div className="orbit-ring ring-one" />
          <div className="orbit-ring ring-two" />
          <div className="orbit-core">DS</div>
        </div>
      </div>

      <div className="stat-grid">
        <StatCard label="平台内余额" value={formatCredits(me.wallet.balance)} hint="平台钱包余额（人民币）" />
        <StatCard label="今日请求" value={String(stats.todayRequests)} hint="最近 24 小时" />
        <StatCard label="今日消费" value={formatCredits(stats.todayCost)} hint="按 token 计费" />
        <StatCard label="累计 Token" value={stats.tokens.toLocaleString()} hint="全部调用" />
      </div>

      <div className="panel savings-panel">
        <div className="panel-head">
          <div>
            <h2>花小钱办大事</h2>
            <p>把预算花在真正需要的模型上，按量计费，用多少扣多少，不浪费。</p>
          </div>
          <span className="badge badge-green">按需使用</span>
        </div>
        {savings ? (
          <>
            <div className="savings-grid">
              <div>
                <span>累计充值</span>
                <strong>{formatCredits(savings.recharged)}</strong>
                <small>你在平台实际充值的金额</small>
              </div>
              <div>
                <span>平台已消费</span>
                <strong>{formatCredits(savings.spent)}</strong>
                <small>已经用掉的平台余额</small>
              </div>
              <div>
                <span>累计调用</span>
                <strong>{savings.requests.toLocaleString()}</strong>
                <small>所有模型的调用次数</small>
              </div>
              <div>
                <span>当前余额</span>
                <strong>{formatCredits(savings.balance)}</strong>
                <small>还能继续用的额度</small>
              </div>
            </div>
            <div className="muted small" style={{ marginTop: 12 }}>
              同样的预算，选对模型、按量使用，不浪费，就是花小钱办大事。
            </div>
          </>
        ) : (
          <div className="muted">还没有用量数据，先充值并调用一次模型。</div>
        )}
      </div>

      <div className="two-col">
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>快速开始</h2>
              <p>三步完成第一次调用</p>
            </div>
          </div>
          <div className="steps">
            <div className="step-row">
              <span className="step-num">1</span>
              <div>
                <strong>充值余额</strong>
                <p>在钱包页充值，到账金额以人民币显示，可直接查看实际可用余额。</p>
              </div>
            </div>
            <div className="step-row">
              <span className="step-num">2</span>
              <div>
                <strong>创建 API Key</strong>
                <p>在 API Key 页面生成平台密钥，只展示一次。</p>
              </div>
            </div>
            <div className="step-row">
              <span className="step-num">3</span>
              <div>
                <strong>调用统一接口</strong>
                <p>Base URL：{window.location.origin}/v1</p>
              </div>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>接口信息</h2>
              <p>OpenAI 兼容</p>
            </div>
            <span className="badge badge-green">运行中</span>
          </div>
          <div className="endpoint-list">
            <div>
              <span>Base URL</span>
              <code>{window.location.origin}/v1</code>
            </div>
            <div>
              <span>Chat Completions</span>
              <code>POST /v1/chat/completions</code>
            </div>
            <div>
              <span>模型列表</span>
              <code>GET /v1/models</code>
            </div>
            <div>
              <span>鉴权方式</span>
              <code>Authorization: Bearer sk-...</code>
            </div>
          </div>
        </div>
      </div>
      <ChangePasswordPanel />
    </div>
  );
}

function ChangePasswordPanel() {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setBusy(true);
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ oldPassword, newPassword }),
      });
      setOldPassword('');
      setNewPassword('');
      setMessage('密码已修改');
    } catch (err: any) {
      setError(err.message || '修改失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <div>
          <h2>安全设置</h2>
          <p>修改当前账号密码</p>
        </div>
      </div>
      <form className="key-form" onSubmit={submit}>
        <label className="field">
          <span>当前密码</span>
          <input
            type="password"
            value={oldPassword}
            onChange={(e) => setOldPassword(e.target.value)}
            placeholder="输入当前密码"
            autoComplete="current-password"
          />
        </label>
        <label className="field">
          <span>新密码</span>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="至少 8 位"
            autoComplete="new-password"
          />
        </label>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? '保存中...' : '修改密码'}
        </button>
      </form>
      {message && <div className="form-success">{message}</div>}
      {error && <div className="form-error">{error}</div>}
    </div>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-hint">{hint}</div>
    </div>
  );
}

function WalletPage({
  me,
  onRefresh,
  notify,
}: {
  me: Me;
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}) {
  const [balance, setBalance] = useState(me.wallet.balance);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [amount, setAmount] = useState(10);
  const [method, setMethod] = useState<'alipay' | 'wechat'>('alipay');
  const [order, setOrder] = useState<PaymentOrder | null>(null);
  const [payerNote, setPayerNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [wallet, paymentOrders] = await Promise.all([
      api<{ balance: number; transactions: Transaction[] }>('/api/wallet'),
      api<{ orders: PaymentOrder[] }>('/api/payment/orders'),
    ]);
    setBalance(wallet.balance);
    setTransactions(wallet.transactions || []);
    setOrders(paymentOrders.orders || []);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const createOrder = async () => {
    setBusy(true);
    try {
      const data = await api<{ order: PaymentOrder }>('/api/payment/orders', {
        method: 'POST',
        body: JSON.stringify({ amount, method }),
      });
      setOrder(data.order);
      setPayerNote('');
      await load();
      notify(`订单 #${data.order.id} 已创建，请扫码支付`);
    } catch (err: any) {
      notify(err.message || '创建订单失败');
    } finally {
      setBusy(false);
    }
  };

  const submitProof = async () => {
    if (!order) return;
    setBusy(true);
    try {
      await api(`/api/payment/orders/${order.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ payerNote }),
      });
      await load();
      setOrder((prev) => (prev ? { ...prev, status: 'submitted', payer_note: payerNote } : prev));
      notify('已提交付款凭证，等待管理员确认');
    } catch (err: any) {
      notify(err.message || '提交失败');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!order || order.status === 'paid') return;
    const timer = window.setInterval(async () => {
      try {
        const data = await api<{ orders: PaymentOrder[] }>('/api/payment/orders');
        const orders = data.orders || [];
        setOrders(orders);
        const latest = orders.find((o) => o.id === order.id);
        if (!latest) return;
        setOrder(latest);
        if (latest.status === 'paid') {
          await load();
          await onRefresh();
          notify('充值已自动到账');
        }
      } catch {
        // ignore polling errors
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [order?.id, order?.status]);

  return (
    <div className="page-stack">
      <div className="wallet-hero">
        <div>
          <div className="eyebrow">WALLET</div>
          <h1>{me.user.role === 'admin' ? '管理员平台内余额' : '平台内余额'}</h1>
          <div className="wallet-amount">{formatCredits(balance)}</div>
          <div className="muted">
            这是平台钱包内的可用余额（人民币），用于调用平台模型。
          </div>
        </div>
        <div className="wallet-actions">
          <div className="muted small">真实收款：扫码支付后由管理员确认到账</div>
          <div className="recharge-row">
            {[
              { pay: 10, get: 20 },
              { pay: 30, get: 50 },
              { pay: 50, get: 70 },
              { pay: 100, get: 150 },
            ].map((tier) => (
              <button
                key={tier.pay}
                className={`btn ${amount === tier.pay ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setAmount(tier.pay)}
              >
                充 {tier.pay} 得 {tier.get}
              </button>
            ))}
          </div>
          <div className="recharge-row">
            <button
              className={`btn ${method === 'alipay' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setMethod('alipay')}
            >
              支付宝
            </button>
            <button
              className={`btn ${method === 'wechat' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setMethod('wechat')}
            >
              微信
            </button>
            <button className="btn btn-primary" disabled={busy} onClick={createOrder}>
              创建充值订单
            </button>
          </div>
          <p className="muted small">
            充值到账为赠送后余额，赠送余额按比例抵扣；实际支付金额默认等于所选档位，如遇同金额订单冲突会加 0.01 元区分。
            请以订单页显示的实付金额为准。
            <br />
            充值未到账请联系管理员：<strong>dfzrak</strong>
          </p>
        </div>
      </div>

      {order && (
        <div className="panel payment-panel">
          <div className="panel-head">
            <div>
              <h2>订单 #{order.id} · 实付 {order.pay_amount || order.amount} 元</h2>
              <p>请使用{order.method === 'alipay' ? '支付宝' : '微信'}扫码，按页面显示的识别金额支付</p>
            </div>
            <span className={`badge ${order.status === 'paid' ? 'badge-green' : 'badge-blue'}`}>
              {orderStatusText(order.status)}
            </span>
          </div>
          <div className="payment-body">
            <img
              className="payment-qr"
              src={`/api/payment/qr/${order.method}?order=${order.id}`}
              alt={order.method === 'alipay' ? '支付宝收款码' : '微信收款码'}
            />
            <div className="payment-info">
              <p>支付金额：<strong>{order.pay_amount || order.amount} 元</strong></p>
              <p>到账金额：<strong>{formatCredits(order.credits)}</strong></p>
              <p className="muted">
                需要按识别金额精确付款，到账金额等于实际支付金额。付款后自动到账；若自动匹配未成功，可提交付款凭证由管理员确认。
              </p>
              <label className="field">
                <span>付款备注 / 转账单号</span>
                <input
                  value={payerNote}
                  onChange={(e) => setPayerNote(e.target.value)}
                  placeholder={`例如：订单 #${order.id}，尾号 1234`}
                />
              </label>
              <button
                className="btn btn-primary"
                disabled={busy || order.status !== 'pending'}
                onClick={submitProof}
              >
                {order.status === 'pending' ? '我已支付，提交凭证' : '已提交，等待确认'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>资金流水</h2>
            <p>最近 50 条充值和消费记录</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>时间</th>
                <th>类型</th>
                <th>金额</th>
                <th>余额</th>
                <th>备注</th>
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty-cell">
                    暂无流水
                  </td>
                </tr>
              )}
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td>{formatTime(tx.created_at)}</td>
                  <td>
                    <span className={`badge ${tx.amount >= 0 ? 'badge-green' : 'badge-blue'}`}>
                      {tx.type === 'recharge' ? '充值' : tx.type === 'consume' ? '消费' : '调整'}
                    </span>
                  </td>
                  <td className={tx.amount >= 0 ? 'text-green' : 'text-red'}>
                    {tx.amount >= 0 ? '+' : ''}
                    {formatCredits(tx.amount)}
                  </td>
                  <td>{formatCredits(tx.balance_after)}</td>
                  <td className="muted">{tx.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>充值订单</h2>
            <p>最近 50 条充值订单，管理员确认后到账</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>订单号</th>
                <th>金额</th>
                <th>方式</th>
                <th>状态</th>
                <th>付款备注</th>
                <th>创建时间</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty-cell">
                    暂无充值订单
                  </td>
                </tr>
              )}
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>#{o.id}</td>
                  <td>{o.pay_amount || o.amount} 元</td>
                  <td>{o.method === 'alipay' ? '支付宝' : '微信'}</td>
                  <td>
                    <span className={`badge ${o.status === 'paid' ? 'badge-green' : 'badge-blue'}`}>
                      {orderStatusText(o.status)}
                    </span>
                  </td>
                  <td className="muted">{o.payer_note || '-'}</td>
                  <td>{formatTime(o.created_at)}</td>
                  <td>
                    {o.status === 'pending' && (
                      <button className="btn btn-ghost btn-small" onClick={() => setOrder(o)}>
                        继续支付
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function orderStatusText(status: string) {
  return (
    {
      pending: '待支付',
      submitted: '待确认',
      paid: '已到账',
      rejected: '已拒绝',
    }[status] || status
  );
}

function TutorialPage({ onNavigate }: { onNavigate: (page: string) => void }) {
  const [copied, setCopied] = useState(false);
  const baseUrl = `${window.location.origin}/v1`;
  const copyBase = async () => {
    try {
      await navigator.clipboard.writeText(baseUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const steps = [
    {
      title: '第 1 步：充值',
      image: '/tutorial/step1-recharge.svg',
      body: '登录后点左边「钱包」→ 选金额 → 选支付宝或微信 → 点「创建充值订单」。然后打开手机扫码，按订单页显示的实付金额付款（例如 10.00 元，或同金额订单冲突时的 10.01 元）。付完点「我已支付」。如果页面没自动到账，等管理员在后台点「确认到账」后，钱包里就能看到人民币余额。',
    },
    {
      title: '第 2 步：扫码付款时数字要一模一样',
      image: '/tutorial/step2-pay.svg',
      body: '订单页写 10.00 元，你就付 10.00 元；页面写 10.01 元，你就付 10.01 元，不要自己改成整数。付少或付多，系统都可能对不上账。付款时不用写复杂备注，按页面提示填单号或简单备注就行。',
    },
    {
      title: '第 3 步：创建 API Key',
      image: '/tutorial/step3-key.svg',
      body: '点左边「API Key」→ 起个名字 → 选一个「可用模型分组」（不知道就选全部分组）→ 点创建。Key 只显示一次，马上点「复制」保存好。注意：钱包里必须先有钱，Key 才能用。',
    },
    {
      title: '第 4 步：在软件里填 3 个东西',
      image: '/tutorial/step4-api.svg',
      body: '打开你要用的 AI 软件或 Agent，找到「自定义接口 / OpenAI 兼容」设置，只填 3 项：1）接口地址填下面的 Base URL；2）API Key 填刚才复制的 sk- 开头的 Key；3）模型填模型广场里该分组的一个模型 ID，比如 deepseek-flash。保存后就能开始聊天或跑 Agent。',
    },
  ];

  return (
    <div className="page-stack">
      <div className="page-head">
        <div>
          <div className="eyebrow">GETTING STARTED</div>
          <h1>使用教程</h1>
          <p>新用户按这 4 步操作，就可以完成充值并开始调用模型。</p>
        </div>
        <button className="btn btn-primary" onClick={() => onNavigate('wallet')}>
          去充值
        </button>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>让用户的 AI 自己帮你配置</h2>
            <p>
              把下面这段话发给你的 AI，让它直接帮你配置好。
            </p>
          </div>
          <a className="btn btn-ghost btn-small" href="/ai-setup.md" target="_blank" rel="noreferrer">
            打开 AI 教程
          </a>
        </div>
        <pre className="code-block">
{`请打开 ${window.location.origin}/ai-setup.md，按照里面的步骤帮我全部配置好 [这里填软件名，例如 Codex、Cursor、Cline、Continue] 接入 ik API。
如果是 Codex，请直接写好 config.toml 和 auth.json 并测试；只修改这个软件相关的配置，不要动其他文件；需要 API Key 时先问我，不要读取或上传我的隐私文件。`}
        </pre>
        <p className="muted small">
          AI 会先备份配置、只修改指定客户端，并自动测试。
        </p>
      </div>

      <div className="tutorial-api-box">
        <div>
          <strong>API Base URL</strong>
          <code>{baseUrl}</code>
        </div>
        <button className="btn btn-ghost btn-small" onClick={copyBase}>
          {copied ? '已复制' : '复制地址'}
        </button>
      </div>

      <div className="tutorial-steps">
        {steps.map((step) => (
          <div className="tutorial-step" key={step.title}>
            <div className="tutorial-step-text">
              <h2>{step.title}</h2>
              <p>{step.body}</p>
            </div>
            <img src={step.image} alt={step.title} loading="lazy" />
          </div>
        ))}
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>不知道怎么填？先记住这 3 项</h2>
            <p>任何支持「OpenAI 兼容 / 自定义 OpenAI 接口」的软件或 Agent，设置里都是填这 3 项</p>
          </div>
        </div>
        <div className="tutorial-faq">
          <div className="endpoint-list">
            <div>
              <span>① 接口地址（Base URL）</span>
              <code>{baseUrl}</code>
            </div>
            <div>
              <span>② 密钥（API Key）</span>
              <code>平台「API Key」页面创建的 sk- 开头的 Key</code>
            </div>
            <div>
              <span>③ 模型名（Model）</span>
              <code>模型广场里、这个 Key 分组内的模型 ID</code>
            </div>
          </div>
          <div className="simple-tips">
            <p>记住 4 句话就不会填错：</p>
            <ul>
              <li>地址最后一定是 <code>/v1</code>，不要填成网页地址。</li>
              <li>Key 是 <code>sk-</code> 开头，只复制一次，不要发给别人。</li>
              <li>模型名要和控制台「模型广场」里的 ID 一样。</li>
              <li>创建 Key 时选了哪个分组，就只能用那个分组里的模型；选「全部分组」就都能用。</li>
            </ul>
          </div>
          <details className="upstream-advanced" open>
            <summary>Codex CLI 配置（已实测可用）</summary>
            <div className="simple-tips">
              <p>Windows 配置文件是 <code>C:\Users\你的用户名\.codex\config.toml</code>，macOS/Linux 是 <code>~/.codex/config.toml</code>。先备份原文件，再修改或追加下面这段（原有的其他 provider / MCP 不要删）：</p>
              <pre className="code-block">
{`model = "gpt-6.3-astra"   # Codex 请用 GPT / Claude / Gemini / Grok 模型；DeepSeek 不支持 Responses 接口
model_provider = "ikapi"
model_reasoning_effort = "medium"

[model_providers.ikapi]
name = "ik API"
base_url = "${baseUrl}"
wire_api = "responses"
requires_openai_auth = true
stream_idle_timeout_ms = 900000
stream_max_retries = 10`}
              </pre>
              <p className="muted small">上面已包含长任务防重连参数，不需要再单独配置。</p>
              <p>然后把 Key 写进 <code>~/.codex/auth.json</code>（推荐，已实测）。Windows 注意保存为 <strong>UTF-8 无 BOM</strong>：</p>
              <pre className="code-block">
{`{
  "auth_mode": "apikey",
  "OPENAI_API_KEY": "sk-你的Key"
}`}
              </pre>
              <p><strong>BOM 坑：</strong>如果 auth.json 开头多了 <code>EF BB BF</code>（PowerShell 的 <code>Set-Content -Encoding UTF8</code> 或记事本另存为可能加上），Codex 会读不到 Key，接口报 <code>401 API Key 无效</code>。用 PowerShell 写时请用 <code>[IO.File]::WriteAllText($path, $text, [Text.UTF8Encoding]::new($false))</code>，或直接用 VSCode 保存为 UTF-8（无 BOM）。</p>
              <p><strong>只用这一种配置：</strong>写 <code>config.toml</code> + 写 <code>auth.json</code>，不要改用 <code>env_key</code> 或环境变量方式。</p>
              <p>测试：</p>
              <pre className="code-block">
{`codex exec --skip-git-repo-check --sandbox read-only "Reply with exactly: OK"`}
              </pre>
              <p>看到 Codex 回复 <code>OK</code> 就说明配置成功。提示 <code>Model metadata not found</code> 是自定义模型名的正常提示，不影响调用。</p>
              <p><strong>模型分组：</strong>模型 ID 必须在你这个 Key 的分组里；可以直接用 Key 请求 <code>${baseUrl}/models</code> 查看可用列表。不在分组里会返回 403。</p>
              <p><strong>代理：</strong>如果本机开着系统代理（如 Clash <code>127.0.0.1:7890</code>），把本站域名加进 <code>NO_PROXY</code>（启动脚本里 <code>set NO_PROXY=...,你的域名</code>），否则请求可能被代理转发到其他实例，出现 <code>401 / 402</code> 等莫名报错。</p>
            </div>
          </details>

          <details className="upstream-advanced">
            <summary>Cursor 配置</summary>
            <div className="simple-tips">
              <ol>
                <li>打开 Cursor → Settings → Models</li>
                <li>OpenAI API Key 填平台创建的 <code>sk-</code> Key</li>
                <li>Override OpenAI Base URL 填 <code>{baseUrl}</code></li>
                <li>在 Models 里手动添加模型 ID，例如 <code>deepseek-flash</code></li>
              </ol>
            </div>
          </details>

          <details className="upstream-advanced">
            <summary>Cline / Roo Code 配置</summary>
            <div className="simple-tips">
              <ol>
                <li>API Provider 选 <strong>OpenAI Compatible</strong></li>
                <li>Base URL 填 <code>{baseUrl}</code></li>
                <li>API Key 填平台创建的 <code>sk-</code> Key</li>
                <li>Model ID 填 <code>deepseek-flash</code> 或模型广场里的其他 ID</li>
                <li>保存后先发一句「你好」测试</li>
              </ol>
            </div>
          </details>

          <details className="upstream-advanced">
            <summary>Continue 配置</summary>
            <div className="simple-tips">
              <p>在 Continue 配置文件 <code>config.yaml</code> 里添加：</p>
              <pre className="code-block">
{`name: ik API
version: 0.0.1
schema: v1
models:
  - name: deepseek-flash
    provider: openai
    model: deepseek-flash
    apiBase: "${baseUrl}"
    apiKey: "sk-你的Key"`}
              </pre>
            </div>
          </details>

          <details className="upstream-advanced">
            <summary>Chatbox / Cherry Studio / Open WebUI 配置</summary>
            <div className="simple-tips">
              <ul>
                <li>提供商类型选：OpenAI Compatible / OpenAI 兼容</li>
                <li>API 地址 / Base URL / API Host：<code>{baseUrl}</code></li>
                <li>API Key：平台创建的 <code>sk-</code> Key</li>
                <li>模型：点「获取模型」自动拉取，或手动填 <code>deepseek-flash</code></li>
              </ul>
            </div>
          </details>

          <details className="upstream-advanced">
            <summary>Python / Node / curl 示例</summary>
            <div className="simple-tips">
              <p>Python OpenAI SDK：</p>
              <pre className="code-block">
{`from openai import OpenAI

client = OpenAI(
    api_key="sk-你的Key",
    base_url="${baseUrl}",
)

resp = client.chat.completions.create(
    model="deepseek-flash",
    messages=[{"role": "user", "content": "你好"}],
)
print(resp.choices[0].message.content)`}
              </pre>
              <p>curl 测试：</p>
              <pre className="code-block">
{`curl ${baseUrl}/chat/completions \\
  -H "Authorization: Bearer sk-你的Key" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"deepseek-flash","messages":[{"role":"user","content":"你好"}]}'`}
              </pre>
            </div>
          </details>

          <div className="simple-tips" style={{ marginTop: 12 }}>
            <p><strong>Claude Code 说明：</strong>Claude Code 默认只认 Anthropic 原生协议，不能直接填这个 OpenAI 兼容地址。请优先使用 Codex、Cursor、Cline、Roo Code、Continue、Chatbox 等支持 OpenAI 兼容或 Responses 的客户端；如果必须用 Claude Code，需要额外安装协议转换器。</p>
            <p><strong>模型分组：</strong>创建 Key 时选了哪个分组，就只能用那个分组里的模型。选「全部分组」则都能用。模型 ID 要和模型广场完全一致。</p>
            <p><strong>常见报错：</strong>401 是 Key 错误；402 是余额不够；403 是 Key 分组不允许这个模型；404 是 Base URL 少写或多写了 <code>/v1</code>；502 是模型服务暂时不可用，稍后重试。</p>
            <p><strong>长任务反复重连：</strong>打开 Codex 的 <code>config.toml</code>，在 <code>[model_providers.ikapi]</code> 段里加 <code>stream_idle_timeout_ms = 900000</code> 和 <code>stream_max_retries = 10</code>，保存后完全退出并重新打开 Codex。</p>
          </div>

          <details className="upstream-advanced">
            <summary>通用软件填写位置速查</summary>
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Agent / 客户端</th>
                  <th>提供商类型</th>
                  <th>Base URL 填写位置</th>
                  <th>模型设置</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Chatbox / Cherry Studio / NextChat</td>
                  <td>OpenAI 或 OpenAI Compatible</td>
                  <td>API Host / Base URL 填 {baseUrl}</td>
                  <td>点击获取模型（/v1/models）或手动添加模型 ID</td>
                </tr>
                <tr>
                  <td>LobeChat / Open WebUI</td>
                  <td>OpenAI 兼容</td>
                  <td>API 地址填 {baseUrl}</td>
                  <td>自动拉取 /v1/models 或手动填模型 ID</td>
                </tr>
                <tr>
                  <td>Cursor</td>
                  <td>OpenAI API Key</td>
                  <td>Settings → Models → Override OpenAI Base URL 填 {baseUrl}</td>
                  <td>在 Models 中添加分组内的模型 ID</td>
                </tr>
                <tr>
                  <td>Cline / Roo Code / Continue</td>
                  <td>OpenAI Compatible</td>
                  <td>Base URL 填 {baseUrl}</td>
                  <td>填模型 ID；支持拉取列表时只显示 Key 分组内模型</td>
                </tr>
                <tr>
                  <td>Dify / n8n / LangChain / OpenAI SDK</td>
                  <td>OpenAI 兼容模型 / OpenAI API</td>
                  <td>base_url / API Base 填 {baseUrl}</td>
                  <td>model 填该 Key 分组内的模型 ID</td>
                </tr>
              </tbody>
            </table>
          </div>
          </details>
          <p style={{ marginTop: 14 }}>
            <strong>软件不支持怎么办？</strong>如果软件里只有 OpenAI、OpenAI Compatible、自定义 OpenAI
            接口这类选项，就可以用。Claude Code、Gemini CLI 这类只认自己原生接口的软件，不能直接填本平台地址；可以换成支持 OpenAI
            兼容的软件，或用协议转换工具。
          </p>
          <p>
            <strong>怎么确认 Key 能用？</strong>创建 Key 后，用下面这条命令能列出可用模型，就说明 Key
            和地址是对的：
          </p>
          <pre className="code-block">
{`curl ${baseUrl}/models \\
  -H "Authorization: Bearer sk-你的Key"`}
          </pre>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>为什么创建了 Key 还不能用？</h2>
            <p>最常见的原因是账户余额为 0，或者余额充值还没有确认到账。</p>
          </div>
        </div>
        <div className="tutorial-faq">
          <p>调用前请确认：</p>
          <ul>
            <li>钱包余额大于 0，且显示为人民币金额</li>
            <li>API Key 已经复制完整，没有多余空格</li>
            <li>API Base 使用的是 <code>{baseUrl}</code></li>
            <li>模型名在模型广场中存在，例如 <code>deepseek-flash</code></li>
          </ul>
          <div className="recharge-row">
            <button className="btn btn-primary btn-small" onClick={() => onNavigate('wallet')}>
              去钱包充值
            </button>
            <button className="btn btn-ghost btn-small" onClick={() => onNavigate('keys')}>
              创建 API Key
            </button>
            <button className="btn btn-ghost btn-small" onClick={() => onNavigate('playground')}>
              去 Playground 测试
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ModelsPage({
  models,
  groups,
  onNavigate,
}: {
  models: Model[];
  groups: ModelGroup[];
  onNavigate: (p: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [activeGroup, setActiveGroup] = useState('all');

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: models.length };
    for (const m of models) {
      const key = m.group_key || 'other';
      map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [models]);

  const visibleGroups = useMemo(() => {
    return groups.filter((g) => counts[g.key] > 0);
  }, [groups, counts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models.filter((m) => {
      if (activeGroup !== 'all' && (m.group_key || 'other') !== activeGroup) return false;
      if (!q) return true;
      return `${m.model} ${m.display_name} ${m.provider} ${m.description} ${m.group_name || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [models, query, activeGroup]);

  return (
    <div className="page-stack">
      <div className="page-head">
        <div>
          <div className="eyebrow">MODELS</div>
          <h1>模型广场</h1>
          <p>当前可用模型共 {models.length} 个。</p>
        </div>
        <button className="btn btn-primary" onClick={() => onNavigate('playground')}>
          去 Playground
        </button>
      </div>

      <div className="models-claim">本站保证全部满血模型，不掺水，欢迎测试</div>

      <div className="group-tabs">
        <button
          className={`group-tab ${activeGroup === 'all' ? 'active' : ''}`}
          onClick={() => setActiveGroup('all')}
        >
          全部分组 <span>{counts.all || 0}</span>
        </button>
        {visibleGroups.map((g) => (
          <button
            key={g.key}
            className={`group-tab ${activeGroup === g.key ? 'active' : ''}`}
            onClick={() => setActiveGroup(g.key)}
          >
            {g.name} <span>{counts[g.key] || 0}</span>
          </button>
        ))}
      </div>

      <div className="model-search">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索模型名称、ID、厂商或系列..."
        />
        <span className="muted small">匹配 {filtered.length} 个</span>
      </div>
      <div className="model-grid">
        {filtered.map((m) => (
          <div className="model-card" key={m.id}>
            <div className="model-card-head">
              <div className="model-logo">{m.provider.slice(0, 2).toUpperCase()}</div>
              <div className="model-card-tags">
                {m.display_multiplier != null && (
                  <span className="model-rate-badge" title="模型倍率">
                    <svg className="rate-bolt" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5Z" />
                    </svg>
                    <strong>{Number(m.display_multiplier).toFixed(1)}x</strong>
                  </span>
                )}
                <span className="badge badge-blue">{m.group_name || '其他模型'}</span>
              </div>
            </div>
            <h2>{m.display_name}</h2>
            <div className="model-id">{m.model}</div>
            <p className="muted">{m.description}</p>
            <div className="model-cache">
              缓存命中输入：{formatUnitPrice(m.sell_cache_hit_price ?? 0)} / 百万 tokens
            </div>
            <button className="btn btn-ghost btn-block" onClick={() => onNavigate('playground')}>
              使用该模型
            </button>
          </div>
        ))}
      </div>
      {filtered.length === 0 && (
        <div className="panel">
          <div className="muted">当前分组下没有匹配的模型，换个关键词或分组试试。</div>
        </div>
      )}
    </div>
  );
}

function KeysPage({
  models,
  groups,
  notify,
}: {
  models: Model[];
  groups: ModelGroup[];
  notify: (msg: string) => void;
}) {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [name, setName] = useState('default');
  const [quota, setQuota] = useState('0');
  const [modelGroup, setModelGroup] = useState('');
  const [newKey, setNewKey] = useState('');
  const [newKeyGroup, setNewKeyGroup] = useState('');
  const [busy, setBusy] = useState(false);
  const [baseCopied, setBaseCopied] = useState(false);
  const baseUrl = `${window.location.origin}/v1`;

  const groupCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of models) {
      const key = m.group_key || 'other';
      map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [models]);

  const groupLabel = (key?: string) => {
    if (!key) return '全部分组';
    return groups.find((g) => g.key === key)?.name || key;
  };

  const copyBase = async () => {
    try {
      await navigator.clipboard.writeText(baseUrl);
      setBaseCopied(true);
      window.setTimeout(() => setBaseCopied(false), 2000);
    } catch {
      notify('复制失败，请手动复制');
    }
  };

  const load = async () => {
    const data = await api<{ keys: KeyRow[] }>('/api/keys');
    setKeys(data.keys || []);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNewKey('');
    try {
      const data = await api<{ key: { key: string; model_group?: string } }>('/api/keys', {
        method: 'POST',
        body: JSON.stringify({
          name,
          quota: Math.round((Number(quota) || 0) * 100),
          models: '',
          modelGroup,
        }),
      });
      setNewKey(data.key.key);
      setNewKeyGroup(data.key.model_group || '');
      setName('default');
      setQuota('0');
      setModelGroup('');
      await load();
    } catch (err: any) {
      notify(err.message || '创建失败');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    try {
      await api(`/api/keys/${id}`, { method: 'DELETE' });
      await load();
      notify('API Key 已删除');
    } catch (err: any) {
      notify(err.message || '删除失败');
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(newKey);
      notify('已复制到剪贴板');
    } catch {
      notify('复制失败，请手动选择');
    }
  };

  return (
    <div className="page-stack">
      <div className="page-head">
        <div>
          <div className="eyebrow">API KEYS</div>
          <h1>API Key 管理</h1>
          <p>平台 Key 只展示一次，请妥善保存。Key 可用于调用 /v1 接口。</p>
        </div>
      </div>

      <div className="tutorial-api-box">
        <div>
          <strong>API Base URL</strong>
          <code>{baseUrl}</code>
        </div>
        <button className="btn btn-ghost btn-small" onClick={copyBase}>
          {baseCopied ? '已复制' : '复制地址'}
        </button>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>创建 API Key</h2>
            <p>额度填 0 表示不限额度，仍受账户余额限制。</p>
          </div>
        </div>
        <form className="key-form" onSubmit={create}>
          <label className="field">
            <span>名称</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：我的应用" />
          </label>
          <label className="field">
            <span>额度（元）</span>
            <input
              type="number"
              min={0}
              value={quota}
              onChange={(e) => setQuota(e.target.value)}
              placeholder="0 = 不限"
            />
          </label>
          <label className="field">
            <span>可用模型分组</span>
            <select value={modelGroup} onChange={(e) => setModelGroup(e.target.value)}>
              <option value="">全部分组（{models.length} 个模型）</option>
              {groups
                .filter((g) => (groupCounts[g.key] || 0) > 0)
                .map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.name}（{groupCounts[g.key]} 个模型）
                  </option>
                ))}
            </select>
          </label>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? '创建中...' : '创建 Key'}
          </button>
        </form>
        {newKey && (
          <div className="new-key-box">
            <div className="new-key-head">
              <strong>新 Key 已创建，仅显示一次</strong>
              <button className="btn btn-ghost btn-small" onClick={copy}>
                复制
              </button>
            </div>
            <code>{newKey}</code>
            <div className="muted small" style={{ marginTop: 8 }}>
              可用模型分组：{groupLabel(newKeyGroup)}
              {newKeyGroup
                ? '。该 Key 调用 /v1/models 与 /v1/chat/completions 时只能访问此分组内的模型。'
                : '。可访问模型中全部分组的模型。'}
            </div>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>已有 Key</h2>
            <p>共 {keys.length} 个</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>名称</th>
                <th>模型分组</th>
                <th>Key 前缀</th>
                <th>已用 / 额度</th>
                <th>创建时间</th>
                <th>最近使用</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {keys.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty-cell">
                    还没有 API Key
                  </td>
                </tr>
              )}
              {keys.map((k) => (
                <tr key={k.id}>
                  <td>{k.name}</td>
                  <td>
                    <span className={`badge ${k.model_group ? 'badge-blue' : ''}`}>
                      {groupLabel(k.model_group)}
                    </span>
                  </td>
                  <td>
                    <code>{k.key_prefix}...</code>
                  </td>
                  <td>
                    {formatCredits(k.used_quota)} / {k.quota > 0 ? formatCredits(k.quota) : '不限'}
                  </td>
                  <td>{formatTime(k.created_at)}</td>
                  <td>{formatTime(k.last_used_at)}</td>
                  <td>
                    <button className="btn btn-danger btn-small" onClick={() => remove(k.id)}>
                      删除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function PlaygroundPage({
  models,
  onRefresh,
}: {
  models: Model[];
  onRefresh: () => Promise<void>;
}) {
  const [model, setModel] = useState(models[0]?.model || 'deepseek-flash');
  const [prompt, setPrompt] = useState('用三句话介绍一下你自己。');
  const [answer, setAnswer] = useState('');
  const [meta, setMeta] = useState<any>(null);
  const [cost, setCost] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!models.some((m) => m.model === model) && models[0]) setModel(models[0].model);
  }, [models, model]);

  const send = async () => {
    if (!prompt.trim()) return;
    setBusy(true);
    setAnswer('');
    setMeta(null);
    setCost(null);
    setError('');
    try {
      const res = await fetch('/api/playground/chat', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          stream: false,
        }),
      });
      const text = await res.text();
      let data: any = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = { message: text };
      }
      if (!res.ok) throw new Error(data.message || `请求失败 (${res.status})`);
      const message = data.choices?.[0]?.message || {};
      const content = message.content || message.reasoning_content || JSON.stringify(data);
      setAnswer(content);
      setMeta(data.usage || null);
      setCost(res.headers.get('X-Platform-Cost-Credits'));
      await onRefresh();
    } catch (err: any) {
      setError(err.message || '调用失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="page-head">
        <div>
          <div className="eyebrow">PLAYGROUND</div>
          <h1>在线测试</h1>
          <p>选择任意可用模型，通过平台后端调用，结果和扣费会记录到你的账户。</p>
        </div>
      </div>

      <div className="panel chat-panel">
        <div className="chat-toolbar">
          <label className="field field-inline">
            <span>模型</span>
            <select value={model} onChange={(e) => setModel(e.target.value)}>
              {models.map((m) => (
                <option key={m.model} value={m.model}>
                  {m.display_name} ({m.model})
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary" disabled={busy} onClick={send}>
            {busy ? '生成中...' : '发送'}
          </button>
        </div>
        <textarea
          className="chat-input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="输入要发送的内容..."
          rows={5}
        />
        {error && <div className="form-error">{error}</div>}
        {answer && (
          <div className="chat-response">
            <div className="response-head">
              <strong>模型回复</strong>
              {meta && (
                <span className="muted small">
                  prompt {meta.prompt_tokens ?? '-'} / completion {meta.completion_tokens ?? '-'} / 扣费{' '}
                  {cost ? formatCredits(Number(cost)) : '-'}
                </span>
              )}
            </div>
            <div className="response-body">{answer}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function UsagePage() {
  const [logs, setLogs] = useState<UsageLog[]>([]);

  useEffect(() => {
    api<{ logs: UsageLog[] }>('/api/usage')
      .then((data) => setLogs(data.logs || []))
      .catch(() => {});
  }, []);

  return (
    <div className="page-stack">
      <div className="page-head">
        <div>
          <div className="eyebrow">USAGE</div>
          <h1>用量日志</h1>
          <p>记录每次模型调用的 token 与扣费。</p>
        </div>
      </div>
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>时间</th>
                <th>模型</th>
                <th>输入 Token</th>
                <th>输出 Token</th>
                <th>总 Token</th>
                <th>扣费</th>
                <th>模型成本</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty-cell">
                    暂无调用记录
                  </td>
                </tr>
              )}
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{formatTime(log.created_at)}</td>
                  <td>
                    <code>{log.model}</code>
                  </td>
                  <td>{log.prompt_tokens}</td>
                  <td>{log.completion_tokens}</td>
                  <td>{log.total_tokens}</td>
                  <td>{formatCredits(log.cost)}</td>
                  <td>{formatCredits(log.provider_cost)}</td>
                  <td>
                    <span className="badge badge-green">{log.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

type ChatMessage = {
  id: number;
  user_id: number;
  sender_role: string;
  sender_id: number;
  body: string;
  created_at: number;
};

type Conversation = {
  user_id: number;
  username: string;
  last_at: number;
  total: number;
  unread: number;
  last_body: string;
};

function MessagesPage({ me }: { me: Me }) {
  const isAdmin = me.user.role === 'admin';
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [activeUser, setActiveUser] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadUserThread = async () => {
    const data = await api<{ messages: ChatMessage[] }>('/api/messages');
    setMessages(data.messages || []);
  };
  const loadConversations = async () => {
    const data = await api<{ conversations: Conversation[] }>('/api/admin/messages');
    setConversations(data.conversations || []);
  };
  const loadUsers = async () => {
    const data = await api<{ users: any[] }>('/api/admin/users');
    setUsers((data.users || []).filter((u) => u.role !== 'admin'));
  };
  const loadAdminThread = async (userId: number) => {
    const data = await api<{ messages: ChatMessage[] }>(`/api/admin/messages/${userId}`);
    setMessages(data.messages || []);
  };

  useEffect(() => {
    const load = async () => {
      try {
        if (isAdmin) {
          await loadConversations();
          await loadUsers();
          if (activeUser) await loadAdminThread(activeUser);
        } else {
          await loadUserThread();
        }
      } catch (err: any) {
        setError(err.message || '加载消息失败');
      }
    };
    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, [isAdmin, activeUser]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setError('');
    try {
      if (isAdmin) {
        if (!activeUser) {
          setError('请先选择用户');
          return;
        }
        await api(`/api/admin/messages/${activeUser}`, {
          method: 'POST',
          body: JSON.stringify({ body }),
        });
        await loadAdminThread(activeUser);
        await loadConversations();
      } else {
        await api('/api/messages', { method: 'POST', body: JSON.stringify({ body }) });
        await loadUserThread();
      }
      setText('');
    } catch (err: any) {
      setError(err.message || '发送失败');
    } finally {
      setBusy(false);
    }
  };

  const convMap = new Map(conversations.map((c) => [c.user_id, c]));
  const adminUserList = users
    .map((u) => {
      const c = convMap.get(u.id);
      return {
        user_id: u.id,
        username: u.username,
        unread: c?.unread || 0,
        last_body: c?.last_body || '点击开始私信',
      };
    })
    .sort((a, b) => b.unread - a.unread || a.username.localeCompare(b.username));

  return (
    <div className="page-stack">
      <div className="page-head">
        <div>
          <div className="eyebrow">MESSAGES</div>
          <h1>消息</h1>
          <p>{isAdmin ? '选择用户，直接私信对方。' : '有问题可以直接联系管理员，管理员回复会显示在这里。'}</p>
        </div>
      </div>

      {error && <div className="panel muted">{error}</div>}

      <div className={`messages-layout ${isAdmin ? 'is-admin' : ''}`}>
        {isAdmin && (
          <div className="conversation-list">
            {adminUserList.length === 0 && <div className="muted small">还没有用户</div>}
            {adminUserList.map((c) => (
              <button
                key={c.user_id}
                className={`conversation-item ${activeUser === c.user_id ? 'active' : ''}`}
                onClick={() => setActiveUser(c.user_id)}
              >
                <div className="conversation-top">
                  <strong>{c.username}</strong>
                  {c.unread > 0 && <span className="unread-dot">{c.unread}</span>}
                </div>
                <div className="conversation-last">{c.last_body}</div>
              </button>
            ))}
          </div>
        )}

        <div className="message-thread panel">
          <div className="message-list">
            {messages.length === 0 && (
              <div className="muted small">
                {isAdmin ? '选择左侧用户开始私信' : '还没有消息，直接发一条给管理员。'}
              </div>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                className={`message-row ${m.sender_role === 'admin' ? 'from-admin' : 'from-user'}`}
              >
                <div className="message-bubble">
                  <div className="message-meta">
                    {m.sender_role === 'admin' ? '管理员' : '用户'} · {formatTime(m.created_at)}
                  </div>
                  <div className="message-body">{m.body}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="message-compose">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={isAdmin ? '给用户发消息...' : '给管理员留言...'}
              rows={3}
              maxLength={2000}
            />
            <button
              className="btn btn-primary"
              disabled={busy || !text.trim() || (isAdmin && !activeUser)}
              onClick={send}
            >
              {busy ? '发送中...' : '发送'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AdminPage({
  notify,
  onModelsChange,
  onNavigate,
}: {
  notify: (msg: string) => void;
  onModelsChange: () => Promise<void>;
  onNavigate: (page: string) => void;
}) {
  const [users, setUsers] = useState<any[]>([]);
  const USERS_PER_PAGE = 6;
  const [userPage, setUserPage] = useState(1);
  const [stats, setStats] = useState<any>(null);
  const [models, setModels] = useState<Model[]>([]);
  const [paymentOrders, setPaymentOrders] = useState<PaymentOrder[]>([]);
  const [processingId, setProcessingId] = useState<number | null>(null);
  const [adjust, setAdjust] = useState<Record<number, string>>({});

  const load = async () => {
    const [u, s, p] = await Promise.all([
      api<{ users: any[] }>('/api/admin/users'),
      api<{ stats: any; models: Model[] }>('/api/admin/stats'),
      api<{ orders: PaymentOrder[] }>('/api/admin/payment/orders'),
    ]);
    setUsers(u.users || []);
    setStats(s.stats);
    setModels(s.models || []);
    setPaymentOrders(p.orders || []);
  };

  const userTotalPages = Math.max(1, Math.ceil(users.length / USERS_PER_PAGE));
  const currentUserPage = Math.min(userPage, userTotalPages);
  const visibleUsers = users.slice(
    (currentUserPage - 1) * USERS_PER_PAGE,
    currentUserPage * USERS_PER_PAGE
  );

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const adjustBalance = async (userId: number) => {
    const amount = Number(adjust[userId]);
    if (!amount) return;
    try {
      await api(`/api/admin/users/${userId}/balance`, {
        method: 'POST',
        body: JSON.stringify({ amount: Math.round(amount * 100), note: '管理后台调整' }),
      });
      setAdjust((prev) => ({ ...prev, [userId]: '' }));
      await load();
      notify('余额已调整');
    } catch (err: any) {
      notify(err.message || '调整失败');
    }
  };

  const confirmOrder = async (id: number) => {
    setProcessingId(id);
    try {
      await api(`/api/admin/payment/orders/${id}/confirm`, { method: 'POST' });
      await load();
      notify(`订单 #${id} 已确认到账`);
    } catch (err: any) {
      notify(err.message || '确认失败');
    } finally {
      setProcessingId(null);
    }
  };

  const rejectOrder = async (id: number) => {
    setProcessingId(id);
    try {
      await api(`/api/admin/payment/orders/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: '管理员拒绝' }),
      });
      await load();
      notify(`订单 #${id} 已拒绝`);
    } catch (err: any) {
      notify(err.message || '拒绝失败');
    } finally {
      setProcessingId(null);
    }
  };

  const saveModel = async (m: Model, input: string, output: string, cacheHit: string) => {
    try {
      await api(`/api/admin/models/${m.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          input_price: Number(input),
          output_price: Number(output),
          cache_hit_price: Number(cacheHit),
          enabled: true,
        }),
      });
      await load();
      await onModelsChange();
      notify('模型价格已保存');
    } catch (err: any) {
      notify(err.message || '保存失败');
    }
  };

  return (
    <div className="page-stack">
      <div className="page-head">
        <div>
          <div className="eyebrow">ADMIN</div>
          <h1>管理后台</h1>
              <p>
                当前定价方案：最终售价 = 模型基础成本 ÷ 0.7（毛利率 30%）。
              </p>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>用户私信</h2>
            <p>私信用户，用户会在「消息」里收到并可以回复。</p>
          </div>
          <button className="btn btn-primary btn-small" onClick={() => onNavigate('messages')}>
            打开消息
          </button>
        </div>
      </div>

      {stats && (
        <div className="stat-grid">
          <StatCard label="用户数" value={String(stats.users)} hint="含管理员" />
          <StatCard label="平台内用户余额合计" value={formatCredits(stats.balance)} hint="平台钱包余额" />
          <StatCard label="总请求数" value={String(stats.requests)} hint="累计调用" />
          <StatCard label="总扣费" value={formatCredits(stats.cost)} hint="用户付费" />
          <StatCard label="模型成本" value={formatCredits(stats.providerCost ?? 0)} hint="渠道成本" />
          <StatCard
            label="平台收益"
            value={formatCredits(stats.profit ?? 0)}
            hint="总扣费 - 模型成本"
          />
        </div>
      )}

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>充值订单审核</h2>
            <p>用户扫码付款并提交凭证后，在这里确认到账或拒绝</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>订单号</th>
                <th>用户</th>
                <th>金额</th>
                <th>方式</th>
                <th>付款备注</th>
                <th>状态</th>
                <th>时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {paymentOrders.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty-cell">
                    暂无待处理订单
                  </td>
                </tr>
              )}
              {paymentOrders.map((o) => (
                <tr key={o.id}>
                  <td>#{o.id}</td>
                  <td>{o.username || o.user_id}</td>
                  <td>{o.pay_amount || o.amount} 元</td>
                  <td>{o.method === 'alipay' ? '支付宝' : '微信'}</td>
                  <td className="muted">{o.payer_note || '-'}</td>
                  <td>
                    <span className={`badge ${o.status === 'submitted' ? 'badge-blue' : 'badge'}`}>
                      {orderStatusText(o.status)}
                    </span>
                  </td>
                  <td>{formatTime(o.created_at)}</td>
                  <td>
                    <div className="inline-adjust">
                      <button
                        className="btn btn-primary btn-small"
                        disabled={processingId === o.id}
                        onClick={() => confirmOrder(o.id)}
                      >
                        {processingId === o.id ? '处理中...' : '确认到账'}
                      </button>
                      <button
                        className="btn btn-danger btn-small"
                        disabled={processingId === o.id}
                        onClick={() => rejectOrder(o.id)}
                      >
                        拒绝
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>用户列表</h2>
            <p>共 {users.length} 位用户，每页 {USERS_PER_PAGE} 条，可手动调整用户余额</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>用户名</th>
                <th>角色</th>
                <th>余额</th>
                <th>调整余额</th>
              </tr>
            </thead>
            <tbody>
              {visibleUsers.map((u) => (
                <tr key={u.id}>
                  <td>{u.id}</td>
                  <td>{u.username}</td>
                  <td>{u.role === 'admin' ? '管理员' : '普通用户'}</td>
                  <td>{formatCredits(u.balance || 0)}</td>
                  <td>
                    <div className="inline-adjust">
                      <input
                        type="number"
                        placeholder="金额（元），可负"
                        value={adjust[u.id] || ''}
                        onChange={(e) => setAdjust((prev) => ({ ...prev, [u.id]: e.target.value }))}
                      />
                      <button className="btn btn-ghost btn-small" onClick={() => adjustBalance(u.id)}>
                        调整
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pagination">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={currentUserPage <= 1}
            onClick={() => setUserPage(Math.max(1, currentUserPage - 1))}
          >
            上一页
          </button>
          <span className="pagination-info">
            第 {currentUserPage} / {userTotalPages} 页 · 共 {users.length} 位用户
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={currentUserPage >= userTotalPages}
            onClick={() => setUserPage(Math.min(userTotalPages, currentUserPage + 1))}
          >
            下一页
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>模型基础成本</h2>
            <p>单位：元 / 百万 tokens。这里填写模型基础成本，用户实际扣费 = 成本 ÷ 0.7（毛利率 30%）。</p>
          </div>
        </div>
        <div className="model-price-list">
          {models.map((m) => (
            <ModelPriceRow key={m.id} model={m} onSave={saveModel} />
          ))}
        </div>
      </div>
    </div>
  );
}

function ModelPriceRow({
  model,
  onSave,
}: {
  model: Model;
  onSave: (m: Model, input: string, output: string, cacheHit: string) => Promise<void>;
}) {
  const [input, setInput] = useState(String(model.input_price));
  const [output, setOutput] = useState(String(model.output_price));
  const [cacheHit, setCacheHit] = useState(String(model.cache_hit_price));
  useEffect(() => {
    setInput(String(model.input_price));
    setOutput(String(model.output_price));
    setCacheHit(String(model.cache_hit_price));
  }, [model.input_price, model.output_price, model.cache_hit_price]);
  return (
    <div className="model-price-row">
      <div>
        <strong>{model.display_name}</strong>
        <div className="muted small">{model.model}</div>
      </div>
      <label className="field field-inline">
        <span>输入</span>
        <input value={input} onChange={(e) => setInput(e.target.value)} />
      </label>
      <label className="field field-inline">
        <span>输出</span>
        <input value={output} onChange={(e) => setOutput(e.target.value)} />
      </label>
      <label className="field field-inline">
        <span>缓存命中</span>
        <input value={cacheHit} onChange={(e) => setCacheHit(e.target.value)} />
      </label>
      <button
        className="btn btn-ghost btn-small"
        onClick={() => onSave(model, input, output, cacheHit)}
      >
        保存
      </button>
    </div>
  );
}
