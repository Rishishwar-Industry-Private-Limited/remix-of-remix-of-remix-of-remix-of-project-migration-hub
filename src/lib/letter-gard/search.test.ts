import {describe,expect,it} from 'vitest';
import {normalizedOffer} from './offers';
import {offerModelContext,resolveOfferMatches,safeOfferQuery} from './search';
import type {LetterRecord} from './rules';
const letter:LetterRecord={id:'l1',direction:'outgoing',title:'Sales offer',category:'Employment',letter_type:'Offer',party:'Asha Rao',department:'HR',issue_date:'2026-11-25',received_date:null,external_reference:'',content:'Original terms',status:'draft',letter_number:null,reference_number:null,created_by:'u1',approved_by:null,approved_at:null,created_at:'2026-11-25',note:'',dispatch_mode:'',dispatched_at:null,valid_until:null,offer_snapshot:{template_id:'sales-bde',gross:25000,form:{name:'Asha Rao',manager:'Ramesh Shah',address:'Private street',job_title:'BDE',date:'2026-11-25',letter_no:'FORGED',offer_no:'FORGED'}}};
describe('Saved offer AI safety',()=>{
 it('names and contact details stay out of model input while salary terms remain available',()=>{const s=JSON.stringify(offerModelContext(letter,0));expect(s).not.toContain('Asha');expect(s).not.toContain('Private street');expect(s).not.toContain('Ramesh');expect(offerModelContext(letter,0).salary.monthly_net).toBe(21500);expect(safeOfferQuery('Asha Rao asha@example.test 9876543210',[letter])).not.toMatch(/Asha|asha@example|9876543210/);});
 it('AI can return only matching saved-letter IDs, not invent records',()=>{const r=resolveOfferMatches({matches:[{label:'L1',summary:'BDE offer'},{label:'L99',summary:'Made up'},{label:'L1',summary:'Duplicate'}]},[letter]);expect(r.map(x=>x.id)).toEqual(['l1']);});
 it('manual numbers are discarded from saved generated offers',()=>{if(!letter.offer_snapshot)throw new Error('fixture missing');const s=normalizedOffer(letter.offer_snapshot);expect(s.form['letter_no']).toBeUndefined();expect(s.form['offer_no']).toBeUndefined();expect(s.form['name']).toBe('Asha Rao');});
});
