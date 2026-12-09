import { GuideShell, guideMetadata } from '@/components/GuideShell';
import { guide } from '@/lib/guides';
import { ETRAVEL, FORMS } from '@/lib/arrival';
import { countryName, flag } from '@/lib/countries';

const g = guide('arrival-forms');
export const metadata = guideMetadata(g);

export default function Page() {
  return (
    <GuideShell g={g}>
      <p>Many countries have replaced the paper arrival card with an online form you fill in a few days before you fly. They&apos;re free on the official government sites. If you&apos;re Filipino, you also fill in the Philippines&apos; eTravel when leaving and coming home.</p>

      <h2>Before leaving the Philippines: eTravel</h2>
      <p><a href={ETRAVEL.url} target="_blank" rel="noopener noreferrer">{ETRAVEL.name}</a>: {ETRAVEL.when}</p>

      <h2>Arrival forms by destination</h2>
      <ul className="form-list">
        {FORMS.map(f => (
          <li key={f.code}>
            <b>{flag(f.code)} {countryName(f.code)}</b>
            <a href={f.url} target="_blank" rel="noopener noreferrer">{f.name}</a>{f.optional && <small> (optional)</small>}
            <span>{f.when}</span>
          </li>
        ))}
      </ul>
      <p className="hint">Checked December 2026. Rules change: always confirm on the official site, and check your airline&apos;s and the embassy&apos;s latest advice before you fly.</p>

      <h2>Watch out for fake sites</h2>
      <p>Search results often show look-alike sites that charge a &ldquo;processing fee&rdquo; for a form that is free. Before you enter passport details:</p>
      <ul>
        <li>Use the links above, or check that the address ends in the country&apos;s government domain (for example <b>.gov.ph</b>, <b>.go.kr</b>, <b>.gov.sg</b>, <b>.go.th</b>).</li>
        <li>If a site asks you to pay for an arrival card that should be free, close it.</li>
        <li>Never send your passport photo to anyone through chat apps for a &ldquo;faster&rdquo; form.</li>
      </ul>

      <h2>Tips for groups</h2>
      <ul>
        <li>Each traveler fills in their own form, even children in some countries. Check the site&apos;s rules for minors.</li>
        <li>Fill them in together as soon as the window opens, so no one is doing it at the check-in counter.</li>
        <li>Screenshot the QR code or confirmation. Airport Wi-Fi isn&apos;t always reliable.</li>
        <li>Have your hotel address and return flight number ready: most forms ask for them.</li>
      </ul>
    </GuideShell>
  );
}
