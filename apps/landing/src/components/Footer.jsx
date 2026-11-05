import { MessageCircle } from 'lucide-react';
import { whatsappUrl } from '@/lib/links.js';

const links = [
  { label: 'What SendAm does', href: '#features' },
  { label: 'How to get started', href: '#how-it-works' },
  { label: 'Common questions', href: '#faq' },
];

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-100 bg-slate-50">
      <div className="container mx-auto flex flex-col gap-8 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-md">
          <div className="flex items-center gap-2 text-lg font-bold text-primary">
            <img src="/logo-sent-mark.svg" alt="" className="h-6 w-6" aria-hidden="true" />
            <span>SendAm</span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Crypto moves. People shouldn’t have to. SendAm brings wallet setup and guided actions into WhatsApp.
          </p>
          <a
            href={whatsappUrl('create wallet')}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-whatsapp-dark hover:underline"
          >
            <MessageCircle size={16} aria-hidden="true" /> Start on WhatsApp
          </a>
        </div>

        <nav aria-label="Footer">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Explore</h2>
          <ul className="mt-4 space-y-3">
            {links.map((link) => (
              <li key={link.label}>
                <a href={link.href} className="text-sm text-slate-600 transition-colors hover:text-primary">{link.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="border-t border-slate-100">
        <div className="container mx-auto flex flex-col gap-2 px-4 py-5 text-center text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:text-left">
          <p>&copy; {new Date().getFullYear()} SendAm. All rights reserved.</p>
          <p className="text-xs text-slate-500">Preview addresses and balances are simulated. No real crypto or money moves.</p>
        </div>
      </div>
    </footer>
  );
}
