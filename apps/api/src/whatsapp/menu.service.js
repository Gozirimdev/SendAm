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
  bodyText: 'Choose what you would like to do with your SendAm wallet.',
  buttonText: 'Open wallet menu',
  sections: [{
    title: 'Wallet actions',
    rows: [
      { id: MENU_ACTIONS.balance, title: 'Check balance', description: 'View your available wallet balance' },
      { id: MENU_ACTIONS.fund, title: 'Fund account', description: 'Claim available account funding' },
      { id: MENU_ACTIONS.transfer, title: 'Transfer', description: 'Send to another SendAm wallet' },
      { id: MENU_ACTIONS.swap, title: 'Swap assets', description: 'Check swap availability' },
      { id: MENU_ACTIONS.localValue, title: 'Local currency value', description: 'View an estimated value in NGN' },
      { id: MENU_ACTIONS.receive, title: 'Receive', description: 'View your wallet address' },
      { id: MENU_ACTIONS.history, title: 'Transaction history', description: 'View recent wallet activity' },
    ],
  }],
});

const actionForInteraction = (interactionId) => Object.entries(MENU_ACTIONS)
  .find(([, id]) => id === interactionId)?.[0] || null;

module.exports = { MENU_ACTIONS, sendMainMenu, actionForInteraction };
