import { GuideShell, guideMetadata } from '@/components/GuideShell';
import { guide } from '@/lib/guides';

const g = guide('common-fund');
export const metadata = guideMetadata(g);

export default function Page() {
  return (
    <GuideShell g={g}>
      <p>A common fund, or ambagan, is money everyone chips in at the start and one person holds. It pays for the small shared things (tolls, tips, snacks, tricycles) so no one has to log twenty tiny expenses or keep asking for change.</p>

      <h2>When a common fund makes sense</h2>
      <ul>
        <li>Lots of small shared costs: road trips, island hopping, food crawls.</li>
        <li>Cash-heavy places where card payments aren&apos;t common.</li>
        <li>Groups that would rather settle once than track every ₱50.</li>
      </ul>
      <p>It works less well for big bookings (hotels, flights). Those are easier to record as normal expenses paid by whoever booked them.</p>

      <h2>How much to collect</h2>
      <p>Estimate the small daily costs and multiply by the days: for example ₱500 per person per day for food stops and transport on a 4-day trip is ₱2,000 each. Collect a bit less than you think you need. Topping up later is easier than refunding.</p>

      <h2>Who should hold it</h2>
      <p>Pick one person who is with the group most of the time and is comfortable carrying cash. Everyone should know who holds it. If the holder changes halfway (they go home early, for example), hand over the remaining cash and write down the amount.</p>

      <h2>Keep track of what it pays for</h2>
      <p>Each time the fund pays for something, record it as paid from the fund, with who it was for. Most things are for everyone, but if only three people took the boat, only those three should be charged. That&apos;s what keeps the fund fair for the people who skipped.</p>
      <p>Also record each contribution as a payment to the fund, including top-ups. At any point you should be able to say: money in, money spent, cash left.</p>

      <h2>At the end of the trip</h2>
      <p>The leftover belongs to everyone in proportion to what they put in minus what the fund spent on them. In practice it&apos;s simplest to fold the fund into the final settle-up: the holder counts as having received the contributions and paid the fund expenses. Then one set of transfers settles everything, fund included.</p>

      <h2>Tips</h2>
      <ul>
        <li>Count the cash with someone else at the end of each day. A two-minute check prevents a ₱1,000 mystery later.</li>
        <li>Keep receipts or take a photo of the bigger ones.</li>
        <li>Keep the fund separate from the holder&apos;s own money, even just a different envelope or wallet pocket.</li>
      </ul>
    </GuideShell>
  );
}
