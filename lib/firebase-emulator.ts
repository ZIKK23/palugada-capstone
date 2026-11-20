type Emulator = 'FIRESTORE_EMULATOR_HOST' | 'FIREBASE_AUTH_EMULATOR_HOST';

export function emulatorHost(name: Emulator) {
  if (process.env.NODE_ENV !== 'development' || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== 'demo-palugada') return undefined;
  const host = process.env[name];
  if (!host || !/^127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(host)) throw new Error(`Atur ${name} ke alamat emulator lokal.`);
  return host;
}
