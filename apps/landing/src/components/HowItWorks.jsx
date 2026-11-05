import { ArrowRight, MessageCircle } from 'lucide-react';
import { whatsappUrl } from '@/lib/links.js';

const steps = [
  {
    n: '1',
    title: 'Start a WhatsApp chat',
    desc: 'Tap the button below. SendAm welcomes you and shows a Create wallet button to begin.',
    command: 'Tap “Create wallet”',
  },
  {
    n: '2',
    title: 'Choose your wallet',
    desc: 'Select an asset and network from the options shown in chat. Enter your email, first name, and last name when asked.',
    command: 'Email | First name | Last name',
  },
  {
    n: '3',
    title: 'Finish secure setup',
    desc: 'Open the secure link to complete verification and set your payment PIN. Then return to WhatsApp to see your wallet details and available actions.',
    command: 'Complete verification + PIN',
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="bg-secondary/50 py-16 lg:py-24">
      <div className="container mx-auto px-4 sm:px-6">
        <div className="mx-auto mb-12 max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-dark sm:text-4xl">How it works</h2>
          <p className="mt-4 text-slate-600">
            No complicated instructions. SendAm guides you from the first message through wallet setup.
          </p>
        </div>

        <ol className="grid gap-6 md:grid-cols-3">
          {steps.map((step) => (
            <li key={step.n} className="rounded-2xl border border-slate-100 bg-white p-7 shadow-sm">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-primary font-bold text-white">
                {step.n}
              </div>
              <h3 className="mb-2 text-lg font-bold text-dark">{step.title}</h3>
              <p className="mb-4 text-sm leading-relaxed text-slate-600">{step.desc}</p>
              <span className="inline-block rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-emerald-300">
                {step.command}
              </span>
            </li>
          ))}
        </ol>

        <div className="mt-10 text-center">
          <a
            href={whatsappUrl('create wallet')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 font-semibold text-white transition-colors hover:bg-whatsapp focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <MessageCircle size={18} aria-hidden="true" /> Start in WhatsApp <ArrowRight size={17} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
