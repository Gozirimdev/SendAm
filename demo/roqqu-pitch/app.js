const form = document.querySelector('#wallet-form');
const networkSelect = document.querySelector('#network');
const createButton = document.querySelector('#create-button');
const message = document.querySelector('#form-message');
const toast = document.querySelector('#toast');
let demoMode = 'demo';

const money = (value) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);
const tokenAmount = (amount, symbol) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(amount)} ${symbol}`;

const showToast = (text) => {
  toast.textContent = text;
  toast.classList.add('show');
  window.setTimeout(() => toast.classList.remove('show'), 1800);
};

const renderState = async () => {
  const [statusResponse, walletsResponse] = await Promise.all([fetch('/api/status'), fetch('/api/wallets')]);
  const status = await statusResponse.json();
  const { wallets } = await walletsResponse.json();
  if (!statusResponse.ok || !walletsResponse.ok) throw new Error('Could not load demo state.');

  demoMode = status.mode;
  document.querySelector('#wallet-cap').textContent = `${status.count} / ${status.limit} wallets`;
  document.querySelector('#list-count').textContent = status.count;
  networkSelect.replaceChildren(...status.networks.map(({ network, label, symbol }) => {
    const option = document.createElement('option');
    option.value = network;
    option.textContent = `${label} · ${symbol}`;
    return option;
  }));

  const list = document.querySelector('#wallet-list');
  if (!wallets.length) {
    list.innerHTML = '<div class="empty-state"><div class="empty-icon">◇</div><div><strong>No wallets yet</strong><p>Create the first demo wallet to see it here.</p></div></div>';
  } else {
    list.replaceChildren(...wallets.map(makeWalletRow));
  }
  createButton.disabled = status.count >= status.limit;
  createButton.querySelector('span:first-child').textContent = status.count >= status.limit ? 'Demo wallet limit reached' : (demoMode === 'live' ? 'Create Roqqu wallet' : 'Create demo wallet');
};

const makeWalletRow = (wallet) => {
  const row = document.createElement('article');
  row.className = 'wallet-row';
  const person = document.createElement('div');
  person.className = 'wallet-person';
  const icon = document.createElement('span');
  icon.className = 'coin-icon';
  icon.textContent = wallet.symbol.slice(0, 3);
  const identity = document.createElement('span');
  const name = document.createElement('strong');
  name.textContent = wallet.name;
  const network = document.createElement('small');
  network.textContent = wallet.networkLabel;
  identity.append(name, network);
  person.append(icon, identity);

  const address = document.createElement('code');
  address.className = 'wallet-address';
  address.title = wallet.address;
  address.textContent = wallet.address;
  const balance = document.createElement('div');
  balance.className = 'wallet-value';
  const amount = document.createElement('strong');
  amount.textContent = tokenAmount(wallet.demoBalanceAmount, wallet.symbol);
  const usd = document.createElement('small');
  usd.textContent = `${money(wallet.demoBalanceUsd)} simulated`;
  balance.append(amount, usd);
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'copy-button';
  copy.textContent = 'Copy address';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(wallet.address);
      showToast('Wallet address copied');
    } catch {
      showToast('Clipboard access is unavailable in this browser');
    }
  });
  row.append(person, address, balance, copy);
  return row;
};

const setCustomerPreview = (wallet) => {
  const customerBubble = document.querySelector('#customer-message');
  customerBubble.textContent = `${wallet.name}: Create wallet`;
  customerBubble.hidden = false;

  const result = document.querySelector('#result-message');
  result.replaceChildren();
  const success = document.createElement('strong');
  success.textContent = `Your ${wallet.networkLabel} wallet is ready!`;
  result.append(success, document.createElement('br'), document.createTextNode('Here is your address. Your demo credit has been added below.'));
  result.hidden = false;

  const addressMessage = document.querySelector('#address-message');
  addressMessage.replaceChildren();
  addressMessage.append(document.createTextNode('Wallet address  '));
  const code = document.createElement('code');
  code.textContent = wallet.address;
  addressMessage.append(code);
  addressMessage.hidden = false;

  const credit = document.querySelector('#credit-message');
  credit.textContent = `+$50.00 demo credit · ${tokenAmount(wallet.demoBalanceAmount, wallet.symbol)}`;
  credit.hidden = false;
  document.querySelector('#transfer-locked').hidden = false;
  document.querySelector('#chat-body').scrollTop = document.querySelector('#chat-body').scrollHeight;
};

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  message.className = 'form-message';
  message.textContent = '';
  const values = Object.fromEntries(new FormData(form).entries());
  createButton.disabled = true;
  createButton.querySelector('span:first-child').textContent = 'Creating wallet…';
  try {
    const response = await fetch('/api/wallets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Wallet creation failed.');
    setCustomerPreview(result.wallet);
    message.className = 'form-message success';
    message.textContent = demoMode === 'live'
      ? 'Roqqu created the address. The $50 balance is a simulated pitch credit; transfers are disabled.'
      : 'Demo wallet created. Its address and $50 simulated credit are ready to show.';
    form.reset();
    await renderState();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    const cap = await fetch('/api/status').then((response) => response.json()).catch(() => null);
    createButton.disabled = cap ? cap.count >= cap.limit : false;
    if (!createButton.disabled) createButton.querySelector('span:first-child').textContent = demoMode === 'live' ? 'Create Roqqu wallet' : 'Create demo wallet';
  }
});

renderState().catch((error) => {
  message.textContent = error.message;
});
