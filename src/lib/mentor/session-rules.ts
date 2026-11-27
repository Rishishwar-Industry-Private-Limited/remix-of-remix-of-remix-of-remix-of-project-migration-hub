export function automaticMentorMeetingLink(id: string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error('A secure session identifier is required.');
  return `https://meet.jit.si/riloyd-mentor-${id}`;
}

export function canSubmitSessionFeedback(session: { status: string; rating: number | null }, side: string, rating: number, feedback: string) {
  return side === 'startup' && session.status === 'completed' && session.rating === null && Number.isInteger(rating) && rating >= 1 && rating <= 5 && feedback.length <= 2000;
}
