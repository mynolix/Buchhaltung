import bcrypt from 'bcryptjs';

const ROUNDS = 12;

export function hashPassword(plain) {
  const pw = String(plain ?? '');
  if (pw.length < 8) throw new Error('Passwort muss mindestens 8 Zeichen haben');
  return bcrypt.hashSync(pw, ROUNDS);
}

export function verifyPassword(plain, hash) {
  if (!hash) return false;
  try {
    return bcrypt.compareSync(String(plain ?? ''), hash);
  } catch {
    return false;
  }
}
