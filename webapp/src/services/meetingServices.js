import api from "./api";

// Create a Zoom meeting through volunteer backend endpoint.
export const createZoomMeeting = async (meetingPayload) => {
  const response = await api.post("/0.0.1/meetings", meetingPayload);
  // Backend wraps payload in SaayamResponse { success, statusCode, data, ... }
  return response.data?.data ?? response.data;
};

// Deprecated: backend now persists meeting details in the same create endpoint.
export const storeMeetingDetails = async (meetingDetails) => meetingDetails;
