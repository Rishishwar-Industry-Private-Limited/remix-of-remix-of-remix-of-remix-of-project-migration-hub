// Browser-safe: what each WAHA (WhatsApp by QR scan) session state means for Admin. Tested.
export type WahaState = 'WORKING' | 'SCAN_QR_CODE' | 'STARTING' | 'STOPPED' | 'FAILED' | 'NOT_FOUND' | 'UNREACHABLE' | 'NOT_SET_UP';

export function wahaStateInfo(s: string): { label: string; tone: 'success' | 'warning' | 'danger' | 'muted'; showQr: boolean; canStart: boolean; canLogout: boolean } {
  switch (s) {
    case 'WORKING': return { label: 'Logged in — automatic WhatsApp messages are going out', tone: 'success', showQr: false, canStart: false, canLogout: true };
    case 'SCAN_QR_CODE': return { label: 'Scan the QR code with the company WhatsApp', tone: 'warning', showQr: true, canStart: false, canLogout: false };
    case 'STARTING': return { label: 'Starting… the QR code appears in a few seconds', tone: 'warning', showQr: false, canStart: false, canLogout: false };
    case 'NOT_SET_UP': return { label: 'Add the WAHA server address and API key first', tone: 'muted', showQr: false, canStart: false, canLogout: false };
    case 'UNREACHABLE': return { label: 'The WAHA server is not answering — check that it is running', tone: 'danger', showQr: false, canStart: false, canLogout: false };
    case 'FAILED': return { label: 'Login failed — start again and scan a new QR code', tone: 'danger', showQr: false, canStart: true, canLogout: false };
    default: return { label: 'Logged out — press Start login to get a QR code', tone: 'muted', showQr: false, canStart: true, canLogout: false };
  }
}
