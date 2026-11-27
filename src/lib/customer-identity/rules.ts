// Shared policy for the upcoming per-customer submission ledger. Never use this alone for public authorization.
export const MAX_MOBILE_FORM_SUBMISSIONS = 3;
export const normalizeCustomerName = (name:string) => name.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-IN');
export const normalizeCustomerEmail = (email:string) => email.trim().toLowerCase();
export function normalizeCustomerMobile(value:string) {
 const digits=value.replace(/\D/g,'');return digits.length===12&&digits.startsWith('91')?digits.slice(2):digits;
}
export type CustomerFormEntry={customerId:string;formKey:string;mobile:string;name:string;aadhaarFingerprint:string|null};
export type SubmissionIdentity=CustomerFormEntry & {forSomeoneElse:boolean};
export function customerFormDecision(entry:SubmissionIdentity,history:CustomerFormEntry[]):{allowed:true}|{allowed:false;reason:'duplicate_customer_form'|'mobile_form_limit'|'different_applicant_required'|'new_name_and_aadhaar_required'} {
 const sameForm=history.filter(h=>h.formKey===entry.formKey);
 if(sameForm.some(h=>h.customerId===entry.customerId))return {allowed:false,reason:'duplicate_customer_form'};
 const mobile=normalizeCustomerMobile(entry.mobile),shared=sameForm.filter(h=>normalizeCustomerMobile(h.mobile)===mobile);
 if(shared.length>=MAX_MOBILE_FORM_SUBMISSIONS)return {allowed:false,reason:'mobile_form_limit'};
 if(!shared.length)return {allowed:true};
 if(!entry.forSomeoneElse)return {allowed:false,reason:'different_applicant_required'};
 if(!entry.aadhaarFingerprint || shared.some(h=>normalizeCustomerName(h.name)===normalizeCustomerName(entry.name) || h.aadhaarFingerprint===entry.aadhaarFingerprint))return {allowed:false,reason:'new_name_and_aadhaar_required'};
 return {allowed:true};
}
