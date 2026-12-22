import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const androidHome = process.env.ANDROID_HOME ?? path.join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');
const adb = path.join(androidHome, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const appId = 'com.examforge.app';
const sample = JSON.parse(
  readFileSync(path.join(process.cwd(), 'public', 'samples', 'sample-general-knowledge.json'), 'utf8'),
);

const cloudConfig = (() => {
  const source = readFileSync(path.join(process.cwd(), 'src', 'config', 'cloud.ts'), 'utf8');
  const url = /EMBEDDED_SUPABASE_URL = '([^']+)'/.exec(source)?.[1];
  const key = /EMBEDDED_SUPABASE_ANON_KEY = '([^']+)'/.exec(source)?.[1];
  return url && key ? { url, key } : null;
})();

async function fetchCloudSnapshot(username) {
  if (!cloudConfig) return null;
  const response = await fetch(
    `${cloudConfig.url}/rest/v1/profile_backups?username=eq.${encodeURIComponent(username)}&select=username,snapshot,updated_at`,
    { headers: { apikey: cloudConfig.key, Authorization: `Bearer ${cloudConfig.key}` } },
  );
  if (!response.ok) throw new Error(`Cloud snapshot lookup failed (${response.status})`);
  return (await response.json())[0] ?? null;
}

async function deleteCloudSnapshot(username) {
  if (!cloudConfig) return;
  const response = await fetch(
    `${cloudConfig.url}/rest/v1/profile_backups?username=eq.${encodeURIComponent(username)}`,
    {
      method: 'DELETE',
      headers: {
        apikey: cloudConfig.key,
        Authorization: `Bearer ${cloudConfig.key}`,
        Prefer: 'return=minimal',
      },
    },
  );
  if (!response.ok) throw new Error(`Cloud snapshot cleanup failed (${response.status})`);
}

function shell(args) {
  return execFileSync(adb, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function appPid() {
  try {
    return shell(['shell', 'pidof', appId]);
  } catch {
    return '';
  }
}

async function connect() {
  const deadline = Date.now() + 30_000;
  let targets;
  while (Date.now() < deadline) {
    try {
      targets = await (await fetch('http://127.0.0.1:9222/json')).json();
      if (targets.some((target) => target.url.startsWith('https://localhost'))) break;
    } catch {
      // WebView debug socket is not ready yet.
    }
    await sleep(500);
  }
  const target = targets?.find((candidate) => candidate.url.startsWith('https://localhost'));
  if (!target) throw new Error('Android WebView debug target was not available');

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 1;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (typeof message.id !== 'number') return;
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message));
    else waiter.resolve(message.result);
  };
  socket.onclose = () => {
    for (const waiter of pending.values()) waiter.reject(new Error('CDP socket closed'));
    pending.clear();
  };

  function send(method, params = {}) {
    const id = nextId++;
    socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  }

  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? 'Evaluation failed');
    }
    return result.result?.value;
  }

  return { evaluate, close: () => socket.close() };
}

async function waitFor(cdp, expression, description, timeout = 20_000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await cdp.evaluate(expression);
      if (last) return last;
    } catch (error) {
      last = error.message;
    }
    await sleep(300);
  }
  const body = await cdp.evaluate('document.body.innerText.slice(0, 700)').catch(() => '');
  throw new Error(`Timed out waiting for ${description} (last: ${last})\n${body}`);
}

function clicks(label) {
  return `(() => {
    const node = [...document.querySelectorAll('button,a')].find(
      (element) => element.textContent.trim() === ${JSON.stringify(label)},
    );
    if (!node) return false;
    node.click();
    return true;
  })()`;
}

function setInput(selector, value) {
  return `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return false;
    const prototype = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, ${JSON.stringify(value)});
    element.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`;
}

