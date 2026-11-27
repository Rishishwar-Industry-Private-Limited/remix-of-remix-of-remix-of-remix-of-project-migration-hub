import { describe, expect, it } from 'vitest';
import { automaticMentorMeetingLink, canSubmitSessionFeedback } from './session-rules';

describe('Mentor meetings and CSAT', () => {
  it('creates an HTTPS meeting room unique to the session', () => {
    const id = '123e4567-e89b-42d3-a456-426614174000';
    expect(automaticMentorMeetingLink(id)).toBe(`https://meet.jit.si/riloyd-mentor-${id}`);
  });
  it('allows the startup to rate a completed unrated session once', () => {
    expect(canSubmitSessionFeedback({ status: 'completed', rating: null }, 'startup', 5, 'Clear action plan')).toBe(true);
  });
  it('does not allow mentors, early ratings, repeated ratings or invalid scores', () => {
    expect(canSubmitSessionFeedback({ status: 'completed', rating: null }, 'mentor', 5, '')).toBe(false);
    expect(canSubmitSessionFeedback({ status: 'scheduled', rating: null }, 'startup', 5, '')).toBe(false);
    expect(canSubmitSessionFeedback({ status: 'completed', rating: 4 }, 'startup', 5, '')).toBe(false);
    expect(canSubmitSessionFeedback({ status: 'completed', rating: null }, 'startup', 6, '')).toBe(false);
  });
});
