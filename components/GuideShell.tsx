// Layout for public guides (server component: readable without signing in, good for search engines).
import Link from 'next/link';
import { GUIDES, SITE, type Guide } from '@/lib/guides';

const date = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });

export function guideMetadata(g: Guide) {
  return {
    title: `${g.title} · Trip Ledger`,
    description: g.description,
    alternates: { canonical: `${SITE}/guides/${g.slug}` },
    openGraph: { title: g.title, description: g.description, url: `${SITE}/guides/${g.slug}`, type: 'article', siteName: 'Trip Ledger' },
  };
}

export function GuideShell({ g, children }: { g: Guide; children: React.ReactNode }) {
  const more = GUIDES.filter(x => x.slug !== g.slug).slice(0, 3);
  const ld = { '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.description, dateModified: g.updated,
    author: { '@type': 'Organization', name: 'Trip Ledger' }, mainEntityOfPage: `${SITE}/guides/${g.slug}` };
  return (
    <article className="card stack prose guide">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
      <nav className="guide-crumbs"><Link href="/guides">‹ All guides</Link></nav>
      <h1>{g.title}</h1>
      <p className="hint">Updated {date(g.updated)}</p>
      <p className="lede">{g.description}</p>
      {children}
      <aside className="guide-cta">
        <b>Do the math automatically</b>
        <p>Trip Ledger is a free app for splitting trip expenses with friends: who paid, who owes whom, common fund, installments, budgets and pesos at your own rate. Works offline.</p>
        <Link className="btn" href="/login">Try Trip Ledger, it’s free</Link>
      </aside>
      <h2>More guides</h2>
      <ul className="guide-more">
        {more.map(x => <li key={x.slug}><Link href={`/guides/${x.slug}`}>{x.emoji} {x.title}</Link></li>)}
      </ul>
      <p className="hint"><Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link></p>
    </article>
  );
}