async function launch() {
  const started = shell(['shell', 'am', 'start', '-W', '-n', `${appId}/.MainActivity`]);
  const status = started.split(/\r?\n/).filter((line) => /Status|Error|Warning/.test(line)).join(' | ');
  const deadline = Date.now() + 20_000;
  let pid = '';
  while (Date.now() < deadline) {
    await sleep(500);
    pid = appPid();
    if (pid) break;
  }
  if (!pid) throw new Error(`App did not stay running (${status || 'no launch status'})`);
  // Let the WebView create its DevTools socket before forwarding.
  await sleep(1500);
  shell(['forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`]);
  return connect();
}

async function main() {
  const checks = [];
  const pass = (name, detail = '') => {
    checks.push({ name, detail });
    console.log(`PASS ${name}${detail ? ` - ${detail}` : ''}`);
  };

  try {
    shell(['shell', 'pm', 'clear', appId]);
  } catch {
    // The package may not be installed yet.
  }
  const apk =
    process.env.EXAMFORGE_APK ??
    path.join(
      process.cwd(),
      'android',
      'app',
      'build',
      'outputs',
      'apk',
      'debug',
      'app-debug.apk',
    );
  if (existsSync(apk)) {
    try {
      shell(['install', '-r', apk]);
    } catch {
      // Debug and release APKs use different signing keys, so switching build types
      // requires a clean uninstall on the disposable emulator.
      try {
        shell(['uninstall', appId]);
      } catch {
        // The package may not be installed yet.
      }
      shell(['install', apk]);
    }
    await sleep(1000);
  }
  shell(['shell', 'pm', 'clear', appId]);
  await deleteCloudSnapshot('android-tester');
  let cdp = await launch();

  await waitFor(
    cdp,
    `document.body.innerText.includes('Welcome back') || document.body.innerText.includes('Choose a local profile') || document.body.innerText.includes('Create password account')`,
    'sign-in screen',
  );
  pass('app launches to auth screen');

  await cdp.evaluate(`location.hash = '#/register'`);
  await waitFor(cdp, `document.body.innerText.includes('Create password account')`, 'registration screen');
  await cdp.evaluate(`
    (() => {
      const set = (selector, value) => {
        const element = document.querySelector(selector);
        const prototype = element instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
        element.dispatchEvent(new Event('input', { bubbles: true }));
      };
       set('#identifier', 'android-tester');
       set('#email', 'android@example.test');
       set('#password', 'Android-Smoke-Pass-1');
       set('#confirm-password', 'Android-Smoke-Pass-1');
      document.querySelector('form').requestSubmit();
    })()
  `);
  await waitFor(cdp, `document.body.innerText.includes('Welcome back, android-tester')`, 'dashboard after registration');
  pass('local account registered and signed in');

  if (cloudConfig) {
    let cloudRow = null;
    const cloudDeadline = Date.now() + 20_000;
    while (Date.now() < cloudDeadline) {
      cloudRow = await fetchCloudSnapshot('android-tester');
      if (cloudRow) break;
      await sleep(500);
    }
    if (!cloudRow) throw new Error('Profile snapshot was not uploaded to the cloud database');
    const snapshotHeader = Buffer.from(cloudRow.snapshot, 'base64').subarray(0, 16).toString('latin1');
    if (snapshotHeader !== 'SQLite format 3\u0000') {
      throw new Error('Cloud snapshot is not a SQLite database image');
    }
    pass('profile snapshot uploaded to the embedded cloud database', `updated ${cloudRow.updated_at}`);
  }

  await cdp.evaluate(`location.hash = '#/import'`);
  await waitFor(cdp, `document.body.innerText.includes('Import a test')`, 'import screen');
  await waitFor(cdp, `Boolean(document.querySelector('#test-json'))`, 'import textarea');
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const applied = await cdp.evaluate(setInput('#test-json', JSON.stringify(sample)));
    if (!applied) throw new Error('Import textarea disappeared');
    await sleep(400);
    const pastedLength = await cdp.evaluate(`document.querySelector('#test-json').value.length`);
    if (pastedLength > 100) break;
    if (attempt === 2) throw new Error('Sample JSON did not reach the textarea');
  }
  await cdp.evaluate(clicks('Validate and preview'));
  await waitFor(cdp, `document.body.innerText.includes('General Knowledge Sampler') && document.body.innerText.includes('Preview')`, 'import preview');
  await cdp.evaluate(clicks('Import test'));
  await waitFor(cdp, `document.body.innerText.includes('Test imported successfully')`, 'import success');
  pass('versioned JSON import validated and stored');

  await cdp.evaluate(`location.hash = '#/settings'`);
  await waitFor(cdp, `document.body.innerText.includes('Export backup')`, 'settings export control');
  await cdp.evaluate(clicks('Export backup'));
  await sleep(2500);
  const topActivity = shell(['shell', 'dumpsys', 'activity', 'activities']);
  if (!/ChooserActivity|ResolverActivity|AndroidShareSheet/i.test(topActivity)) {
    throw new Error('Android system share sheet did not open for the portable backup');
  }
  let cachedBackup;
  try {
    cachedBackup = shell(['shell', 'run-as', appId, 'ls', 'cache']).split(/\r?\n/).find((name) =>
      name.startsWith('examforge-backup-'),
    );
  } catch {
    // Release APKs are not debuggable; the share sheet itself is the verification there.
  }
  shell(['shell', 'input', 'keyevent', '4']);
  await sleep(1000);
  await waitFor(cdp, `document.body.innerText.includes('Local database and backup')`, 'settings after share sheet');
  pass(
    'portable backup written to app cache and handed to the system share sheet',
    cachedBackup ?? 'cache file not inspectable on release build',
  );

  await cdp.evaluate(`location.hash = '#/tests'`);
  await waitFor(cdp, `document.body.innerText.includes('Test library')`, 'test library');
  await cdp.evaluate(`document.querySelector('a[href^="#/tests/"]').click()`);
  await waitFor(cdp, `document.body.innerText.includes('General Knowledge Sampler') && document.body.innerText.includes('Start test')`, 'test detail');
  await cdp.evaluate(clicks('Start test'));
  await waitFor(cdp, `location.hash.startsWith('#/exam/') && document.body.innerText.includes('Question 1 of 8')`, 'exam question 1');
  pass('exam started from native library');

  await cdp.evaluate(`document.querySelector('input[type="radio"]').click()`);
  await waitFor(cdp, `document.body.innerText.includes('1 answered')`, 'selected answer reflected in progress');
  await cdp.evaluate(clicks('Save & Next'));
  await waitFor(cdp, `document.body.innerText.includes('Question 2 of 8')`, 'exam question 2');
  await waitFor(cdp, `document.body.innerText.includes('All changes stored')`, 'answer and index persisted');
  pass('answer saved and navigation moved to question 2');

  shell(['shell', 'am', 'force-stop', appId]);
  await sleep(1500);
  cdp.close();
  cdp = await launch();
  await waitFor(cdp, `document.body.innerText.includes('Welcome back, android-tester')`, 'restored session after force-stop');
  await waitFor(cdp, `document.body.innerText.includes('Resume an interrupted attempt')`, 'resume card after force-stop');
  pass('session and attempt survived force-stop');

  await cdp.evaluate(clicks('Resume'));
  await waitFor(cdp, `document.body.innerText.includes('Question 2 of 8')`, 'restored question index');
  pass('resume restored persisted question index');

  await cdp.evaluate(clicks('Submit test'));
  await waitFor(cdp, `document.body.innerText.includes('Submit this attempt?')`, 'submit confirmation');
  await cdp.evaluate(clicks('Submit final attempt'));
  await waitFor(cdp, `location.hash.startsWith('#/results/')`, 'results route');
  await waitFor(cdp, `document.body.innerText.includes('Result') || document.body.innerText.includes('Score')`, 'result screen');
  const resultText = await cdp.evaluate(`document.body.innerText.slice(0, 400)`);
  pass('manual submission produced an immutable result', resultText.split('\n').slice(0, 3).join(' | '));

  shell(['shell', 'am', 'force-stop', appId]);
  await sleep(1200);
  cdp.close();
  cdp = await launch();
  await waitFor(cdp, `document.body.innerText.includes('Welcome back, android-tester')`, 'dashboard after result restart');
  await cdp.evaluate(`location.hash = '#/history'`);
  await waitFor(cdp, `document.body.innerText.includes('Attempt history')`, 'history screen');
  await waitFor(cdp, `document.body.innerText.includes('General Knowledge Sampler')`, 'history row after restart');
  pass('submitted result remains visible after restart');

  let debuggable = true;
  try {
    shell(['shell', 'run-as', appId, 'true']);
  } catch {
    debuggable = false;
  }
  if (!debuggable) {
    cdp.close();
    shell(['shell', 'am', 'force-stop', appId]);
    await sleep(1000);
    await deleteCloudSnapshot('android-tester');
    console.log(
      'SKIP IndexedDB inspection (release APKs are not debuggable; run against the debug APK for this check)',
    );
    console.log(`\n${checks.length} Android smoke checks passed.`);
    return;
  }

  const indexedDb = await cdp.evaluate(`(async () => {
    const request = indexedDB.open('examforge', 1);
    const database = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const bytes = await new Promise((resolve, reject) => {
      const transaction = database.transaction('sqlite', 'readonly');
      const get = transaction.objectStore('sqlite').get('primary');
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => reject(get.error);
    });
    database.close();
    if (!bytes) return null;
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let binary = '';
    for (let index = 0; index < data.length; index += 1) binary += String.fromCharCode(data[index]);
    return { length: data.length, header: String.fromCharCode(...data.slice(0, 16)), base64: btoa(binary) };
  })()`);
  if (!indexedDb || indexedDb.header !== 'SQLite format 3\u0000') {
    throw new Error('The Android WebView IndexedDB did not contain a SQLite database image');
  }

  cdp.close();
  shell(['shell', 'am', 'force-stop', appId]);
  await sleep(1000);
  await deleteCloudSnapshot('android-tester');

  const databasePath = path.join(process.env.TEMP ?? '.', 'examforge-android-smoke.db');
  const journalPath = `${databasePath}-journal`;
  for (const local of [databasePath, journalPath]) {
    if (existsSync(local)) unlinkSync(local);
  }
  writeFileSync(databasePath, Buffer.from(indexedDb.base64, 'base64'));

  const database = new Database(databasePath);
  try {
    const user = database
      .prepare('SELECT username, role, password_hash AS passwordHash FROM users')
      .get();
    const attempt = database
      .prepare('SELECT status, submitted_via AS submittedVia, current_question_index AS currentIndex FROM test_attempts')
      .get();
    const result = database
      .prepare('SELECT correct_count AS correct, incorrect_count AS incorrect, unanswered_count AS unanswered FROM attempt_results')
      .get();
    const answer = database
      .prepare(
        `SELECT a.answer_json AS answerJson
         FROM attempt_answers a
         JOIN questions q ON q.id = a.question_id
         WHERE q.order_index = 0`,
      )
      .get();
    const versions = database.prepare('SELECT count(*) AS count FROM test_versions').get();
    if (user?.username !== 'android-tester' || user.role !== 'student') {
      throw new Error(`Unexpected IndexedDB user row: ${JSON.stringify(user)}`);
    }
    if (!String(user.passwordHash).startsWith('pbkdf2')) {
      throw new Error('Stored password hash is not PBKDF2');
    }
    if (attempt?.status !== 'submitted' || attempt.submittedVia !== 'manual') {
      throw new Error(`Unexpected IndexedDB attempt row: ${JSON.stringify(attempt)}`);
    }
    if (!answer?.answerJson) throw new Error('IndexedDB answer row is empty');
    if (versions?.count !== 1) throw new Error('IndexedDB test version count is not 1');
    pass(
      'IndexedDB-backed SQLite holds PBKDF2 hash, immutable version, answer, and submitted result',
      `bytes=${indexedDb.length} correct=${result.correct} incorrect=${result.incorrect} unanswered=${result.unanswered} index=${attempt.currentIndex}`,
    );
  } finally {
    database.close();
    for (const local of [databasePath, journalPath]) {
      if (existsSync(local)) unlinkSync(local);
    }
  }

  console.log(`\n${checks.length} Android smoke checks passed.`);
}

main().catch(async (error) => {
  console.error(error);
  await deleteCloudSnapshot('android-tester').catch(() => undefined);
  process.exit(1);
});
