// Sets password and one-time codes for the admin page:  npm run admin-setup
// Everything is entered here in the terminal. Cloudflare only gets the hash of the password
// and the key of the authenticator app as secrets, nothing is written to a file.
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { findTotpStep, hashPassword, randomBytes, toBase32, toBase64 } from '../worker/crypto.js';

const DATABASE = 'sonnenpfad-platform';
const MIN_LENGTH = 12;

function wrangler(command, input) {
  // One string and a shell, because npx is a .cmd file on Windows. All commands are fixed texts.
  const result = spawnSync(`npx wrangler ${command}`, { input, encoding: 'utf8', shell: true });
  if (result.status !== 0) throw new Error(`wrangler ${command}\n${result.stderr.slice(-600)}`);
  return result.stdout;
}

const saveSecret = (name, value) => {
  wrangler(`versions secret put ${name}`, value);
  console.log(`${name} gespeichert`);
};

async function ask(question, { hidden = false } = {}) {
  if (hidden) process.stdout.write(question);
  const nowhere = new Writable({ write: (chunk, encoding, done) => done() });
  const terminal = createInterface({
    input: process.stdin,
    output: hidden ? nowhere : process.stdout,
    terminal: true,
  });
  const answer = await terminal.question(hidden ? '' : question);
  terminal.close();
  if (hidden) process.stdout.write('\n');
  return answer.trim();
}

async function choosePassword() {
  for (;;) {
    const password = await ask(`Neues Passwort (mindestens ${MIN_LENGTH} Zeichen): `, { hidden: true });
    const again = await ask('Noch einmal: ', { hidden: true });
    if (password.length < MIN_LENGTH) console.log('Das Passwort ist zu kurz.');
    else if (password !== again) console.log('Die beiden Eingaben sind verschieden.');
    else return password;
  }
}

async function connectAuthenticator() {
  const secret = toBase32(randomBytes(20));
  console.log(`
Lege in deiner Authenticator-App einen Eintrag an ("Schlüssel eingeben"):

  Name:       Sonnenpfad
  Schlüssel:  ${secret.match(/.{4}/g).join(' ')}
  Art:        zeitbasiert, 6 Ziffern, 30 Sekunden
`);
  while ((await findTotpStep(secret, await ask('Code aus der App: '), Date.now())) === null)
    console.log('Der Code passt nicht.');
  return secret;
}

// The token with which the routing server sends its report (ops/metrics/install.sh)
function readServerToken() {
  const command = 'sudo -n cat /etc/sonnenpfad-ops/token';
  const { status, stdout } = spawnSync('ssh', ['-o', 'BatchMode=yes', 'sonnenpfad-vm', command], {
    encoding: 'utf8',
  });
  return status === 0 && /^[0-9a-f]{32}\s*$/.test(stdout) ? stdout.trim() : null;
}

if (!/logged in/i.test(wrangler('whoami'))) throw new Error('Melde dich zuerst an: npx wrangler login');
wrangler(`d1 migrations apply ${DATABASE} --remote`, 'y\n');
console.log('Datenbank ist aktuell');

const password = await choosePassword();
const totpSecret = await connectAuthenticator();
saveSecret('ADMIN_PASSWORD_HASH', await hashPassword(password));
saveSecret('ADMIN_TOTP_SECRET', totpSecret);
saveSecret('ADMIN_SESSION_KEY', toBase64(randomBytes(32)));
const token = readServerToken();
if (token) saveSecret('OPS_TOKEN', token);
else console.log('OPS_TOKEN fehlt noch: Der Routing-Server ist nicht erreichbar.');
console.log('\nFertig. Die Werte gelten ab der nächsten Veröffentlichung.');
