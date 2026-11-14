export const OTP_CODE_LENGTH = 4;

export function resolveOtpCodeLength(response) {
  if (response?.code_length == null) return OTP_CODE_LENGTH;
  return Number(response.code_length) === OTP_CODE_LENGTH ? OTP_CODE_LENGTH : null;
}
