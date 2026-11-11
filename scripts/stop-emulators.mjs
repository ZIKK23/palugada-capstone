// Hentikan Firestore Emulator sisa dari `npm run test:rules`.
// Di Windows, proses Java emulator kadang tidak ikut berhenti sehingga port 8080
// tetap terpakai. Hanya proses emulator milik project demo-palugada yang dihentikan.
import { execSync } from 'node:child_process';

const MATCH = 'cloud-firestore-emulator';
const PROJECT = 'demo-palugada';

try {
  if (process.platform === 'win32') {
    execSync(
      'powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name=\'java.exe\'\\" | ' +
        `Where-Object { $_.CommandLine -like '*${MATCH}*${PROJECT}*' } | ` +
        'ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"',
      { stdio: 'ignore' },
    );
  } else {
    execSync(`pkill -f "${MATCH}.*${PROJECT}" || true`, { stdio: 'ignore' });
  }
} catch {
  // Tidak ada emulator sisa: tidak masalah.
}
