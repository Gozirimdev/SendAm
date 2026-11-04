import { Check, CheckCheck, List, Mic } from 'lucide-react';
import PhoneFrame from './PhoneFrame.jsx';

const messages = [
  { from: 'bot', text: 'Hi Chizé! 👋 Welcome to SendAm. Create a wallet to get started, then message me whenever you need help.', time: '9:41', button: 'Create wallet' },
  { from: 'user', text: 'Create wallet', time: '9:42' },
  { from: 'bot', text: 'Choose an available asset and network. Only send the selected asset on its matching network.', time: '9:42', button: 'Choose asset', list: true },
  { from: 'user', text: 'How do you know my name?', time: '9:43' },
  { from: 'bot', text: 'WhatsApp shares the display name on your profile with your message. I don’t see your other personal information. Tell me what you’d prefer to be called.', time: '9:43' },
];

export default function ChatMockup() {
  return (
    <PhoneFrame statusBarClassName="bg-whatsapp-dark text-white">
      <div className="flex h-full flex-col bg-[#ece5dd] bg-[url('/whatsapp-bg.png')] bg-cover bg-center">
        <div className="flex items-center gap-3 bg-whatsapp-dark px-4 pb-3 pt-10 text-white">
          <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full font-bold">
            <img src="/logo-sent.svg" alt="" className="h-full w-full object-cover" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold">SendAm</p>
            <p className="text-[11px] text-white/70">online</p>
          </div>
        </div>

        <div className="flex-1 space-y-2 overflow-hidden px-3 py-3">
          {messages.map((m, i) => {
            const isUser = m.from === 'user';
            return (
              <div key={i} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[88%] rounded-2xl px-3 py-2 text-[11px] leading-snug shadow-sm sm:text-[12px] ${
                  isUser
                    ? 'rounded-br-sm bg-[#d9fdd3] text-slate-800'
                    : 'rounded-bl-sm bg-[#232727] text-white'
                }`}>
                  <p className="whitespace-pre-line">{m.text}</p>
                  <span className={`mt-1 flex items-center justify-end gap-0.5 text-[9px] ${isUser ? 'text-slate-400' : 'text-white/50'}`}>
                    {m.time}
                    {isUser ? <CheckCheck size={11} className="text-sky-500" /> : <Check size={11} />}
                  </span>
                  {m.button && (
                    <div className="-mx-3 mt-1 border-t border-white/10 px-3 pt-1.5 text-center text-[11px] font-medium text-emerald-400">
                      {m.list && <List size={12} className="mr-1 inline" aria-hidden="true" />}
                      {m.button}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 px-3 pb-7 pt-2">
          <div className="flex-1 rounded-full bg-slate-100 px-4 py-2 text-[11px] text-slate-400 sm:text-[12px]">
            Message or voice note
          </div>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-whatsapp text-white">
            <Mic size={16} aria-hidden="true" />
          </div>
        </div>
      </div>
    </PhoneFrame>
  );
}
