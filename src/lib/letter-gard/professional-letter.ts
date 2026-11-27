import { z } from "zod";

export const LETTER_CATEGORIES = [
  "Business Correspondence", "Official Communication", "Request Letter", "Application Letter",
  "Appointment Letter", "Offer Letter", "Authorization Letter", "Partnership Proposal",
  "Collaboration Letter", "Notice Letter", "Warning Letter", "Appreciation Letter",
  "Invitation Letter", "Resignation Acceptance Letter", "Experience Letter", "Relieving Letter",
  "Payment Reminder", "Payment Confirmation", "Complaint Letter", "Response to Official Communication",
  "Government Department Correspondence", "Employee Communication", "Vendor Communication",
  "Client Communication", "Custom Letter",
] as const;

export const professionalLetterInputSchema = z.object({
  category: z.string().trim().min(2).max(120),
  letterType: z.string().trim().min(2).max(120),
  language: z.enum(["English", "Hindi", "Hinglish"]),
  tone: z.enum(["Professional", "Formal", "Corporate", "Legal", "Polite", "Government Official"]),
  format: z.enum(["Standard Letter", "Official Letter", "Business Letter"]),
  senderName: z.string().trim().min(2).max(120),
  senderDesignation: z.string().trim().max(120),
  organisationName: z.string().trim().min(2).max(200),
  officeAddress: z.string().trim().max(1000),
  email: z.string().trim().max(250),
  phone: z.string().trim().max(60),
  website: z.string().trim().max(250),
  letterDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  recipientName: z.string().trim().min(2).max(160),
  recipientDesignation: z.string().trim().max(120),
  recipientOrganisation: z.string().trim().max(200),
  recipientAddress: z.string().trim().max(2000),
  recipientEmail: z.string().trim().max(250),
  recipientPhone: z.string().trim().max(60),
  subject: z.string().trim().max(250),
  purpose: z.string().trim().min(3).max(3000),
  mainMessage: z.string().trim().min(10).max(12000),
  importantInformation: z.string().trim().max(5000),
  supportingDetails: z.string().trim().max(5000),
  requestedAction: z.string().trim().max(3000),
  deadline: z.string().trim().max(30),
  additionalInstructions: z.string().trim().max(3000),
});

export type ProfessionalLetterInput = z.infer<typeof professionalLetterInputSchema>;
export type GeneratedLetter = { subject: string; salutation: string; body: string; closing: string };

export function defaultProfessionalLetter(contact: { name: string; designation: string; email: string; phone: string }): ProfessionalLetterInput {
  return {
    category: "Official Communication", letterType: "Official letter", language: "English",
    tone: "Professional", format: "Official Letter", senderName: contact.name,
    senderDesignation: contact.designation, organisationName: "Riloyd Business Research & Development Services",
    officeAddress: "162, Mahadaji Nagar, Shivpuri Link Road, Lashkar, Gird, Gwalior, Madhya Pradesh – 474001",
    email: contact.email, phone: contact.phone, website: "www.riloyd.in",
    letterDate: new Date().toISOString().slice(0, 10), recipientName: "", recipientDesignation: "",
    recipientOrganisation: "", recipientAddress: "", recipientEmail: "", recipientPhone: "", subject: "", purpose: "",
    mainMessage: "", importantInformation: "", supportingDetails: "", requestedAction: "", deadline: "",
    additionalInstructions: "",
  };
}

export function professionalDetails(input: ProfessionalLetterInput) {
  return Object.fromEntries(Object.entries(input).map(([key, value]) => [key, value])) as Record<string, string>;
}
