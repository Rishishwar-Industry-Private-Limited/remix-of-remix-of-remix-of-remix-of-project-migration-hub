import { calculateScore } from './rules';
export async function recoverEndedExams(candidateId: string) {
 const {supabaseAdmin: db}=await import('@/integrations/supabase/client.server');
 const {data:sessions}=await db.from('exam_sessions').select('*').eq('candidate_id',candidateId).limit(2);
 for(const session of sessions ?? []) {
  if(!session.submission_reason && new Date(session.deadline).getTime()>Date.now()) continue;
  const {data:existing}=await db.from('practice_exam_results').select('id').eq('attempt_id',session.id).maybeSingle();
  if(existing) continue;
  const key=session.answer_key as {id:string;topic:string;correct:number}[];
  const answers=session.answers as {questionId:string;selectedOption:number}[];
  const map=new Map(answers.map(a=>[a.questionId,a.selectedOption]));
  const stats=new Map<string,{topic:string;correct:number;wrong:number;unanswered:number}>();
  let correct=0,wrong=0;
  for(const question of key) {
   let stat=stats.get(question.topic);if(!stat){stat={topic:question.topic,correct:0,wrong:0,unanswered:0};stats.set(question.topic,stat);}
   const answer=map.get(question.id);
   if(answer===undefined) stat.unanswered++;else if(answer===question.correct){stat.correct++;correct++;}else{stat.wrong++;wrong++;}
  }
  const scored=calculateScore(correct,wrong,key.length);
  const {data:evidence}=await db.from('exam_evidence').select('kind,path,mime,note,created_at').eq('session_id',session.id).limit(200);
  const {data: candidate}=await db.from('education_support_registrations').select('ack_number').eq('id',candidateId).maybeSingle();
  await db.from('practice_exam_results').insert({attempt_id:session.id,candidate_id:candidateId,registration_reference:candidate?.ack_number ?? '',exam_mode:session.exam_mode,primary_language:'en',secondary_language:'hi',total_questions:key.length,correct_answers:correct,wrong_answers:wrong,unanswered_questions:scored.unanswered,score:scored.score,answers,topic_stats:Array.from(stats.values()),proctoring_evidence:evidence ?? [],elapsed_seconds:Math.min(7200,Math.max(0,Math.round((Date.now()-new Date(session.started_at).getTime())/1000))),auto_submitted:true,submission_reason:session.submission_reason || 'Exam time completed.'});
 }
}
