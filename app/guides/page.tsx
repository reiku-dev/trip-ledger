import Link from 'next/link';
import { GUIDES, SITE } from '@/lib/guides';

export const metadata = {
  title: 'Travel money guides · Trip Ledger',
  description: 'Practical guides for group trips: splitting expenses, common funds, budgets, installments, foreign currency and the online arrival forms to fill in before you fly.',
  alternates: { canonical: `${SITE}/guides` },
};

export default function GuidesIndex() {
  return (
    <section className="stack prose guide">
      <Link className="back" href="/">‹ Trip Ledger</Link>
      <h1>Guides for group trips</h1>
      <p className="lede">Short, practical guides for traveling with friends and family: how to split costs fairly, keep a common fund, stay on budget and get your travel forms done.</p>
      <div className="guide-list">
        {GUIDES.map(g => (
          <Link key={g.slug} href={`/guides/${g.slug}`} className="card guide-card">
            <span className="guide-emoji" aria-hidden="true">{g.emoji}</span>
            <span><b>{g.title}</b><small>{g.description}</small></span>
          </Link>
        ))}
      </div>
      <aside className="guide-cta">
        <b>Trip Ledger</b>
        <p>A free app that splits trip expenses for you: who paid, who owes whom, and the fewest transfers to settle up.</p>
        <Link className="btn" href="/login">Start a trip</Link>
      </aside>
    </section>
  );
}
