import { chargily } from './chargily.js';
import { getSetting } from '../lib/settings.js';

/**
 * Payment provider registry. To add a provider (e.g. a direct SATIM/CIB merchant integration),
 * implement { id, methods, isEnabled, createCheckout, fetchCheckout, verifySignature, mapStatus }
 * and register it here plus a webhook route.
 */
export const gateways = { chargily };

export async function listAvailableMethods() {
  const out = [];
  if (chargily.isEnabled()) {
    out.push({ provider: 'chargily', method: 'edahabia' }, { provider: 'chargily', method: 'cib' });
  }
  const bank = await getSetting('bank_transfer', { enabled: false });
  if (bank?.enabled) {
    out.push({
      provider: 'bank_transfer',
      method: 'ccp',
      instructions: {
        account_holder: bank.account_holder, ccp_account: bank.ccp_account, rip: bank.rip,
        instructions_ar: bank.instructions_ar, instructions_fr: bank.instructions_fr,
      },
    });
  }
  return out;
}
