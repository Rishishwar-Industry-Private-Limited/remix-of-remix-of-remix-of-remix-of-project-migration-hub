export const verificationLabels={verified:'Verified',non_verified:'Non-verified',riloyd_approved:'RILOYD Approved'} as const;
export type VerificationStatus=keyof typeof verificationLabels;
export function verificationStatus(value:unknown):VerificationStatus{return value==='verified'||value==='riloyd_approved'?value:'non_verified';}

export const verificationKinds = [
  { key: 'employee', label: 'Employee ID card' },
  { key: 'volunteer', label: 'Volunteer ID card' },
  { key: 'letter', label: 'Issued letter' },
] as const;
export type VerificationKind = (typeof verificationKinds)[number]['key'];
export function verificationKind(value: unknown, hash = ''): VerificationKind {
  if (value === 'volunteer' || hash === '#verify-volunteer') return 'volunteer';
  if (value === 'letter' || hash === '#letters') return 'letter';
  return 'employee';
}
