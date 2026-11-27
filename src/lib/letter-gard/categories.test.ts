import { expect, it } from 'vitest';
import { childCategories, categoryPath } from './categories';
it('only offers subcategories belonging to the chosen category', () => {
  expect(childCategories([
    {id:'1',name:'Offer',code:'OFF',active:true,parent_id:'hr'},
    {id:'2',name:'Invoice',code:'INV',active:true,parent_id:'finance'},
    {id:'3',name:'Hidden',code:'H',active:false,parent_id:'hr'},
  ],'hr').map(r => r.id)).toEqual(['1']);
});
it('preserves the parent name and includes the chosen subcategory', () => {
 expect(categoryPath('HR','Offer')).toBe('HR / Offer');
 expect(categoryPath('HR','')).toBe('HR');
});