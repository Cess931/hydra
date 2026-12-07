// Live camera channel (Supabase Realtime broadcast). These values are public by design:
// the publishable key only allows what the project's public settings allow.
export const SUPABASE_PUBLIC_URL = "https://lvypwjcqekobdyqegeoq.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_3imtf2c01zZbOSYsccuvGw_XBS3Z2hM";

export const cameraChannel = (systemId: string) => `camera-${systemId}`;
export const FRAME_EVENT = "frame";
export const INFO_EVENT = "info";
export type CameraInfo = { cameraIp: string; laptopIp: string; fps: number; width?: number; height?: number; t: number };
