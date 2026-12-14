const { sendListMessage } = require('../services/whatsapp.service');

const MENU_ACTIONS = {
  balance: 'sendam_menu_balance',
  fund: 'sendam_fund_account',
  transfer: 'sendam_menu_transfer',
  swap: 'sendam_menu_swap',
  localValue: 'sendam_menu_local_value',
  receive: 'sendam_menu_receive',
  history: 'sendam_menu_history',
};

const sendMainMenu = async (phoneNumber) => sendListMessage(phoneNumber, {
  bodyText: 'Live balance, funding, and transfers are not enabled. Preview actions use simulated funds only.',
  buttonText: 'Open wallet menu',
  sections: [{
    title: 'Wallet actions',
    rows: [
      { id: MENU_ACTIONS.balance, title: 'Check balance', description: 'Preview balance only' },
      { id: MENU_ACTIONS.fund, title: 'Fund account', description: 'Simulated preview funding only' },
      { id: MENU_ACTIONS.transfer, title: 'Transfer', description: 'Simulated preview transfers only' },
      { id: MENU_ACTIONS.swap, title: 'Swap assets', description: 'Simulated preview swaps only' },
      { id: MENU_ACTIONS.localValue, title: 'Local currency value', description: 'Preview value estimate only' },
      { id: MENU_ACTIONS.receive, title: 'Show address', description: 'Address is not ready for deposits' },
      { id: MENU_ACTIONS.history, title: 'Transaction history', description: 'Preview and past activity only' },
    ],
  }],
});

const actionForInteraction = (interactionId) => Object.entries(MENU_ACTIONS)
  .find(([, id]) => id === interactionId)?.[0] || null;

module.exports = { MENU_ACTIONS, sendMainMenu, actionForInteraction };
