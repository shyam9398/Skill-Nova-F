import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function startPreviewServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      process.execPath,
      ['node_modules/vite/bin/vite.js', 'preview', '--config', 'frontend/vite.config.ts', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(proc);
      }
    }, 4000);

    proc.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      if (!settled && text.includes(String(PORT))) {
        settled = true;
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

async function run() {
  const serverProc = await startPreviewServer();
  const cachedShell = path.join(
    process.env.LOCALAPPDATA || '',
    'ms-playwright',
    'chromium_headless_shell-1259',
    'chrome-headless-shell-win64',
    'chrome-headless-shell.exe'
  );
  const browser = await chromium.launch({
    headless: true,
    ...(fs.existsSync(cachedShell) ? { executablePath: cachedShell } : {}),
  });

  const results = {
    ui: { passed: 0, failed: 0, details: [] },
    python: { passed: 0, failed: 0, details: [] },
    consoleErrors: [],
  };

  try {
    // =========================================================================
    // PART A: UI, Theme, Access Request Modal & Responsiveness Tests
    // =========================================================================
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => results.consoleErrors.push(`pageerror: ${err.message}`));

    async function checkUi(name, fn) {
      console.log(`[UI] Running: ${name}`);
      try {
        await fn();
        results.ui.passed += 1;
        results.ui.details.push(`PASS: ${name}`);
      } catch (err) {
        results.ui.failed += 1;
        results.ui.details.push(`FAIL: ${name} -> ${err.message}`);
      }
    }

    await checkUi('Landing page loads without removed decorative labels or horizontal overflow (Desktop)', async () => {
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(800);
      const bodyText = await page.locator('body').innerText();
      for (const forbidden of [
        'Premier Engineering Education',
        'INDUSTRY CERTIFICATION COHORTS',
        'ACADEMIC BLUEPRINT',
        'STUDENT INNOVATION HUB',
        'FOUNDATIONAL COMMITMENT',
      ]) {
        assert.equal(bodyText.includes(forbidden), false, `Forbidden label still visible: ${forbidden}`);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflow, false, 'Horizontal overflow detected on Desktop');
    });

    await checkUi('Theme toggle on Landing page persists to Student Login and has no duplicate theme/Admin Portal buttons', async () => {
      const themeBtn = page.locator('button[aria-label="Toggle theme"]').first();
      await themeBtn.click();
      await page.waitForTimeout(200);
      const isDarkAfterLandingToggle = await page.evaluate(() => document.documentElement.classList.contains('dark'));
      assert.equal(isDarkAfterLandingToggle, true, 'Dark theme did not activate on Landing page');

      await page.goto(`${BASE_URL}/student/login`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(400);
      const isDarkOnLogin = await page.evaluate(() => document.documentElement.classList.contains('dark'));
      assert.equal(isDarkOnLogin, true, 'Dark theme did not persist to Student Login');

      const loginThemeBtns = await page.locator('button[aria-label="Toggle theme"]').count();
      assert.equal(loginThemeBtns, 0, 'Duplicate theme toggle found on Student Login');

      const adminPortalLinks = await page.locator('a:has-text("Admin Portal")').count();
      assert.equal(adminPortalLinks, 0, 'Admin Portal link still present on Student Login');

      const backBtn = page.locator('button[aria-label="Go back"]');
      assert.equal(await backBtn.count(), 1, 'Back button missing on Student Login');
      await backBtn.click();
      await page.waitForTimeout(300);
      assert.equal(new URL(page.url()).pathname, '/', 'Back button on Student Login did not navigate to /');

      await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(300);
      const studentPortalLinks = await page.locator('a:has-text("Student Portal")').count();
      assert.equal(studentPortalLinks, 0, 'Student Portal link still present on Admin Login');
      assert.equal(await page.locator('button[aria-label="Go back"]').count(), 1, 'Back button missing on Admin Login');
    });

    await checkUi('Student Access Request Modal opens without Institutional Enrollment tag and validates username/password', async () => {
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(500);
      await page.locator('button:has-text("Request Student Access")').first().click();
      await page.waitForTimeout(300);

      const modalText = await page.locator('body').innerText();
      assert.equal(modalText.includes('INSTITUTIONAL ENROLLMENT'), false, 'INSTITUTIONAL ENROLLMENT tag still visible');
      assert.equal(modalText.includes('Step 1: Join Official WhatsApp Community'), true, 'Step 1 missing');
      assert.equal(modalText.includes('Step 2: Official Payment Information'), true, 'Step 2 missing');
      assert.equal(modalText.includes('Step 3: Student Registration & Payment Verification'), true, 'Step 3 missing');

      const usernameInput = page.locator('input[placeholder*="mohancharan27"]');
      await usernameInput.fill('Mohan Charan');
      const normalizedVal = await usernameInput.inputValue();
      assert.equal(normalizedVal, 'mohancharan', `Expected lowercase no-space username, got "${normalizedVal}"`);
    });

    for (const vp of [
      { name: 'Tablet', width: 768, height: 1024 },
      { name: 'Mobile', width: 390, height: 844 },
    ]) {
      await checkUi(`No horizontal overflow on Landing & Student Login (${vp.name})`, async () => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);
        const overflowLanding = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        assert.equal(overflowLanding, false, `Horizontal overflow on Landing (${vp.name})`);

        await page.goto(`${BASE_URL}/student/login`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);
        const overflowLogin = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        assert.equal(overflowLogin, false, `Horizontal overflow on Student Login (${vp.name})`);
      });
    }

    await context.close();

    // =========================================================================
    // PART B: Python Code Lab Interactive input() Tests (Real Pyodide + SW)
    // =========================================================================
    const pyContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pyPage = await pyContext.newPage();
    pyPage.on('pageerror', (err) => results.consoleErrors.push(`pyPage error: ${err.message}`));

    await pyPage.goto(BASE_URL, { waitUntil: 'domcontentloaded' });

    // Initialize Service Worker + Pyodide Worker harness inside real browser context
    const swReady = await pyPage.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      await navigator.serviceWorker.register('/pyodide-input-sw.js');
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 3000);
          navigator.serviceWorker.addEventListener('controllerchange', () => {
            clearTimeout(timer);
            resolve();
          }, { once: true });
        });
      }
      return Boolean(navigator.serviceWorker.controller);
    });
    assert.equal(swReady, true, 'Service Worker failed to control page');

    // Pre-warm Pyodide runtime once (allows CDN download without timing out Test 1)
    const initWorker = async () => {
      const ok = await pyPage.evaluate(() => {
        return new Promise((resolve) => {
          const worker = window.__testPyWorker || new Worker('/pyodide-worker.js');
          window.__testPyWorker = worker;
          const timer = setTimeout(() => resolve(false), 120000);
          worker.onmessage = (e) => {
            if (e.data?.type === 'READY') {
              clearTimeout(timer);
              resolve(true);
            } else if (e.data?.type === 'ERROR') {
              clearTimeout(timer);
              resolve(false);
            }
          };
          worker.postMessage({ type: 'INIT' });
        });
      });
      assert.equal(ok, true, 'Pyodide worker failed to initialize');
    };
    console.log('[PY] Pre-warming Pyodide runtime...');
    await initWorker();

    // Helper inside browser to run Python code on /pyodide-worker.js with interactive input responses
    async function runPythonTest(name, fn) {
      console.log(`[PY] Running: ${name}`);
      try {
        await fn();
        results.python.passed += 1;
        results.python.details.push(`PASS: ${name}`);
      } catch (err) {
        results.python.failed += 1;
        results.python.details.push(`FAIL: ${name} -> ${err.message}`);
      }
    }

    const execInWorker = async (code, interactiveAnswers = [], prefilledInputs = []) => {
      return await pyPage.evaluate(
        ({ code, interactiveAnswers, prefilledInputs }) => {
          return new Promise((resolve) => {
            const channel = new BroadcastChannel('skillnova-pyodide-stdin');
            const worker = window.__testPyWorker || new Worker('/pyodide-worker.js');
            window.__testPyWorker = worker;

            let stdout = '';
            let stderr = '';
            const prompts = [];
            let answerIdx = 0;
            let status = 'unknown';

            let closed = false;
            const safeClose = () => {
              if (!closed) {
                closed = true;
                channel.close();
              }
            };

            const timeout = setTimeout(() => {
              safeClose();
              resolve({ status: 'timeout', stdout, stderr, prompts });
            }, 30000);

            worker.onmessage = (e) => {
              if (closed) return;
              const msg = e.data;
              if (msg.type === 'STDOUT') {
                stdout += msg.text;
              } else if (msg.type === 'STDERR') {
                stderr += msg.text;
              } else if (msg.type === 'INPUT_REQUEST') {
                prompts.push(msg.prompt);
                const val = answerIdx < interactiveAnswers.length ? interactiveAnswers[answerIdx++] : '';
                const payload = { type: 'INPUT_SUBMIT', requestId: msg.requestId, value: val };
                channel.postMessage(payload);
                navigator.serviceWorker.controller?.postMessage(payload);
              } else if (msg.type === 'RUN_COMPLETE') {
                clearTimeout(timeout);
                safeClose();
                status = 'complete';
                resolve({ status, stdout, stderr, prompts });
              } else if (msg.type === 'RUNTIME_ERROR') {
                clearTimeout(timeout);
                safeClose();
                status = 'error';
                stderr += msg.error;
                resolve({ status, stdout, stderr, prompts });
              }
            };

            worker.postMessage({ type: 'RUN', code, inputs: prefilledInputs });
          });
        },
        { code, interactiveAnswers, prefilledInputs }
      );
    };

    await runPythonTest('Test 1: Single input()', async () => {
      const res = await execInWorker('name = input("Enter your name: ")\nprint("Hello", name)', ['Aarav']);
      assert.equal(res.status, 'complete');
      assert.deepEqual(res.prompts, ['Enter your name: ']);
      assert.equal(res.stdout.includes('Hello Aarav'), true, `Unexpected stdout: ${res.stdout}`);
    });

    await runPythonTest('Test 2: Multiple sequential inputs', async () => {
      const res = await execInWorker(
        'name = input("Enter your name: ")\nage = input("Enter your age: ")\ncity = input("Enter your city: ")\nprint(name)\nprint(age)\nprint(city)',
        ['Priya', '21', 'Bengaluru']
      );
      assert.equal(res.status, 'complete');
      assert.deepEqual(res.prompts, ['Enter your name: ', 'Enter your age: ', 'Enter your city: ']);
      assert.equal(res.stdout.includes('Priya\n21\nBengaluru'), true, `Unexpected stdout: ${res.stdout}`);
    });

    await runPythonTest('Test 3: Numeric int(input()) calculation', async () => {
      const res = await execInWorker(
        'a = int(input("Enter first number: "))\nb = int(input("Enter second number: "))\nprint("Total:", a + b)',
        ['15', '27']
      );
      assert.equal(res.status, 'complete');
      assert.equal(res.stdout.includes('Total: 42'), true, `Unexpected stdout: ${res.stdout}`);
    });

    await runPythonTest('Test 3b: Sequential input("enter") prompt order (a=1, b=3 -> 4, -2)', async () => {
      const res = await execInWorker(
        'a=int(input("enter"))\nb=int(input("enter"))\nc=a+b\nd=a-b\nprint(a+b)\nprint(a-b)',
        ['1', '3']
      );
      assert.equal(res.status, 'complete');
      assert.deepEqual(res.prompts, ['enter', 'enter']);
      assert.equal(res.stdout.trim(), '4\n-2', `Expected clean stdout without buffered enterenter, got: ${JSON.stringify(res.stdout)}`);
    });

    await runPythonTest('Test 4: Empty input', async () => {
      const res = await execInWorker('val = input("Optional: ")\nprint("len:", len(val))', ['']);
      assert.equal(res.status, 'complete');
      assert.equal(res.stdout.includes('len: 0'), true, `Unexpected stdout: ${res.stdout}`);
    });

    await runPythonTest('Test 5: Input followed by calculation', async () => {
      const res = await execInWorker('x = int(input("Num: "))\nres = x * x + 5\nprint("Result:", res)', ['6']);
      assert.equal(res.status, 'complete');
      assert.equal(res.stdout.includes('Result: 41'), true, `Unexpected stdout: ${res.stdout}`);
    });

    await runPythonTest('Test 6: Stop execution while waiting for input & recover', async () => {
      const stopRes = await pyPage.evaluate(() => {
        return new Promise((resolve) => {
          const channel = new BroadcastChannel('skillnova-pyodide-stdin');
          const worker = window.__testPyWorker;
          worker.onmessage = (e) => {
            if (e.data.type === 'INPUT_REQUEST') {
              channel.postMessage({ type: 'INPUT_CANCEL', requestId: e.data.requestId });
              worker.terminate();
              window.__testPyWorker = null;
              channel.close();
              resolve('stopped');
            }
          };
          worker.postMessage({ type: 'RUN', code: 'x = input("Wait: ")\nprint(x)', inputs: [] });
        });
      });
      assert.equal(stopRes, 'stopped');

      await initWorker();
      const recover = await execInWorker('print("worker_recovered")');
      assert.equal(recover.status, 'complete');
      assert.equal(recover.stdout.includes('worker_recovered'), true);
    });

    await runPythonTest('Test 7: Runtime error on invalid numeric input without crashing worker', async () => {
      const errRes = await execInWorker('n = int(input("Num: "))', ['not_a_number']);
      assert.equal(errRes.status, 'error');
      assert.equal(errRes.stderr.includes('ValueError'), true, `Expected ValueError, got: ${errRes.stderr}`);

      const afterErr = await execInWorker('print("still_alive")');
      assert.equal(afterErr.status, 'complete');
      assert.equal(afterErr.stdout.includes('still_alive'), true);
    });

    await runPythonTest('Test 8: Repeated execution of consecutive input() programs', async () => {
      const r1 = await execInWorker('a = input("A: ")\nprint("First:", a)', ['Alpha']);
      const r2 = await execInWorker('b = input("B: ")\nprint("Second:", b)', ['Beta']);
      assert.equal(r1.stdout.includes('First: Alpha'), true);
      assert.equal(r2.stdout.includes('Second: Beta'), true);
      assert.equal(r2.stdout.includes('Alpha'), false);
    });

    await runPythonTest('Test 9: Non-input Python (loops, functions, lists, dicts, syntax error)', async () => {
      const ok = await execInWorker('def sq(n): return [i*i for i in range(n)]\nprint({"sq": sq(4)})');
      assert.equal(ok.status, 'complete');
      assert.equal(ok.stdout.includes("{'sq': [0, 1, 4, 9]}"), true, `Unexpected stdout: ${ok.stdout}`);

      const syn = await execInWorker('def broken(:');
      assert.equal(syn.status, 'error');
      assert.equal(syn.stderr.includes('SyntaxError'), true);
    });

    await runPythonTest('Test 10: Page reload preserves Service Worker & interactive input()', async () => {
      await pyPage.reload({ waitUntil: 'domcontentloaded' });
      await pyPage.evaluate(async () => {
        await navigator.serviceWorker.ready;
        window.__testPyWorker = null;
      });
      await initWorker();
      const res = await execInWorker('u = input("After reload: ")\nprint("OK:", u)', ['Reloaded']);
      assert.equal(res.status, 'complete');
      assert.equal(res.stdout.includes('OK: Reloaded'), true);
    });

    await pyContext.close();
  } finally {
    await browser.close();
    serverProc.kill();
  }

  console.log(JSON.stringify(results, null, 2));
  if (results.ui.failed > 0 || results.python.failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
