import { useEffect, useState } from 'react';
import { resendConfirmationEmail, supabase } from '../lib/supabase';
import { PageShell } from '../components/Layout';
import { Button, Card, Icon, Input } from '../components/ui';
import { navigate } from '../router';

/**
 * MD-05: handle every confirmation-link shape Supabase can produce —
 * `token_hash`+`type` (custom email template), PKCE `code` (default
 * template), or a session already established by detectSessionInUrl —
 * instead of declaring valid links invalid. Tokens are stripped from the
 * URL once consumed, and a resend form replaces the old dead end.
 */
export function ConfirmEmail() {
  const [state, setState] = useState<'checking' | 'success' | 'error'>('checking');
  const [message, setMessage] = useState('Verifying your email address…');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const succeed = () => {
      if (!active) return;
      setState('success');
      setMessage('Your email is confirmed. Your MIMO DRAW account is ready.');
      window.setTimeout(() => navigate('/'), 1800);
    };
    const fail = () => {
      if (!active) return;
      setState('error');
      setMessage('This confirmation link is invalid or has expired. Request a new email below and try again.');
    };

    void (async () => {
      if (!supabase) return fail();
      const hashQuery = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
      const searchQuery = new URLSearchParams(window.location.search);
      const tokenHash = hashQuery.get('token_hash') ?? searchQuery.get('token_hash');
      const rawType = hashQuery.get('type') ?? searchQuery.get('type');
      const code = hashQuery.get('code') ?? searchQuery.get('code');
      const allowed = ['signup', 'email', 'email_change'] as const;
      const type = allowed.find((value) => value === rawType);
      const clearUrl = () => {
        try {
          window.history.replaceState(null, '', `${window.location.pathname}#/confirm`);
        } catch {
          /* history unavailable */
        }
      };
      try {
        if (tokenHash && type) {
          const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
          clearUrl();
          return error ? fail() : succeed();
        }
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          clearUrl();
          if (!error) return succeed();
        }
        const { data } = await supabase.auth.getSession();
        clearUrl();
        if (data.session) return succeed();
        return fail();
      } catch {
        clearUrl();
        return fail();
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const resend = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setResent(null);
    const result = await resendConfirmationEmail(email);
    setBusy(false);
    setResent(
      result.error
        ? result.error
        : 'Confirmation email sent. Check your inbox (and spam folder), then open the newest link.',
    );
  };

  return (
    <PageShell className="max-w-xl">
      <Card className="p-7 text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-line bg-ink-2 text-accent">
          <Icon name={state === 'checking' ? 'clock' : state === 'success' ? 'check' : 'alert'} size={24} />
        </div>
        <h1 className="font-display text-xl font-bold">
          {state === 'checking' ? 'Confirming your email' : state === 'success' ? 'Email confirmed' : 'Confirmation failed'}
        </h1>
        <p className="mt-2 text-sm text-muted">{message}</p>
        {state === 'error' && (
          <form onSubmit={resend} className="mx-auto mt-5 grid max-w-sm gap-3 text-start">
            <Input
              label="Email address"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
            />
            <Button type="submit" size="lg" className="w-full" icon="mail" disabled={busy}>
              {busy ? 'Sending…' : 'Resend confirmation email'}
            </Button>
            {resent && <p className="text-center text-[11px] text-muted">{resent}</p>}
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="rounded-xl border border-line px-4 py-2 text-sm font-semibold text-cream hover:border-accent/50"
            >
              Back to account
            </button>
          </form>
        )}
      </Card>
    </PageShell>
  );
}
