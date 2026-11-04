import { Bot, ListChecks, Wallet, KeyRound, ShieldCheck, CircleHelp } from 'lucide-react';

const features = [
  {
    title: 'Conversational AI in WhatsApp',
    desc: 'Ask questions in your own words and get a short, helpful reply in the chat.',
    icon: Bot,
  },
  {
    title: 'Guided wallet setup',
    desc: 'New users get a welcome and a Create wallet button to begin setup.',
    icon: ListChecks,
  },
  {
    title: 'Choose an available network',
    desc: 'See the asset and network options currently enabled for SendAm.',
    icon: Wallet,
  },
  {
    title: 'Wallet address creation',
    desc: 'SendAm requests an address from the selected wallet provider after required details are provided.',
    icon: KeyRound,
  },
  {
    title: 'Secure PIN setup',
    desc: 'After address creation, continue to the secure setup link to set your payment PIN.',
    icon: ShieldCheck,
  },
  {
    title: 'Clear transfer status',
    desc: 'SendAm tells you when deposits or transfers are unavailable. Do not send funds until the selected network is enabled.',
    icon: CircleHelp,
  },
];

export default function Features() {
  return (
    <section id="features" className="container mx-auto px-4 py-16 sm:px-6 lg:py-24">
      <div className="mx-auto mb-12 max-w-2xl text-center">
        <h2 className="text-3xl font-bold tracking-tight text-dark sm:text-4xl">
          Start with a wallet, then chat with SendAm
        </h2>
        <p className="mt-4 text-slate-600">
          SendAm welcomes new users, guides wallet setup, and answers questions in WhatsApp. Wallet choices depend on which providers and networks are enabled.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => {
          const Icon = f.icon;
          return (
            <div
              key={f.title}
              className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm transition-shadow hover:shadow-md sm:p-7"
            >
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-secondary text-primary">
                <Icon size={26} aria-hidden="true" />
              </div>
              <h3 className="mb-2 text-lg font-bold text-dark">{f.title}</h3>
              <p className="text-sm leading-relaxed text-slate-600">{f.desc}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
