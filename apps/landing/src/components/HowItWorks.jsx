const steps = [
  {
    n: '1',
    title: 'Open SendAm on WhatsApp',
    desc: 'First-time users receive a welcome message with a Create wallet button.',
    command: 'Create wallet',
  },
  {
    n: '2',
    title: 'Choose an available wallet option',
    desc: 'Pick an asset and network from the options enabled for SendAm. Roqqu wallet setup asks for your first name, last name, and email.',
    command: 'Choose asset',
  },
  {
    n: '3',
    title: 'Complete setup and ask questions',
    desc: 'After the provider creates your address, use the secure link to set your payment PIN. Chat with SendAm’s AI for help. Deposits and transfers are not enabled for these networks yet.',
    command: 'Set your payment PIN',
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="bg-secondary/50 py-16 lg:py-24">
      <div className="container mx-auto px-4 sm:px-6">
        <div className="mx-auto mb-12 max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-dark sm:text-4xl">
            How it works
          </h2>
          <p className="mt-4 text-slate-600">
            Start in WhatsApp, follow the wallet setup prompts, and ask the SendAm assistant when you need help.
          </p>
        </div>

        <ol className="grid gap-6 md:grid-cols-3">
          {steps.map((s) => (
            <li
              key={s.n}
              className="relative rounded-2xl border border-slate-100 bg-white p-7 shadow-sm"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-primary font-bold text-white">
                {s.n}
              </div>
              <h3 className="mb-2 text-lg font-bold text-dark">{s.title}</h3>
              <p className="mb-4 text-sm leading-relaxed text-slate-600">{s.desc}</p>
              <span className="inline-block rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-emerald-300">
                {s.command}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
