import Link from 'next/link';

export const metadata = { title: 'Privacy Policy · Trip Ledger' };

export default function PrivacyPage() {
  return (
    <section className="card stack prose">
      <Link className="back" href="/">‹ Trip Ledger</Link>
      <h1>Privacy Policy</h1>
      <p className="hint">Last updated December 9, 2026</p>
      <p>Trip Ledger is a personal app for planning trips and splitting trip expenses with friends. This page explains what it stores, who can see it, and how to delete it. We follow the Philippine Data Privacy Act of 2012 (Republic Act No. 10173).</p>

      <h2>What we collect</h2>
      <ul>
        <li><b>Account details:</b> your email address and, if you sign in with Google, your name and email from your Google account. We use them only to sign you in.</li>
        <li><b>Trip data you enter:</b> trip names, countries and places, dates, the names of people you add, expenses, items on a bill, amounts, currencies, exchange rates, payments, the common fund, the plan, checklist, journal and budget.</li>
        <li><b>Flights:</b> airline, flight number, airports, terminals and times you add.</li>
        <li><b>Photos and files you upload:</b> trip cover photos, receipt photos, payment proof (such as a GCash or bank screenshot) and payment QR codes.</li>
        <li><b>Comments and activity:</b> comments on expenses and a short log of changes (for example, &ldquo;Ana added Dinner&rdquo;), so everyone on a trip can see what changed.</li>
        <li><b>Profile details you choose to add:</b> home city, nationality, your passport&apos;s issuing country and expiry date (for the expiry reminder; we don&apos;t keep your passport number, name or birthday), visas you hold (country, type and expiry), an emergency contact, and places you mark as visited. All of these are optional.</li>
        <li><b>Notifications:</b> if you turn on push notifications, your browser gives us a subscription address so we can send you alerts (for example, a new expense or a flight reminder). It doesn&apos;t include your phone number or contacts.</li>
        <li><b>Error reports:</b> if the app crashes or something fails, it sends a short report: the error message, the page, your browser and device type, and the app version. Reports don&apos;t include your trip data.</li>
      </ul>

      <h2>How it is used</h2>
      <p>Your data is used only to run the app for you: showing your trips, splitting costs, syncing between your devices and the people on your trips, sending the notifications you turned on, and fixing bugs. We don&apos;t sell it, share it with advertisers, or use it for tracking or profiling.</p>

      <h2>Who can see it</h2>
      <ul>
        <li><b>People on your trip</b> can see and edit that trip&apos;s details, expenses, payments, photos, receipts, comments and activity. Anyone with a trip&apos;s invite link can join it, so only share the link with people you trust. The trip owner can turn the link off and remove members.</li>
        <li><b>Your payment details</b> (bank or e-wallet, account name and number, and QR code), if you add them, are shown to the people on your trips so they can pay you back.</li>
        <li><b>Your profile, passport expiry, visas and emergency contact</b> are visible only to you. They are never shown to other users, even people on the same trip.</li>
        <li><b>Error reports</b> are readable only by the app owner. They aren&apos;t linked to your account, and email addresses and sign-in tokens are removed before they are saved.</li>
      </ul>

      <h2>Where it is stored and who processes it</h2>
      <ul>
        <li><b>Supabase</b> stores the database, sign-in and uploaded photos.</li>
        <li><b>Vercel</b> hosts the app.</li>
        <li><b>Google</b> handles sign-in with Google and delivers push notifications to Android and Chrome. <b>Apple</b> and <b>Mozilla</b> deliver them on their browsers.</li>
        <li><b>Open-Meteo</b> (weather), <b>OpenStreetMap Nominatim</b> (finding places on the map) and <b>ExchangeRate-API</b> (currency rates) receive only a place name, coordinates or a currency code, never your personal details.</li>
        <li>The flight <b>Status</b> and <b>History</b> links open Google or Flightradar24 in your browser with the flight number. Nothing is sent to them unless you tap a link.</li>
      </ul>
      <p>Some of these services store data outside the Philippines. A copy of your trips is also kept on your device so the app works offline. Receipt scanning reads the photo on your own device; the text isn&apos;t sent anywhere to be read.</p>

      <h2>How long we keep it</h2>
      <p>Trip data, photos and your profile are kept until you delete them or your account. Photos that no longer belong to anything (for example the receipt of a deleted expense, or the photos of a deleted trip or account) are removed automatically within about a day. Error reports are kept for up to 90 days. Notification subscriptions are removed when you turn notifications off or when they stop working. Encrypted backups of the database are made every night and kept for 14 days, so deleted data can remain in a backup for up to 14 days.</p>

      <h2>Your rights</h2>
      <p>Under the Data Privacy Act you can ask what data we hold about you, get a copy, correct it, object to its use, or have it deleted. You can see and correct most of it directly in the app, download a trip as a report, and download all your data in one file from Profile → Download my data. You can also complain to the National Privacy Commission (privacy.gov.ph).</p>

      <h2>Deleting your data</h2>
      <p>You can delete any expense, payment, photo or trip inside the app. To delete your account and all its data, go to <b>Profile → Delete my account</b>, or open <Link href="/delete-account">mytrip-ledger.vercel.app/delete-account</Link>. This removes your profile, passport expiry, notification subscriptions, the trips you created and their photos, and your place on trips others shared with you. If you can&apos;t sign in, email <a href="mailto:developer.kurei@gmail.com">developer.kurei@gmail.com</a> from the address you signed up with.</p>

      <h2>Contact</h2>
      <p>For questions about your data, requests under the Data Privacy Act, or to report a privacy or security problem, email the app owner, who handles data protection for Trip Ledger: <a href="mailto:developer.kurei@gmail.com">developer.kurei@gmail.com</a>. We aim to reply within 15 days.</p>

      <h2>Changes</h2>
      <p>If this policy changes, we&apos;ll update the date at the top of this page.</p>
    </section>
  );
}
