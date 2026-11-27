import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export type LetterEmployee = { user_id:string; full_name:string; employee_code:string; department:string; designation:string; joining_date:string|null; employment_type:string; work_location:string; status:string; monthly_gross:number|null; basic:number|null; hra:number|null; deductions:number|null; net_pay:number|null };
export const getLetterEmployeesFn = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async({context}):Promise<LetterEmployee[]>=>{
 const {data:allowed,error}=await context.supabase.rpc("letter_gard_hr");
 if(error||!allowed)throw new Error("HR or Admin required");
 const {data:employees,error:e}=await context.supabase.from("hr_employee_master").select("user_id,full_name,employee_code,department,designation,joining_date,employment_type,work_location,status").order("full_name").limit(500);
 if(e)throw new Error(e.message);
 const ids=(employees??[]).map(e=>e.user_id);
 if(!ids.length)return [];
 const {data:salary,error:s}=await context.supabase.from("hr_salary_structures").select("user_id,monthly_gross,basic,hra,deductions,net_pay").in("user_id",ids).limit(500);
 if(s)throw new Error(s.message);
 return (employees??[]).map(e=>({...e,monthly_gross:null,basic:null,hra:null,deductions:null,net_pay:null,...salary?.find(s=>s.user_id===e.user_id)})) as LetterEmployee[];
});
