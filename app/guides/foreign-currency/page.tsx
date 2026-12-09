import { GuideShell, guideMetadata } from '@/components/GuideShell';
import { guide } from '@/lib/guides';

const g = guide('foreign-currency');
export const metadata = guideMetadata(g);

export default function Page() {
  return (
    <GuideShell g={g}>
      <p>On a trip abroad you pay in yen, won or baht, but you settle up in pesos. Mixing the two without a plan is how a group ends up arguing over ₱300 of &ldquo;exchange rate difference&rdquo;.</p>

      <h2>Record in the currency you paid</h2>
      <p>Write down ¥3,600 for ramen, not your guess of the peso amount. The receipt is in yen, and you can always convert later. Converting on the spot with a different rate each time is where errors creep in.</p>

      <h2>Agree on one rate for the trip</h2>
      <p>Pick one exchange rate and use it for every conversion. Good choices:</p>
      <ul>
        <li>The rate you actually got when you exchanged cash before the trip (or the average, if several people exchanged).</li>
        <li>The reference rate on the first day of the trip.</li>
      </ul>
      <p>The exact choice matters less than everyone using the same one. Changing it after people have paid back is what causes trouble.</p>

      <h2>Card payments</h2>
      <p>Banks and cards convert at their own rate and may add a foreign transaction fee. If someone paid a big bill by card, they can ask to be paid back at the peso amount on their statement instead of the trip rate. Agree on that per expense, and write down which one you used.</p>

      <h2>Rounding</h2>
      <p>Keep amounts exact until the end and round only the final transfers. Rounding every small expense to the nearest peso can drift by hundreds over a long trip.</p>

      <h2>Trips to more than one country</h2>
      <p>Japan then Korea? Keep one rate per currency, and record each expense in the currency you paid in. Everything converts to pesos at settle-up.</p>

      <h2>Quick checklist</h2>
      <ul>
        <li>One agreed rate per currency, written down.</li>
        <li>Every expense in its original currency.</li>
        <li>Card payments: decide trip rate or statement amount.</li>
        <li>Round only the final transfers.</li>
      </ul>
    </GuideShell>
  );
}
