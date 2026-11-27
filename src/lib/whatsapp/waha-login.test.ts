import { describe, expect, it } from 'vitest';
import { wahaStateInfo } from './waha-login';

describe('WhatsApp QR login states', () => {
  it('shows the QR only while waiting for a scan', () => {
    expect(wahaStateInfo('SCAN_QR_CODE').showQr).toBe(true);
    expect(wahaStateInfo('WORKING').showQr).toBe(false);
  });
  it('a logged-in number can log out but not start again', () => {
    expect(wahaStateInfo('WORKING')).toMatchObject({ canLogout: true, canStart: false });
  });
  it('stopped or failed sessions can start a new login', () => {
    expect(wahaStateInfo('STOPPED').canStart).toBe(true);
    expect(wahaStateInfo('FAILED').canStart).toBe(true);
    expect(wahaStateInfo('NOT_SET_UP').canStart).toBe(false);
  });
});
