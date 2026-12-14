const walletForm = document.querySelector('#wallet-form');
const sendForm = document.querySelector('#send-form');
const networkSelect = document.querySelector('#network');
const createButton = document.querySelector('#create-button');
const chatCreateButton = document.querySelector('#chat-create-button');
const formMessage = document.querySelector('#form-message');
const sendMessage = document.querySelector('#send-message');
const fundButton = document.querySelector('#fund-account-button');
const fundMessage = document.querySelector('#fund-message');
const activeWalletSelect = document.querySelector('#active-wallet');
const toast = document.querySelector('#toast');
let wallets = [];
let activeAddress = '';
let walletLimit = 100;

const formatUsd = (value) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);
const formatToken = (amount, token) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(amount)} ${token}`;
const request = async (url, options) => {
  const response = await fetch(url, options);
  const payload = await response.json();
  if (!response.ok || payload.status === 'fail') throw new Error(payload.message || 'The demo request failed.');
  return payload;
};

const showToast = (text) => {
  toast.textContent = text;
  toast.classList.add('show');
  window.setTimeout(() => toast.classList.remove('show'), 1800);
};

const makeWalletRow = (wallet) => {
  const row = document.createElement('article');
  row.className = `wallet-row${wallet.address === activeAddress ? ' selected' : ''}`;
  const person = document.createElement('div');
  person.className = 'wallet-person';
  const icon = document.createElement('span');
  icon.className = 'coin-icon';
  icon.textContent = wallet.token.slice(0, 3);
  const identity = document.createElement('span');
  const name = document.createElement('strong');
  name.textContent = wallet.name;
  const network = document.createElement('small');
  network.textContent = `${wallet.networkTitle} · demo wallet`;
  identity.append(name, network);
  person.append(icon, identity);

  const address = document.createElement('code');
  address.className = 'wallet-address';
  address.title = wallet.address;
  address.textContent = wallet.address;
  const balance = document.createElement('div');
  balance.className = 'wallet-value';
  const amount = document.createElement('strong');
  amount.textContent = formatToken(wallet.balance, wallet.token);
  const usd = document.createElement('small');
  usd.textContent = `${formatUsd(wallet.usdValue)} simulated`;
  balance.append(amount, usd);
  const select = document.createElement('button');
  select.type = 'button';
  select.className = 'copy-button select-wallet';
  select.textContent = wallet.address === activeAddress ? 'Selected' : 'Use wallet';
  select.addEventListener('click', () => setActiveWallet(wallet.address));
  row.append(person, address, balance, select);
  return row;
};

const renderWallets = () => {
  document.querySelector('#wallet-cap').textContent = `${wallets.length} / ${walletLimit} wallets`;
  document.querySelector('#list-count').textContent = wallets.length;
  createButton.disabled = wallets.length >= walletLimit;
  chatCreateButton.disabled = createButton.disabled;
  createButton.querySelector('span:first-child').textContent = wallets.length >= walletLimit ? 'Demo wallet limit reached' : 'Create SendAm wallet';

  const list = document.querySelector('#wallet-list');
  if (!wallets.length) {
    list.innerHTML = '<div class="empty-state"><div class="empty-icon">◇</div><div><strong>No wallets yet</strong><p>Create the first demo wallet to see it here.</p></div></div>';
  } else {
    list.replaceChildren(...wallets.map(makeWalletRow));
  }

  activeWalletSelect.replaceChildren();
  if (!wallets.length) {
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = 'Create a wallet to begin';
    activeWalletSelect.append(empty);
  } else {
    for (const wallet of wallets) {
      const option = document.createElement('option');
      option.value = wallet.address;
      option.textContent = `${wallet.name} · ${wallet.token} (${wallet.networkTitle})`;
      option.selected = wallet.address === activeAddress;
      activeWalletSelect.append(option);
    }
  }

  const destinations = document.querySelector('#demo-addresses');
  destinations.replaceChildren(...wallets.filter((wallet) => wallet.address !== activeAddress).map((wallet) => {
    const option = document.createElement('option');
    option.value = wallet.address;
    option.label = `${wallet.name} · ${wallet.networkTitle}`;
    return option;
  }));
};

const renderActivity = (transactions) => {
  const list = document.querySelector('#transaction-list');
  if (!transactions.length) {
    list.innerHTML = '<div class="empty-transactions">No activity for this wallet yet.</div>';
    return;
  }
  list.replaceChildren(...transactions.map((tx) => {
    const item = document.createElement('article');
    item.className = 'transaction-row';
    const icon = document.createElement('span');
    icon.className = `transaction-icon ${tx.type === 'send' ? (tx.from.toLowerCase() === activeAddress.toLowerCase() ? 'outgoing' : 'incoming') : 'credit'}`;
    const isCredit = tx.type === 'demo_credit' || tx.type === 'demo_fund';
    icon.textContent = isCredit ? '$' : (tx.from.toLowerCase() === activeAddress.toLowerCase() ? '↑' : '↓');
    const description = document.createElement('span');
    description.className = 'transaction-description';
    const title = document.createElement('strong');
    const outgoing = tx.from.toLowerCase() === activeAddress.toLowerCase() && !isCredit;
    title.textContent = tx.type === 'demo_fund' ? 'SendAm simulated funding' : (tx.type === 'demo_credit' ? 'Legacy demo credit' : `${outgoing ? 'Sent to' : 'Received from'} ${outgoing ? tx.toName : tx.fromName}`);
    const detail = document.createElement('small');
    detail.textContent = `${new Date(tx.createdAt).toLocaleString()} · ${tx.reference} · simulated`;
    description.append(title, detail);
    const amount = document.createElement('strong');
    amount.className = `transaction-amount ${outgoing ? 'negative' : 'positive'}`;
    amount.textContent = `${outgoing ? '−' : '+'}${formatToken(tx.amount, tx.token)}`;
    item.append(icon, description, amount);
    return item;
  }));
};

const setActiveWallet = async (address) => {
  activeAddress = address;
  const wallet = wallets.find((item) => item.address === address);
  renderWallets();
  document.querySelector('#active-symbol').textContent = wallet?.token || '—';
  document.querySelector('#active-balance').textContent = wallet ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(wallet.balance) : '0';
  document.querySelector('#active-usd').textContent = `${formatUsd(wallet?.usdValue || 0)} simulated demo value`;
  document.querySelector('#active-address').textContent = wallet?.address || 'Your demo wallet address appears here';
  document.querySelector('#copy-active').disabled = !wallet;
  fundButton.disabled = !wallet || Boolean(wallet.funded);
  fundButton.textContent = wallet?.funded ? 'Funding already claimed' : 'Fund account · $100 equivalent';
  document.querySelector('#send-token').textContent = wallet ? wallet.token : 'Select a wallet';
  document.querySelector('#send-button').disabled = !wallet || wallets.length < 2;

  if (!wallet) {
    renderActivity([]);
    return;
  }
  const [balanceResult, historyResult] = await Promise.all([
    request('/api/wallet-preview/balances', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address }) }),
    request(`/api/wallet-preview/transactions?address=${encodeURIComponent(address)}`),
  ]);
  document.querySelector('#active-balance').textContent = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(balanceResult.data.balance);
  document.querySelector('#active-usd').textContent = `${formatUsd(balanceResult.data.usdValue)} simulated demo value`;
  renderActivity(historyResult.data);
};

const refresh = async ({ preferredAddress = activeAddress } = {}) => {
  const [networkResult, walletResult] = await Promise.all([
    request('/api/wallet-preview/networks'),
    request('/api/wallet-preview/wallets'),
  ]);
  walletLimit = walletResult.limit;
  wallets = walletResult.data;
  networkSelect.replaceChildren(...networkResult.data.map((item) => {
    const option = document.createElement('option');
    option.value = item.network;
    option.textContent = `${item.title} · ${item.token}`;
    return option;
  }));
  activeAddress = wallets.some((wallet) => wallet.address === preferredAddress)
    ? preferredAddress
    : (wallets[0]?.address || '');
  renderWallets();
  await setActiveWallet(activeAddress);
};

const setCustomerPreview = (wallet) => {
  const customerBubble = document.querySelector('#customer-message');
  customerBubble.textContent = `${wallet.name}: Create wallet`;
  customerBubble.hidden = false;
  const result = document.querySelector('#result-message');
  result.replaceChildren();
  const success = document.createElement('strong');
  success.textContent = `Your ${wallet.networkTitle} wallet is ready!`;
  result.append(success, document.createElement('br'), document.createTextNode('Use Fund account to add a $100 equivalent simulated balance.'));
  result.hidden = false;
  const addressMessage = document.querySelector('#address-message');
  addressMessage.replaceChildren(document.createTextNode('Wallet address  '));
  const code = document.createElement('code');
  code.textContent = wallet.address;
  addressMessage.append(code);
  addressMessage.hidden = false;
  const credit = document.querySelector('#credit-message');
  credit.textContent = 'Simulated address · cannot receive real crypto';
  credit.hidden = false;
  const transferStatus = document.querySelector('#transfer-locked');
  transferStatus.classList.add('internal-only');
  transferStatus.querySelector('strong').textContent = 'Send inside SendAm';
  transferStatus.querySelector('small').textContent = 'Only other demo wallets can receive.';
  transferStatus.querySelector('b').textContent = 'DEMO';
  document.querySelector('#chat-body').scrollTop = document.querySelector('#chat-body').scrollHeight;
};

walletForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  formMessage.className = 'form-message';
  formMessage.textContent = '';
  const fields = Object.fromEntries(new FormData(walletForm).entries());
  createButton.disabled = true;
  chatCreateButton.disabled = true;
  createButton.querySelector('span:first-child').textContent = 'Creating SendAm wallet…';
  try {
    const result = await request('/api/wallet-preview/wallets/generate-wallet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        network: fields.network,
        customer: { email: fields.email, first_name: fields.firstName, last_name: fields.lastName },
      }),
    });
    setCustomerPreview(result.data.wallet);
    formMessage.className = 'form-message success';
    formMessage.textContent = 'Wallet created. This simulated address cannot receive crypto; transfers stay inside the SendAm preview.';
    walletForm.reset();
    await refresh({ preferredAddress: result.data.address });
  } catch (error) {
    formMessage.textContent = error.message;
  } finally {
    createButton.disabled = wallets.length >= walletLimit;
    chatCreateButton.disabled = createButton.disabled;
    createButton.querySelector('span:first-child').textContent = createButton.disabled ? 'Demo wallet limit reached' : 'Create SendAm wallet';
  }
});

chatCreateButton.addEventListener('click', () => {
  walletForm.requestSubmit();
});

sendForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  sendMessage.className = 'send-message';
  sendMessage.textContent = '';
  const wallet = wallets.find((item) => item.address === activeAddress);
  if (!wallet) return;
  const fields = Object.fromEntries(new FormData(sendForm).entries());
  const sendButton = document.querySelector('#send-button');
  sendButton.disabled = true;
  sendButton.textContent = 'Sending inside SendAm…';
  try {
    const result = await request('/api/wallet-preview/wallets/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from_address: activeAddress,
        to: fields.to,
        amount: fields.amount,
        network: wallet.network,
        token: wallet.token.toLowerCase(),
      }),
    });
    sendMessage.className = 'send-message success';
    sendMessage.textContent = `${formatToken(result.data.transaction.amount, result.data.transaction.token)} sent within the SendAm demo. Reference: ${result.data.transaction.reference}`;
    sendForm.reset();
    await refresh({ preferredAddress: activeAddress });
  } catch (error) {
    sendMessage.textContent = error.message;
  } finally {
    document.querySelector('#send-button').disabled = !activeAddress || wallets.length < 2;
    document.querySelector('#send-button').innerHTML = 'Send inside SendAm <span>→</span>';
  }
});

activeWalletSelect.addEventListener('change', () => setActiveWallet(activeWalletSelect.value).catch((error) => {
  sendMessage.textContent = error.message;
}));

document.querySelector('#copy-active').addEventListener('click', async () => {
  if (!activeAddress) return;
  try {
    await navigator.clipboard.writeText(activeAddress);
    showToast('Demo wallet address copied');
  } catch {
    showToast('Clipboard access is unavailable in this browser');
  }
});

fundButton.addEventListener('click', async () => {
  const wallet = wallets.find((item) => item.address === activeAddress);
  if (!wallet) return;
  fundButton.disabled = true;
  fundMessage.className = 'fund-message';
  fundMessage.textContent = 'Adding simulated funds…';
  try {
    const result = await request('/api/wallet-preview/wallets/fund', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: wallet.address }),
    });
    fundMessage.className = 'fund-message success';
    fundMessage.textContent = `Balance: ${formatToken(result.data.balance, result.data.token)} (about ${formatUsd(result.data.usdValue)}). Transfers are limited to SendAm wallets on the same network.`;
    await refresh({ preferredAddress: activeAddress });
  } catch (error) {
    fundMessage.textContent = error.message;
    fundButton.disabled = false;
  }
});

refresh().catch((error) => {
  formMessage.textContent = error.message;
});
