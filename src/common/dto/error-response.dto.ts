/**
 * Uniform, non-sensitive error envelope (§3.1).
 * NEVER carries stack traces, tokens, or secrets — only a short code + message.
 */
export interface ErrorResponseDto {
  error: string;
  message: string;
  ticket_id?: string;
}
