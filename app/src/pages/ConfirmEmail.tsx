import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { PageShell } from '../components/Layout';
import { Card, Icon } from '../components/ui';
import { navigate } from '../router';

export function ConfirmEmail() {
  const [state, setState] = useState<'checking' | 'success' | 'error'>('checking');
  const [message, setMessage] = useState('Verifying your email address…');

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
    const token_hash = query.get('token_hash');
    const rawType = query.get('type');
    const allowed = ['signup', 'email', 'email_change'] as const;
    const type = allowed.find((value) => value === rawType);

    if (!supabase || !token_hash || !type) {
      setState('error');
      setMessage('This confirmation link is invalid or has expired. Request a new email and try again.');
      return;
    }

    void supabase.auth.verifyOtp({ token_hash, type }).then(({ error }) => {
      if (!active) return;
      if (error) {
        setState('error');
        setMessage('This confirmation link is invalid or has expired. Request a new email and try again.');
        return;
      }
      setState('success');
      setMessage('Your email is confirmed. Your MIMO DRAW account is ready.');
      window.setTimeout(() => navigate('/settings'), 1800);
    });

    return () => { active = false; };
  }, []);

  return (
    <PageShell className="max-w-xl">
      <Card className="p-7 text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-line bg-ink-2 text-accent">
          <Icon name={state === 'checking' ? 'loader' : state === 'success' ? 'check' : 'alert'} size={24} />
        </div>
        <h1 className="font-display text-xl font-bold">
          {state === 'checking' ? 'Confirming your email' : state === 'success' ? 'Email confirmed' : 'Confirmation failed'}
        </h1>
        <p className="mt-2 text-sm text-muted">{message}</p>
        {state === 'error' && (
          <button onClick={() => navigate('/settings')} className="mt-5 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-cream hover:border-accent/50">
            Back to account
          </button>
        )}
      </Card>
    </PageShell>
  );
}
