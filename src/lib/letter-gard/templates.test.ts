import {describe,expect,it} from "vitest";
import {DOCUMENT_TEMPLATES,missingTemplateFields,DOCUMENT_FORMATS} from "./templates";
describe("professional templates",()=>{
 it("provides 20 HR and 10 administration templates",()=>{expect(DOCUMENT_TEMPLATES.filter(t=>t.category==="HR & Employee Letters")).toHaveLength(20);expect(DOCUMENT_TEMPLATES.filter(t=>t.category==="Administration & Office Management")).toHaveLength(10);});
 for(const template of DOCUMENT_TEMPLATES)it(`${template.name} requires its own supplied facts`,()=>{expect(missingTemplateFields(template,{}).length).toBeGreaterThan(0);const data=Object.fromEntries(template.fields.map(f=>[f,"Supplied fact"]));expect(missingTemplateFields(template,data)).toEqual([]);});
 it("uses the ten requested document formats",()=>{expect(Object.keys(DOCUMENT_FORMATS)).toHaveLength(10);expect(DOCUMENT_FORMATS.MoU).toBe("Agreement Format");});
});
