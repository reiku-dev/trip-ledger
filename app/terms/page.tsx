import Link from 'next/link';

export const metadata = { title: 'Terms of Service · Trip Ledger' };

export default function TermsPage() {
  return (
    <section className="card stack prose">
      <Link className="back" href="/">‹ Trip Ledger</Link>
      <h1>Terms of Service</h1>
      <p className="hint">Last updated December 4, 2026</p>
      <p>Trip Ledger is a free personal tool for splitting trip expenses among friends. By using it you agree to these terms.</p>
      <h2>Use of the app</h2>
      <p>Use the app for keeping track of your own trip expenses. Keep your sign-in details private; you are responsible for activity on your account.</p>
      <h2>Amounts and exchange rates</h2>
      <p>Totals, splits and currency conversions are calculated from the amounts and rates you enter. Default exchange rates are approximate. Check important amounts yourself before paying or asking for payment.</p>
      <h2>No warranty</h2>
      <p>The app is provided as is, without guarantees of availability or accuracy. Keep a backup of important trips using &quot;Copy backup data&quot;.</p>
      <h2>Changes</h2>
      <p>These terms may be updated. Continuing to use the app means you accept the current version.</p>
      <h2>Contact</h2>
      <p>Questions or problems: <a href="mailto:developer.kurei@gmail.com">developer.kurei@gmail.com</a>.</p>
      <h2>Credits</h2>
      <ul>
        <li>Weather and place search: <a href="https://open-meteo.com">Open-Meteo.com</a>, data licensed under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</li>
        <li>Place search: <a href="https://nominatim.org">Nominatim</a>, map data <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> (ODbL).</li>
        <li>Exchange rates: <a href="https://www.exchangerate-api.com">Rates By Exchange Rate API</a>.</li>
        <li>Country flags on Windows: <a href="https://github.com/jdecked/twemoji">Twemoji</a> artwork, licensed under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</li>
        <li>Visa and entry information is a guide only. Always confirm with the embassy, the official sites linked in the app, or your airline.</li>
      </ul>
    </section>
  );
}
