import { MessageCircle, ArrowDown, ShieldCheck, Bot, Smartphone, CirclePlay } from 'lucide-react';
import ChatMockup from './ChatMockup.jsx';
import { whatsappUrl } from '@/lib/links.js';

export default function Hero() {
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-secondary/60 to-white">
      <div className="container mx-auto grid items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:gap-8 lg:py-12">
        <div className="animate-fade-up text-center lg:text-left">

          <p className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
            <CirclePlay size={16} aria-hidden="true" /> A simpler way to get started with crypto
          </p>

          <h1 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight text-dark sm:text-5xl lg:text-6xl">
            Crypto moves.<br />People shouldn’t have to.
          </h1>

          <p className="mx-auto mt-5 max-w-xl text-base text-slate-600 sm:text-lg lg:mx-0">
            SendAm brings wallet setup and guided crypto actions into WhatsApp—the messaging app you already know. Start with a chat, follow a few clear steps, and get help along the way.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
            <a
              href={whatsappUrl('create wallet')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-7 py-4 font-semibold text-white shadow-lg shadow-whatsapp/30 transition-all hover:-translate-y-0.5 hover:bg-whatsapp focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-whatsapp"
            >
              <MessageCircle size={20} aria-hidden="true" />
              Get started on WhatsApp
            </a>
            <a
              href="#how-it-works"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-7 py-4 font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:text-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              See how it works
              <ArrowDown size={18} aria-hidden="true" />
            </a>
          </div>

          <ul className="mt-6 flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm text-slate-500 lg:justify-start">
            <li className="inline-flex items-center gap-1.5">
              <Smartphone size={16} className="text-primary" aria-hidden="true" />
              No app to install
            </li>
            <li className="inline-flex items-center gap-1.5">
              <ShieldCheck size={16} className="text-primary" aria-hidden="true" />
              Guided setup, step by step
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Bot size={16} className="text-primary" aria-hidden="true" />
              Help in everyday language
            </li>
          </ul>

          <p className="mx-auto mt-6 max-w-xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-sm leading-relaxed text-amber-950 lg:mx-0">
            <strong>Preview mode:</strong> wallet addresses and balances may be simulated. No real crypto or money moves in the preview.
          </p>
        </div>

        {/* Visual */}
        <div className="animate-fade-up [animation-delay:120ms]">
          <ChatMockup />
        </div>
      </div>
    </section>
  );
}
