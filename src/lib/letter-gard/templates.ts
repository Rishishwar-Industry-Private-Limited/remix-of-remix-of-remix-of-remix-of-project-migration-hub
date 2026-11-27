export const DOCUMENT_FORMATS = {
  "Letter": "A4 Formal Letter",
  "Notice": "Official Notice",
  "Circular": "Internal Circular",
  "Memo": "Office Memorandum",
  "Certificate": "Certificate Format",
  "Proposal": "Business Proposal",
  "MoU": "Agreement Format",
  "Resolution": "Board Resolution",
  "Report": "Formal Report",
  "Email": "Professional Email"
} as const;
export type DocumentType = keyof typeof DOCUMENT_FORMATS;
export type LetterTemplate = { name: string; category: string; documentType: DocumentType; fields: string[] };
export const DOCUMENT_TEMPLATES: LetterTemplate[] = [
  {
    "name": "Office Circular",
    "category": "Administration & Office Management",
    "documentType": "Circular",
    "fields": [
      "Applicable to",
      "Announcement details",
      "Effective date",
      "Instructions",
      "Contact person"
    ]
  },
  {
    "name": "Office Order",
    "category": "Administration & Office Management",
    "documentType": "Letter",
    "fields": [
      "Order type",
      "Employee / department",
      "Order details",
      "Assigned responsibilities",
      "Effective date",
      "Duration",
      "Reporting authority"
    ]
  },
  {
    "name": "Internal Memorandum (Memo)",
    "category": "Administration & Office Management",
    "documentType": "Memo",
    "fields": [
      "From",
      "To",
      "CC",
      "Memo purpose",
      "Main message",
      "Required action",
      "Response deadline"
    ]
  },
  {
    "name": "Meeting Invitation",
    "category": "Administration & Office Management",
    "documentType": "Letter",
    "fields": [
      "Meeting title",
      "Meeting date",
      "Start time",
      "End time",
      "Venue / online link",
      "Host",
      "Participants",
      "Agenda",
      "Preparation required",
      "RSVP deadline"
    ]
  },
  {
    "name": "Meeting Confirmation",
    "category": "Administration & Office Management",
    "documentType": "Letter",
    "fields": [
      "Meeting name",
      "Confirmation reference",
      "Meeting date",
      "Time",
      "Venue / link",
      "Participants",
      "Agenda",
      "Special instructions"
    ]
  },
  {
    "name": "Meeting Minutes Circulation (MoM)",
    "category": "Administration & Office Management",
    "documentType": "Report",
    "fields": [
      "Meeting title",
      "Meeting date",
      "Venue",
      "Chairperson",
      "Attendees",
      "Absentees",
      "Discussion points",
      "Decisions",
      "Action items / owner / deadline",
      "Prepared by"
    ]
  },
  {
    "name": "Policy Announcement",
    "category": "Administration & Office Management",
    "documentType": "Letter",
    "fields": [
      "Policy name",
      "New / revised policy",
      "Previous policy reference",
      "Policy objective",
      "Policy description",
      "Key rules",
      "Applicable departments",
      "Effective date",
      "Contact person"
    ]
  },
  {
    "name": "Holiday Notification",
    "category": "Administration & Office Management",
    "documentType": "Notice",
    "fields": [
      "Holiday name",
      "Holiday dates",
      "Holiday type",
      "Applicable locations",
      "Applicable departments",
      "Closure date",
      "Reopening date",
      "Special instructions"
    ]
  },
  {
    "name": "Office Relocation Notice",
    "category": "Administration & Office Management",
    "documentType": "Notice",
    "fields": [
      "Relocation reason",
      "Old office address",
      "New office address",
      "Relocation date",
      "Last working date at old office",
      "Operational date",
      "Applicable employees / departments"
    ]
  },
  {
    "name": "Asset Handover Letter",
    "category": "Administration & Office Management",
    "documentType": "Letter",
    "fields": [
      "Handover date",
      "Issue / return / transfer",
      "Employee ID",
      "Department",
      "Receiving person",
      "Assets / serial / quantity / condition / accessories",
      "Handover by",
      "Received by",
      "Verified by",
      "Remarks"
    ]
  },
  {
    "name": "Job Offer Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Designation",
      "Department",
      "Employment type",
      "Work location",
      "Joining date",
      "Annual CTC",
      "Salary structure",
      "Reporting manager",
      "Probation period",
      "Acceptance deadline",
      "Special conditions"
    ]
  },
  {
    "name": "Appointment Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Designation",
      "Department",
      "Joining date",
      "Annual CTC",
      "Salary structure",
      "Probation duration",
      "Notice period",
      "Working hours",
      "Reporting manager",
      "Employment terms",
      "Policy references"
    ]
  },
  {
    "name": "Employment Confirmation Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Joining date",
      "Probation completion date",
      "Confirmation date",
      "Designation",
      "Department",
      "Revised terms",
      "Reporting manager"
    ]
  },
  {
    "name": "Probation Extension Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Joining date",
      "Original probation end date",
      "Extension duration",
      "Revised probation end date",
      "Reasons",
      "Improvement areas",
      "Review date",
      "Reporting manager"
    ]
  },
  {
    "name": "Promotion Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Previous designation",
      "New designation",
      "Previous department",
      "New department",
      "Previous CTC",
      "Revised CTC",
      "Effective date",
      "New responsibilities",
      "Reporting manager"
    ]
  },
  {
    "name": "Salary Revision Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Previous salary structure",
      "Revised salary structure",
      "Previous CTC",
      "Revised CTC",
      "Reason for revision",
      "Effective date",
      "Salary annexure",
      "Payroll verification"
    ]
  },
  {
    "name": "Salary Increment Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Previous CTC",
      "Increment percentage",
      "Increment amount",
      "Revised CTC",
      "Effective date",
      "Appraisal period",
      "Performance remarks",
      "Payroll verification"
    ]
  },
  {
    "name": "Transfer Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Current department",
      "New department",
      "Current designation",
      "New designation",
      "Previous location",
      "New location",
      "Previous reporting manager",
      "New reporting manager",
      "Transfer type",
      "Transfer reason",
      "Effective date",
      "Relocation allowance",
      "Handover instructions"
    ]
  },
  {
    "name": "Warning Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Warning type",
      "Incident date",
      "Incident description",
      "Policy / rule reference",
      "Previous warnings",
      "Supporting evidence",
      "Required corrective action",
      "Response deadline"
    ]
  },
  {
    "name": "Show Cause Notice",
    "category": "HR & Employee Letters",
    "documentType": "Notice",
    "fields": [
      "Incident date",
      "Allegation category",
      "Detailed allegations",
      "Policy reference",
      "Supporting documents",
      "Explanation deadline",
      "Submission method",
      "Delivery details"
    ]
  },
  {
    "name": "Performance Improvement Plan (PIP) Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Performance review period",
      "Performance gaps",
      "Expected targets",
      "Measurement criteria / KPIs",
      "PIP start date",
      "PIP end date",
      "Review frequency",
      "Training / support",
      "Reporting manager",
      "Review outcome"
    ]
  },
  {
    "name": "Suspension Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Suspension type",
      "Reason / background",
      "Effective date",
      "Duration / review date",
      "Inquiry details",
      "Subsistence allowance",
      "Access restrictions",
      "Contact authority",
      "Authorization reference"
    ]
  },
  {
    "name": "Resignation Acceptance Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Resignation date",
      "Notice period",
      "Notice waiver approval",
      "Last working day",
      "Handover requirements",
      "Exit clearance"
    ]
  },
  {
    "name": "Relieving Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Joining date",
      "Resignation acceptance reference",
      "Last working day",
      "Exit clearance status",
      "Asset return status",
      "Knowledge transfer status",
      "Pending dues",
      "Relieving date"
    ]
  },
  {
    "name": "Experience Certificate",
    "category": "HR & Employee Letters",
    "documentType": "Certificate",
    "fields": [
      "Designation",
      "Department",
      "Employment start date",
      "Employment end date",
      "Employment type",
      "Key responsibilities",
      "Performance remarks"
    ]
  },
  {
    "name": "Termination Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Termination type",
      "Documented grounds",
      "Supporting records",
      "Policy / contract reference",
      "Notice period",
      "Notice pay",
      "Effective termination date",
      "Final settlement details",
      "Asset clearance",
      "HR review status",
      "Legal review status"
    ]
  },
  {
    "name": "Employee Appreciation Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Appreciation category",
      "Achievement / contribution",
      "Project / performance details",
      "Recognition period",
      "Appreciation message",
      "Award / reward"
    ]
  },
  {
    "name": "No Objection Certificate (NOC)",
    "category": "HR & Employee Letters",
    "documentType": "Certificate",
    "fields": [
      "Designation",
      "Department",
      "Employment status",
      "NOC purpose",
      "Validity period",
      "Special conditions",
      "Employee authorization"
    ]
  },
  {
    "name": "Salary Certificate",
    "category": "HR & Employee Letters",
    "documentType": "Certificate",
    "fields": [
      "Employment status",
      "Salary month / period",
      "Basic salary",
      "HRA",
      "Other allowances",
      "Gross salary",
      "Deductions",
      "Net salary",
      "Annual CTC",
      "Certificate purpose",
      "Payroll verification"
    ]
  },
  {
    "name": "Employment Verification Letter",
    "category": "HR & Employee Letters",
    "documentType": "Letter",
    "fields": [
      "Recipient organisation",
      "Verification purpose",
      "Designation",
      "Department",
      "Joining date",
      "Employment status",
      "Employment type",
      "Work location",
      "Authorized salary disclosure",
      "Verification contact",
      "Employee authorization"
    ]
  }
];
export const repeatableTemplateField = (name: string) => ["Agenda", "Participants", "Attendees", "Decisions", "Action items / owner / deadline", "Assets / serial / quantity / condition / accessories", "Holiday dates"].includes(name);
export function missingTemplateFields(template: LetterTemplate, values: Record<string,string>) { return template.fields.filter(field => !/remarks|optional|revised terms|previous warnings|reward|allowance|notice pay|waiver|absentees|previous policy|supporting|annexure|review outcome/i.test(field) && !values[field]?.trim()); }
