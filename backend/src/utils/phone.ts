/** A Ghana mobile number as 0XXXXXXXXX, however it was typed, or null if it isn't one. */
export function localGhanaPhone(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, '').replace(/^(\+|00)/, '');
  const local = digits.startsWith('233') ? `0${digits.slice(3).replace(/^0/, '')}` : digits;
  return /^0[25]\d{8}$/.test(local) ? local : null;
}
