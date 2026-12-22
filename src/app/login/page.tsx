'use client';
import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { Button, Input } from '@/components/ui';

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null); setLoading(true);
    try {
      const res = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      if (!res.ok) { setError(((await res.json().catch(() => ({}))) as { message?: string }).message ?? 'Incorrect password'); setLoading(false); return; }
      const next = new URLSearchParams(window.location.search).get('next');
      window.location.href = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
    } catch { setError('Could not reach the server. Check your connection and try again.'); setLoading(false); }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-12 lg:flex">
        <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full bg-brand/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-52 -left-24 h-[420px] w-[420px] rounded-full bg-gold/15 blur-3xl" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/prana_logo.png" alt="Prana" className="relative h-8 w-auto self-start" />
        <div className="relative">
          <p className="font-display text-[44px] leading-[1.1] text-white">Every order, every stone,<br />in one place.</p>
          <p className="mt-4 max-w-md text-md text-white/50">Orders, the design catalogue and diamond stock for the Prana workshop.</p>
        </div>
        <p className="relative text-xs text-white/30">Prana Order</p>
      </div>
      <div className="flex items-center justify-center bg-canvas px-6 py-12">
        <form onSubmit={handleSubmit} className="w-full max-w-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/prana_logo_dark.png" alt="Prana" className="mb-10 h-8 w-auto lg:hidden dark:hidden" />
          <h1 className="font-display text-[32px] leading-tight text-ink">Welcome back</h1>
          <p className="mt-1 text-base text-ink-3">Enter the workshop password to continue.</p>
          <div className="mt-7">
            <label htmlFor="password" className="label">Password</label>
            <Input id="password" size="lg" type={show ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} autoFocus required autoComplete="current-password"
              invalid={!!error} prefix={<Lock />}
              suffix={<button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="flex h-6 w-6 items-center justify-center text-ink-3 hover:text-ink">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>} />
            {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
          </div>
          <Button type="submit" variant="primary" size="lg" block loading={loading} className="mt-5">Sign in</Button>
        </form>
      </div>
    </div>
  );
}
