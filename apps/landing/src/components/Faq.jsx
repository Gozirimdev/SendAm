import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

const faqs = [
  {
    q: 'What happens when I message SendAm for the first time?',
    a: 'SendAm replies with a welcome message and a Create wallet button. You can start wallet setup from there, or send another message to ask the conversational assistant a question.',
  },
  {
    q: 'Which assets and networks can I choose?',
    a: 'The wallet menu shows the options currently enabled for SendAm. Roqqu options depend on the networks available to the configured Roqqu account. Only use an asset on its matching network.',
  },
  {
    q: 'Can I deposit or transfer funds after creating an address?',
    a: 'Deposits and transfers are not enabled for these wallet networks yet. SendAm warns you not to send funds to the address until those features are enabled.',
  },
  {
    q: 'What details does Roqqu wallet setup need?',
    a: 'For a Roqqu wallet, SendAm asks for your first name, last name, and email, then requests an address for the selected network. These details are sent to Roqqu for address creation.',
  },
  {
    q: 'What can the conversational AI help with?',
    a: 'You can ask questions in everyday language. The assistant explains SendAm and guides you through available setup steps. It does not mean payments or deposits are enabled.',
  },
];

function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-slate-100">
      <h3>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex w-full items-center justify-between gap-4 py-5 text-left text-base font-semibold text-dark transition-colors hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {q}
          <ChevronDown
            size={20}
            aria-hidden="true"
            className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h3>
      {open && (
        <p className="pb-5 text-sm leading-relaxed text-slate-600">{a}</p>
      )}
    </div>
  );
}

export default function Faq() {
  return (
    <section id="faq" className="container mx-auto px-4 py-16 sm:px-6 lg:py-24">
      <div className="mx-auto max-w-3xl">
        <div className="mb-10 text-center">
          <h2 className="text-3xl font-bold tracking-tight text-dark sm:text-4xl">
            Frequently asked questions
          </h2>
        </div>
        <div>
          {faqs.map((f) => (
            <FaqItem key={f.q} {...f} />
          ))}
        </div>
      </div>
    </section>
  );
}
