import Link from 'next/link';

export const metadata = { title: 'Privacy Policy · Trip Ledger' };

export default function PrivacyPage() {
  return (
    <section className="card stack prose">
      <Link className="back" href="/">‹ Trip Ledger</Link>
      <h1>Privacy Policy</h1>
      <p className="hint">Last updated December 4, 2026</p>
      <p>Trip Ledger is a personal app for splitting trip expenses. This page explains what it stores and why.</p>
      <h2>What we collect</h2>
      <ul>
        <li><b>Account details:</b> your email address and, if you sign in with Google, your name and email from your Google account. We use them only to sign you in.</li>
        <li><b>Trip data you enter:</b> trip names, destinations, dates, the names of people you add, expenses, amounts, exchange rates and payments.</li>
        <li><b>Profile details you choose to add:</b> home city, nationality, passport details (name, number, issue and expiry dates), visas, an emergency contact, and places you mark as visited.</li>
      </ul>
      <h2>How it is used</h2>
      <p>Your data is used only to run the app for you: showing your trips, splitting costs and syncing between your devices. We don&apos;t sell it, share it with advertisers, or use it for tracking.</p>
      <h2>Where it is stored</h2>
      <p>Data is stored with Supabase (database and sign-in) and the app is hosted on Vercel. A copy of your trips is also kept on your device so the app works offline. Each account can only see its own trips and profile; passport details are never shown to other users.</p>
      <h2>Deleting your data</h2>
      <p>You can delete any trip inside the app. To delete your account and all its data, go to <b>Profile → Delete my account</b>, or open <Link href="/delete-account">mytrip-ledger.vercel.app/delete-account</Link>. This removes your profile, passport details, the trips you created, and your place on trips others shared with you. If you can&apos;t sign in, contact the app owner using the support email shown on Google&apos;s sign-in screen.</p>
    </section>
  );
}
