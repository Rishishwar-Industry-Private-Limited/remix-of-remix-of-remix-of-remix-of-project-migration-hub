import {describe,expect,it} from 'vitest';
import {customerFormDecision,normalizeCustomerEmail,normalizeCustomerMobile,type CustomerFormEntry} from './rules';
const first:CustomerFormEntry={customerId:'C1',formKey:'scholarship',mobile:'9876543210',name:'Asha Rao',aadhaarFingerprint:'id-1'};
describe('Owner customer duplicate policy',()=>{
 it('one customer cannot fill the same form twice',()=>{expect(customerFormDecision({...first,forSomeoneElse:false},[first])).toEqual({allowed:false,reason:'duplicate_customer_form'});});
 it('the same customer ID may fill a different form',()=>{expect(customerFormDecision({...first,formKey:'startup',forSomeoneElse:false},[first])).toEqual({allowed:true});});
 it('a mobile can submit one form for exactly three different people, never four',()=>{const second={...first,customerId:'C2',name:'Neha Rao',aadhaarFingerprint:'id-2'},third={...first,customerId:'C3',name:'Arun Rao',aadhaarFingerprint:'id-3'};expect(customerFormDecision({...third,forSomeoneElse:true},[first,second])).toEqual({allowed:true});expect(customerFormDecision({...first,customerId:'C4',name:'New applicant',aadhaarFingerprint:'id-4',forSomeoneElse:true},[first,second,third])).toEqual({allowed:false,reason:'mobile_form_limit'});});
 it('using the same mobile again requires explicit someone-else mode',()=>{expect(customerFormDecision({...first,customerId:'C2',name:'Neha Rao',aadhaarFingerprint:'id-2',forSomeoneElse:false},[first])).toEqual({allowed:false,reason:'different_applicant_required'});});
 it('another applicant requires a different name and Aadhaar identity',()=>{for(const changes of [{name:'  ASHA  Rao ',aadhaarFingerprint:'id-2'},{name:'Neha Rao',aadhaarFingerprint:'id-1'},{name:'Neha Rao',aadhaarFingerprint:null}])expect(customerFormDecision({...first,customerId:'C2',...changes,forSomeoneElse:true},[first])).toEqual({allowed:false,reason:'new_name_and_aadhaar_required'});});
 it('phone and email formatting cannot bypass identity matching',()=>{expect(normalizeCustomerMobile('+91 98765-43210')).toBe('9876543210');expect(normalizeCustomerEmail(' Asha@Example.COM ')).toBe('asha@example.com');});
});
