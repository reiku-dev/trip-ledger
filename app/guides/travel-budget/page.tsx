import { GuideShell, guideMetadata } from '@/components/GuideShell';
import { guide } from '@/lib/guides';

const g = guide('travel-budget');
export const metadata = guideMetadata(g);

export default function Page() {
  return (
    <GuideShell g={g}>
      <p>A trip budget only helps if you can check it while you travel. The trick is to turn one big number into a daily allowance you can compare against each evening.</p>

      <h2>1. Start with the fixed costs</h2>
      <p>List what you already know: flights, the hotel or Airbnb, travel insurance, visas, pre-booked tours. These are usually paid before the trip and don&apos;t change.</p>

      <h2>2. Estimate the daily costs by category</h2>
      <p>For each day, estimate food, local transport, activities and shopping. A simple table works:</p>
      <table>
        <thead><tr><th>Category</th><th>Per person per day</th><th>× 5 days</th></tr></thead>
        <tbody>
          <tr><td>Food</td><td>₱1,500</td><td>₱7,500</td></tr>
          <tr><td>Transport</td><td>₱500</td><td>₱2,500</td></tr>
          <tr><td>Activities</td><td>₱1,000</td><td>₱5,000</td></tr>
          <tr><td>Shopping</td><td>₱600</td><td>₱3,000</td></tr>
          <tr><td><b>Total</b></td><td><b>₱3,600</b></td><td><b>₱18,000</b></td></tr>
        </tbody>
      </table>
      <p>Add 10–15% for the things you didn&apos;t think of: a surprise taxi, a pharmacy run, a forgotten charger.</p>

      <h2>3. Turn it into a daily allowance</h2>
      <p>Divide what&apos;s left after fixed costs by the number of days. That daily number is your check-in each night: under it, you have room; over it, tomorrow is a cheaper day.</p>

      <h2>4. Track as you go</h2>
      <ul>
        <li>Record each expense when you pay, in the currency you paid in.</li>
        <li>Each evening, compare the day&apos;s total with the allowance.</li>
        <li>Watch the categories, not just the total. If food is at 80% of its budget on day two, it&apos;s time for a convenience-store breakfast.</li>
      </ul>

      <h2>5. Adjust before you run out</h2>
      <p>If your daily average so far would take you over the total, recalculate: money left divided by days left. A smaller daily number now beats a big overshoot on the last day.</p>

      <h2>For groups</h2>
      <p>Agree on a group budget for shared costs (hotel, transport, group meals) and let each person budget their own shopping. Talk about it before the trip: a ₱2,000 dinner is fine for some and not for others, and it&apos;s easier to say so before you&apos;re at the restaurant.</p>
    </GuideShell>
  );
}
