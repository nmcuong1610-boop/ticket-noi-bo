export const TICKET_IMAGE_BYTES = 3 * 1024 * 1024;
export const TICKET_IMAGE_BUCKET = 'ticket-images';
export const TICKET_IMAGE_TYPES = {jpg:'image/jpeg',png:'image/png',webp:'image/webp'} as const;
export type TicketImageExtension = keyof typeof TICKET_IMAGE_TYPES;
