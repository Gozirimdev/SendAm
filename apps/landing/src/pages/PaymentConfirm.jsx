import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE_URL } from '@/lib/links.js';

const getTokenFromFragment = () => new URLSearchParams(window.location.hash.slice(1)).get('token') || '';

const post = async (token, pin) => {
  const response = await fetch(`${API_BASE_URL}/api/payment-confirmation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(pin === undefined ? { token } : { token, pin }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.success) throw new Error(body.message || 'Could not confirm this payment.');
  return body;
};

export default function PaymentConfirm() {
  const [token] = useState(getTokenFromFragment);
  const [status, setStatus] = useState(token ? 'loading' : 'invalid');
  const [payment, setPayment] = useState(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    let active = true;
    post(token).then((result) => {
      if (!active) return;
      setPayment(result.data);
      setStatus('ready');
    }).catch((err) => {
      if (!active) return;
      setError(err.message);
      setStatus('invalid');
    });
    return () => { active = false; };
  }, [token]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!/^\d{4,6}$/.test(pin)) {
      setError('Enter the 4 to 6 digit PIN you set during SendAm verification.');
      return;
    }
    setStatus('submitting');
    try {
      const result = await post(token, pin);
      setError(result.message || 'Payment request completed.');
      setPin('');
      setStatus(result.data?.status === 'sent' ? 'done' : 'finished');
    } catch (err) {
      setError(err.message);
      setPin('');
      setStatus(err.message.toLowerCase().includes('try') || err.message.toLowerCase().includes('pin') ? 'ready' : 'invalid');
    }
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
      <form onSubmit={submit} className="w-full max-w-md rounded-xl border border-gray-100 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <img src="/logo-sent-mark.svg" alt="" className="h-9 w-9" />
          <div><p className="text-sm text-gray-500">SendAm secure confirmation</p><h1 className="text-2xl font-bold text-dark">Confirm payment</h1></div>
        </div>
        {status === 'loading' && <p className="text-gray-600">Checking your payment…</p>}
        {payment && status !== 'invalid' && (
          <div className="mb-6 rounded-lg bg-gray-50 p-4 text-sm text-gray-700">
            <p className="text-xl font-semibold text-dark">{payment.amount} {payment.asset}{payment.toAsset ? ` → ${payment.toAsset}` : ''}</p>
            <p className="mt-2 break-all">To: {payment.recipient}</p>
          </div>
        )}
        {status === 'ready' || status === 'submitting' ? (
          <>
            <label htmlFor="payment-pin" className="mb-1 block text-sm font-medium text-dark">Your SendAm payment PIN</label>
            <input id="payment-pin" type="password" inputMode="numeric" autoComplete="current-password" autoFocus value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))} maxLength={6} minLength={4}
              className="mb-2 w-full rounded-lg border border-gray-200 px-4 py-3 text-lg tracking-[0.4em] focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="••••" required />
            <p className="mb-5 text-xs text-gray-500">Use the same PIN you created during verification. Your PIN is not sent in the WhatsApp chat.</p>
            {error && <p role="alert" className="mb-4 text-sm text-red-600">{error}</p>}
            <button type="submit" disabled={status === 'submitting'} className="w-full rounded-lg bg-primary px-6 py-3 font-medium text-white transition-colors hover:bg-accent disabled:opacity-60">
              {status === 'submitting' ? 'Confirming…' : 'Confirm payment'}
            </button>
          </>
        ) : null}
        {(status === 'done' || status === 'finished') && <div role="status" className={`rounded-lg p-4 text-sm ${status === 'done' ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>{error}</div>}
        {status === 'invalid' && <p role="alert" className="text-sm text-red-600">{error || 'This payment link is invalid or has expired. Start again from WhatsApp.'}</p>}
        <p className="mt-6 text-center text-xs text-gray-400"><Link to="/" className="underline">SendAm</Link> · Secure payment approval</p>
      </form>
    </div>
  );
}
