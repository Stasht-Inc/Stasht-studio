import { apiRequest } from '../utils/authUtils';
import { liveQrResult, type LiveQrResult } from '../utils/liveQr';
import { qrCodesAPI } from './qrCodesAPI';

// A campaign's live QR code (Chris, 25 Nov 2026), /api/react/memories/{id}/live-qr — see utils/liveQr.ts for the
// contract. Every call answers { ok, data } or { ok: false, error } (the server's message on a refusal).

const call = async (memoryId: number, method: 'GET' | 'POST' | 'DELETE'): Promise<LiveQrResult> =>
  // Never apiRequest's short GET cache: the code may have been turned off / remade elsewhere.
  liveQrResult(await apiRequest(`/memories/${memoryId}/live-qr`, { method, skipCache: true } as RequestInit));

export const liveQrAPI = {
  /** The campaign's code (the API makes the first one, unless the owner turned it off). */
  get: (memoryId: number) => call(memoryId, 'GET'),
  /** Turn on: a NEW code. */
  turnOn: (memoryId: number) => call(memoryId, 'POST'),
  /** Turn off. */
  turnOff: (memoryId: number) => call(memoryId, 'DELETE'),
  /** The campaign's Moderation: the account QR popover's own call (PUT /memories/{id} with only moderation_enabled). */
  setModeration: (memoryId: number, on: boolean) => qrCodesAPI.setModeration(memoryId, on),
};
