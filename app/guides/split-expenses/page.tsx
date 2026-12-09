import { GuideShell, guideMetadata } from '@/components/GuideShell';
import { guide } from '@/lib/guides';

const g = guide('split-expenses');
export const metadata = guideMetadata(g);

export default function Page() {
  return (
    <GuideShell g={g}>
      <p>Most money fights on group trips aren&apos;t about the amount. They&apos;re about not knowing who paid what, or a split that felt unfair. The fix is simple: write every expense down when it happens, agree on how each one is split, and settle once at the end.</p>

      <h2>Record it when it happens</h2>
      <p>Each expense needs four things: what it was for, how much (in the currency you paid in), who paid, and who it&apos;s for. Do it right after paying. Waiting until the last night means guessing, and guessing is where arguments start.</p>

      <h2>Pick the right split for each expense</h2>
      <h3>1. Equal split</h3>
      <p>The default for shared things: the hotel, the van, the boat tour. ₱6,000 for four people is ₱1,500 each. When it doesn&apos;t divide evenly, someone carries the extra centavo; good apps spread those so no one always pays the rounding.</p>
      <h3>2. Only the people who joined</h3>
      <p>If two of you skipped the island hopping, don&apos;t split it five ways. Split it between the three who went. This one rule removes most &ldquo;why am I paying for that?&rdquo; moments.</p>
      <h3>3. Exact amounts</h3>
      <p>For a restaurant bill where each person ordered their own: Ana ₱420, Ben ₱380, Carlo ₱510. The amounts should add up to the total; anything left over (service charge, shared rice) can be split equally on top.</p>
      <h3>4. Shares</h3>
      <p>When some people should pay more for a reason everyone agrees on: a family of three and a solo traveler sharing a villa might split it 3 shares to 1. A ₱12,000 villa becomes ₱9,000 and ₱3,000.</p>
      <h3>5. Percentages</h3>
      <p>Useful for business trips or when one couple agreed to cover more: 40% / 30% / 30%. Make sure it adds up to 100%.</p>
      <h3>6. Itemized bills</h3>
      <p>For a long receipt, assign each item to who had it and split shared items (the pitcher, the platter) between those who shared. Tax and service are then split in proportion.</p>

      <h2>When more than one person paid</h2>
      <p>Sometimes the card limit runs out and two people pay one bill: Ana ₱5,000 and Ben ₱3,000 for an ₱8,000 dinner for four. Record both payers. Each person&apos;s share is still ₱2,000, so Ana is ahead by ₱3,000, Ben by ₱1,000, and the other two owe ₱2,000 each.</p>

      <h2>Settle with the fewest transfers</h2>
      <p>At the end, don&apos;t pay back expense by expense. Add up, for each person, what they paid minus their share. Positive means the group owes them; negative means they owe. Then match the biggest debtor with the biggest creditor, and repeat.</p>
      <p>Example for four friends: Ana is +₱4,500, Ben +₱500, Carlo −₱2,000, Dina −₱3,000. Dina pays Ana ₱3,000, Carlo pays Ana ₱1,500 and Ben ₱500. Three transfers instead of a dozen, and everyone ends at zero.</p>

      <h2>Make paying back easy</h2>
      <ul>
        <li>Share your GCash, Maya or bank details with the people who owe you, so no one has to ask.</li>
        <li>When you send money, record it as a payment, with the reference number. The person receiving it confirms when it arrives.</li>
        <li>Settle within a week of getting home, while everyone still remembers the trip.</li>
      </ul>

      <h2>Common questions</h2>
      <h3>What about tips and service charges?</h3>
      <p>Treat them like the rest of the bill: split them the same way as the food they came with.</p>
      <h3>Someone joined the trip halfway. What now?</h3>
      <p>Split each expense only between the people who were there that day. Costs from before they arrived aren&apos;t theirs.</p>
      <h3>Do we round to the nearest peso?</h3>
      <p>Round only when you transfer money. Keep the records exact, or small differences add up over a long trip.</p>
    </GuideShell>
  );
}
