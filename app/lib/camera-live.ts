// Live camera channel (Supabase Realtime broadcast). These values are public by design:
// the publishable key only allows what the project's public settings allow.
export const SUPABASE_PUBLIC_URL = "https://pmtdhdkqpvuuobcltjap.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_0Oz60T33j9JwrTYAX7KR5w_ibtDa0Qw";

export const cameraChannel = (systemId: string) => `camera-${systemId}`;
export const FRAME_EVENT = "frame";
