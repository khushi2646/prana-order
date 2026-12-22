'use client';
import { useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Button, Input } from '@/components/kit';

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
    <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-6 py-10">
      <form onSubmit={handleSubmit} className="w-full max-w-[320px] pb-[8vh]">
        <div role="img" aria-label="Prana" className="logo-mark mx-auto h-7 [mask-position:center] [-webkit-mask-position:center]" />
        <h1 className="mt-8 text-center text-md font-semibold text-ink">Sign in to Prana Order</h1>
        <p className="mt-1 text-center text-sm text-ink-3">Enter the workshop password to continue.</p>

        <label htmlFor="password" className="sr-only">Password</label>
        <Input id="password" size="lg" className="mt-6" type={show ? 'text' : 'password'} value={password} onChange={e => { setPassword(e.target.value); if (error) setError(null); }}
          autoFocus required autoComplete="current-password" placeholder="Password" invalid={!!error} aria-describedby={error ? 'login-error' : undefined}
          suffix={<Button variant="ghost" size="xs" className="size-6 px-0" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button>} />
        <p id="login-error" role="alert" className="mt-2 min-h-5 text-sm text-danger">{error}</p>
        <Button type="submit" variant="primary" size="lg" block loading={loading} className="mt-1">Sign in</Button>
      </form>
    </main>
  );
}
