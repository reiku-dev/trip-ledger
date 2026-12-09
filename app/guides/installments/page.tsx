import { GuideShell, guideMetadata } from '@/components/GuideShell';
import { guide } from '@/lib/guides';

const g = guide('installments');
export const metadata = guideMetadata(g);

export default function Page() {
  return (
    <GuideShell g={g}>
      <p>It&apos;s common: one friend books the flights or the resort months ahead, often on a credit card or during a seat sale, and the others pay them back monthly. It&apos;s a kind favor, and it works best when the terms are written down from the start.</p>

      <h2>Agree on the terms before booking</h2>
      <ul>
        <li><b>The total and each person&apos;s share.</b> Example: ₱48,000 for a villa, four people, ₱12,000 each.</li>
        <li><b>How many payments.</b> Example: 4 monthly payments of ₱3,000.</li>
        <li><b>The due date.</b> A fixed day each month, like the 15th, right after payday.</li>
        <li><b>Where to send it.</b> The booker&apos;s GCash, Maya or bank account.</li>
        <li><b>What happens if someone backs out.</b> Non-refundable bookings are the usual cause of trouble. Decide upfront whether they still pay their share or find a replacement.</li>
      </ul>

      <h2>Keep a schedule</h2>
      <p>For each person, list the payments with their due dates and mark each one when it arrives. A shared schedule means the booker doesn&apos;t have to chase anyone, and everyone can see where they stand.</p>

      <h2>When there&apos;s more than one booking</h2>
      <p>If Ana booked the flights and Ben the resort, each runs their own schedule. Don&apos;t net them against each other mid-way unless everyone agrees; it gets confusing fast. Net everything once at the final settle-up.</p>

      <h2>Reminders, not awkward messages</h2>
      <p>A friendly reminder a day or two before the due date works better than a message after it&apos;s late. Automatic reminders take the awkwardness out entirely.</p>

      <h2>At the end</h2>
      <p>Once every payment is in, the booking is paid off and everyone&apos;s share is settled. If someone paid more or less than planned, settle the difference with the rest of the trip expenses.</p>
    </GuideShell>
  );
}
