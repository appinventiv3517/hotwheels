import { randomBytes } from 'node:crypto';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@turbo/shared';

export function roomCode(exists: (c: string) => boolean): string {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const bytes = randomBytes(ROOM_CODE_LENGTH);
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    if (!exists(code)) return code;
  }
  throw new Error('Unable to allocate room code');
}
export const shortId = (prefix = 'p') => `${prefix}_${randomBytes(5).toString('hex')}`;
