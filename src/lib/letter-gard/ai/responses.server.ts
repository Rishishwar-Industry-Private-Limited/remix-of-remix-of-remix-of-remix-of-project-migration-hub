import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";
import { z } from "zod";
import type { ProfessionalLetterInput } from "../professional-letter";
import { getLovableAiGatewayRunId } from "./run-id";
const schema=z.object({subject:z.string(),salutation:z.string(),body:z.string(),closing:z.string()});
async function write(request:Request,instructions:string,prompt:string) {
 try {
  const runId=getLovableAiGatewayRunId(request);
  const stream=await streamResponse({model:"openai/gpt-6-astra",instructions,input:[{role:"user",content:prompt}],reasoning:{effort:"low",summary:"auto"},include:["reasoning.encrypted_content"],text:{format:{type:"json_schema",name:"professional_letter",strict:true,schema:{type:"object",properties:{subject:{type:"string"},salutation:{type:"string"},body:{type:"string"},closing:{type:"string"}},required:["subject","salutation","body","closing"],additionalProperties:false}}}},{signal:request.signal,...(runId?{runId}:{})});
  let text="";
  for await(const event of stream) {
   if(event.type==="response.output_text.delta")text+=event.delta;
   if(event.type==="response.refusal.delta")throw new Error("AI could not assist with this letter. Your original content is unchanged.");
  }
  const output=schema.parse(JSON.parse(text));
  return {subject:output.subject.trim().slice(0,250),salutation:output.salutation.trim().slice(0,250),body:output.body.trim().slice(0,100000),closing:output.closing.trim().slice(0,250)};
 }catch(error){
  if(error instanceof GatewayError){console.error("Letter AI failed",{code:error.code,ids:error.ids});throw new Error("AI letter writing is unavailable right now. Your entered details are unchanged.");}
  throw error;
 }
}
export async function generateProfessionalLetter(request:Request,input:ProfessionalLetterInput) {
 return write(request,"Write professional Indian business and official documents using only supplied facts. Never invent names, dates, policies, legal provisions, amounts, approval, guilt or commitments. Return subject, salutation, complete body and closing only. Preserve paragraph breaks. Do not include addresses, signatures, reference numbers or markdown.",`Language: ${input.language}. Tone: ${input.tone}. Format: ${input.format}.\nCategory: ${input.category}\nType: ${input.letterType}\nSender: ${input.senderName}, ${input.senderDesignation}, ${input.organisationName}\nRecipient: ${input.recipientName}, ${input.recipientDesignation}, ${input.recipientOrganisation}\nSubject: ${input.subject}\nPurpose: ${input.purpose}\nMain message: ${input.mainMessage}\nImportant facts: ${input.importantInformation}\nSupporting details: ${input.supportingDetails}\nAction: ${input.requestedAction}\nDeadline: ${input.deadline}\nInstructions: ${input.additionalInstructions}`);
}
export async function rewriteProfessionalLetter(request:Request,input:{subject:string;salutation:string;body:string;closing:string;language:"English"|"Hindi"|"Hinglish";tone:string;mode:"improve"|"translate";targetLanguage:"English"|"Hindi"|"Hinglish"}) {
 const action=input.mode==="translate"?`Translate from ${input.language} into ${input.targetLanguage}.`:`Improve grammar and professionalism in ${input.language}, ${input.tone} tone.`;
 return write(request,"You are a careful professional letter editor. Keep all facts, names, dates, amounts, commitments and references unchanged. Do not add approvals or signature blocks. Return subject, salutation, body and closing only.",`${action}\nSubject: ${input.subject}\nSalutation: ${input.salutation}\nBody:\n${input.body}\nClosing: ${input.closing}`);
}
