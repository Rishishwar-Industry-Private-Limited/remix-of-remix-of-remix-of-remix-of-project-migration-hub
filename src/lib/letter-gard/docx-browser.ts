import type { LetterRecord } from "./rules";
import { loadLetterheadArt, normaliseContact } from "@/lib/documents/letterhead";
export async function downloadLetterDocx(l:LetterRecord,withLetterhead=true) {
 const {Document,Packer,Paragraph,TextRun,ImageRun,Header,Footer,AlignmentType}=await import("docx");
 const text=(value:string,bold=false)=>new Paragraph({children:[new TextRun({text:value,bold,font:"Arial",size:22})],spacing:{after:140}});
 const contact=normaliseContact(l.status==="approved"?{name:l.verifier_name??"",designation:l.verifier_designation??"",email:l.verifier_email??"",phone:l.verifier_phone??""}:null);
 const header=withLetterhead?new Header({children:[new Paragraph({children:[new ImageRun({type:"png",data:Uint8Array.from(atob((await loadLetterheadArt()).split(",")[1]??""),c=>c.charCodeAt(0)),transformation:{width:794,height:1123},floating:{horizontalPosition:{relative:"page",offset:0},verticalPosition:{relative:"page",offset:0},behindDocument:true,allowOverlap:true}})]})]}):undefined;
 const children=[text(l.status==="approved"?"APPROVED":l.status==="revoked"?"REVOKED":"UNVERIFIED",true),text(`${l.letter_number??"DRAFT — NOT ISSUED"} · Reference: ${l.reference_number??"Not issued"}`),text(`Issue date: ${l.status==="approved"||l.status==="revoked"?l.issue_date:"On Admin approval"} · Release date: ${l.release_date??"On issue"}`),text(`To: ${l.party}`),text(l.recipient_address??""),text(l.title,true),text(l.salutation??"Dear Sir/Madam,"),...l.content.split("\n").map(line=>text(line)),text(l.closing_text??"Thanking you,")];
 if(l.status==="approved") {
  if(l.verifier_signature_image?.startsWith("data:image/png;base64,")) children.push(new Paragraph({children:[new ImageRun({type:"png",data:Uint8Array.from(atob(l.verifier_signature_image.split(",")[1]??""),c=>c.charCodeAt(0)),transformation:{width:180,height:55}})]}));
  children.push(text(l.verifier_name??"",true),text(l.verifier_designation??""),text(`Verification: ${l.verification_hash??""}`));
 }
 if(l.cc)children.push(text(`CC: ${l.cc}`));if(l.enclosures)children.push(text(`Enclosures: ${l.enclosures}`));
 const doc=new Document({sections:[{properties:{page:{size:{width:11906,height:16838},margin:{top:withLetterhead?2700:850,bottom:withLetterhead?2200:850,left:1000,right:1000}}},...(header?{headers:{default:header}}:{}),footers:{default:new Footer({children:[new Paragraph({alignment:AlignmentType.LEFT,children:[new TextRun({text:`${contact.phone} · ${contact.email}`,size:16})]})]})},children}]});
 const blob=await Packer.toBlob(doc); const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`${(l.letter_number??l.title).replace(/[^\w.-]/g,"_")}.docx`;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
