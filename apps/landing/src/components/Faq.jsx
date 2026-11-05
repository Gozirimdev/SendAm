import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

const faqs = [
  {
    q: 'How do I get started?',
    a: 'Tap Get started on WhatsApp, then tap Create wallet. Choose one of the assets and networks shown and follow the prompts in the chat.',
  },
  {
    q: 'What details do I need to create a wallet?',
    a: 'Wallet setup asks for your email, first name, and last name. You will then receive a secure link to complete verification and set your payment PIN.',
  },
  {
    q: 'How do I see the actions available to me?',
    a: 'After completing secure setup, send / in the WhatsApp chat. SendAm will show a clickable menu of the actions currently available for your wallet.',
  },
  {
    q: 'Are the wallet address and balance real?',
    a: 'This website describes the SendAm preview. Preview addresses and balances are simulated; they cannot receive real crypto, and no real money moves. Follow the status and instructions shown in WhatsApp for your selected wallet.',
  },
  {
    q: 'What does the $100 funding mean?',
    a: 'Eligible preview wallets can claim a one-time $100-equivalent simulated balance, converted into the selected asset for demonstration. It is not cash or cryptocurrency and cannot be withdrawn or sent outside the SendAm preview.',
  },
  {
    q: 'Which assets and networks can I choose?',
    a: 'The wallet picker in WhatsApp shows the options currently available to you. Only use an asset on its matching network, and follow the instructions shown for that wallet.',
  },
];

function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-slate-100">
      <h3>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex w-full items-center justify-between gap-4 py-5 text-left text-base font-semibold text-dark transition-colors hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {q}
          <ChevronDown size={20} aria-hidden="true" className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      {open && <p className="pb-5 text-sm leading-relaxed text-slate-600">{a}</p>}
    </div>
  );
}

export default function Faq() {
  return (
    <section id="faq" className="container mx-auto px-4 py-16 sm:px-6 lg:py-24">
      <div className="mx-auto max-w-3xl">
        <div className="mb-10 text-center">
          <h2 className="text-3xl font-bold tracking-tight text-dark sm:text-4xl">Frequently asked questions</h2>
        </div>
        <div>{faqs.map((item) => <FaqItem key={item.q} {...item} />)}</div>
      </div>
    </section>
  );
}
