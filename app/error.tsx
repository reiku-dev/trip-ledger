'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { reportError } from '@/lib/errors';

/** Shown instead of a blank screen when a page crashes. The error is reported so it can be fixed. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportError(error, 'Page crashed'); }, [error]);
  return (
    <div className="emptybox" role="alert" style={{ marginTop: 40 }}>
      <b>Something went wrong on this page</b>
      <span>Your trips are safe. The problem has been reported. Try again, or go back to your trips.</span>
      <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
        <button type="button" className="btn mango" onClick={() => reset()}>Try again</button>
        <Link className="btn ghost" href="/">My trips</Link>
      </div>
    </div>
  );
}
