import { Bot, ListChecks, Wallet, KeyRound, ShieldCheck, CircleDollarSign, List } from 'lucide-react';

const features = [
  {
    title: 'Create a wallet in chat',
    desc: 'Tap Create wallet, choose an available asset and network, then follow the prompts.',
    icon: Wallet,
  },
  {
    title: 'Complete secure setup',
    desc: 'Use the secure onboarding link to complete verification and set your payment PIN.',
    icon: ShieldCheck,
  },
  {
    title: 'See your wallet details',
    desc: 'Find your address and the wallet information for the asset and network you selected.',
    icon: KeyRound,
  },
  {
    title: 'Open the action menu',
    desc: 'After verification, send / in the WhatsApp chat to open clickable wallet actions, such as balance, funding, receive, and history.',
    icon: List,
  },
  {
    title: 'Ask SendAm for help',
    desc: 'Ask questions about your wallet or how to use SendAm in everyday language.',
    icon: Bot,
  },
  {
    title: 'Try preview funding',
    desc: 'Eligible preview wallets can claim a one-time $100-equivalent simulated balance. It is not real money.',
    icon: CircleDollarSign,
  },
];

export default function Features() {
  return (
    <section id="features" className="container mx-auto px-4 py-16 sm:px-6 lg:py-24">
      <div className="mx-auto mb-12 max-w-2xl text-center">
        <h2 className="text-3xl font-bold tracking-tight text-dark sm:text-4xl">
          Your wallet journey, in a few clear steps
        </h2>
        <p className="mt-4 text-slate-600">
          Create a wallet, complete secure setup, then use the WhatsApp menu to find the actions available to you.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(({ title, desc, icon: Icon }) => (
          <article key={title} className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm transition-shadow hover:shadow-md sm:p-7">
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-secondary text-primary">
              <Icon size={26} aria-hidden="true" />
            </div>
            <h3 className="mb-2 text-lg font-bold text-dark">{title}</h3>
            <p className="text-sm leading-relaxed text-slate-600">{desc}</p>
          </article>
        ))}
      </div>
      <p className="mx-auto mt-7 flex max-w-3xl items-start gap-2 text-sm leading-relaxed text-slate-500">
        <ListChecks size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        Wallet choices and available actions can vary by network. Follow the instructions shown in WhatsApp before using an address.
      </p>
    </section>
  );
}
