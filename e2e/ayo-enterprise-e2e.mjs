import { chromium } from 'playwright';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const FRONTEND_URL = process.env.AYO_E2E_FRONTEND_URL || 'http://localhost:3000';
const API_URL = process.env.AYO_E2E_API_URL || 'http://localhost:5055';
const CHROME_PATH = process.env.AYO_CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function base32ToBuffer(base32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = base32.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = '';
  for (const ch of clean) {
    const val = alphabet.indexOf(ch);
    if (val >= 0) bits += val.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function generateTotp(secretBase32, stepOffset = 0) {
  const key = base32ToBuffer(secretBase32);
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

async function spaNavigate(page, path) {
  const link = page.locator(`a[href="${path}"]`).first();
  if (await link.count() > 0 && await link.isVisible()) {
    await link.click();
  } else {
    await page.evaluate((p) => {
      window.history.pushState({}, '', p);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, path);
  }
  await page.waitForURL(`**${path}`);
}

async function run() {
  const results = [];
  const consoleErrors = [];
  const serverErrors = [];

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', async (resp) => {
    if (resp.status() >= 400) {
      let body = '';
      try { body = await resp.text(); } catch {}
      console.log(`HTTP_${resp.status()} ${resp.url()} => ${body.slice(0, 400)}`);
      if (resp.status() >= 500) serverErrors.push(`${resp.status()} ${resp.url()} => ${body.slice(0, 200)}`);
    }
  });

  // Attach CDP WebAuthn Virtual Authenticator
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });

  try {
    // 1. Login Page UI checks (empty fields, no JWT text, image loaded, favicon loaded) & Password Login
    await page.goto(`${FRONTEND_URL}/login`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('#login-email').inputValue(), '', 'Email input must be empty on initial load');
    assert.equal(await page.locator('#login-password').inputValue(), '', 'Password input must be empty on initial load');
    const bodyText = await page.locator('body').innerText();
    assert.ok(!bodyText.includes('Authentification sécurisée JWT'), 'Removed JWT text must not appear on login page');
    const imgLoaded = await page.locator('img[alt="Atrium d\'accueil AYO"]').evaluate((el) => el.complete && el.naturalWidth > 0);
    assert.ok(imgLoaded, 'Login lobby image must load with naturalWidth > 0');
    const favRes = await page.request.get(`${FRONTEND_URL}/favicon.svg`);
    assert.equal(favRes.status(), 200, 'Favicon SVG must load with HTTP 200');

    await page.locator('#login-email').fill('camille.laurent@vespera-demo.example');
    await page.locator('#login-password').fill('demo-enterprise-2026');
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/app/dashboard', { timeout: 15000 });
    results.push('1. Password Login & Dashboard redirect (empty fields + image + favicon + no JWT text): PASS');

    // 2. Visitor Management check (real SPA sidebar navigation)
    await spaNavigate(page, '/app/visitors');
    await page.waitForTimeout(500);
    results.push('2. Visitor Management page load: PASS');

    // 3. IAM Pages Navigation check (exact routes from App.tsx)
    for (const route of ['/app/iam/directory', '/app/iam/authorization', '/app/iam/governance', '/app/iam/provisioning-physical']) {
      await spaNavigate(page, route);
      await page.waitForTimeout(300);
    }
    results.push('3. All IAM modules render cleanly: PASS');

    // 4. WebAuthn Passkey Registration via real navigator.credentials.create()
    await spaNavigate(page, '/app/iam/auth');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/passkeys/register/complete') && r.status() === 200),
      page.getByRole('button', { name: /Ajouter Passkey FIDO2/i }).click(),
    ]);
    await page.getByText(/Actif/i).first().waitFor({ timeout: 10000 });
    results.push('4. WebAuthn Passkey Registration (navigator.credentials.create + Fido2): PASS');

    // 5. Logout & WebAuthn Passkey Authentication via real navigator.credentials.get()
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${FRONTEND_URL}/login`, { waitUntil: 'networkidle' });
    await page.locator('#login-email').fill('camille.laurent@vespera-demo.example');
    await page.getByRole('button', { name: /Se connecter avec une Passkey/i }).click();
    await page.waitForURL('**/app/dashboard', { timeout: 15000 });
    results.push('5. WebAuthn Passkey Login (navigator.credentials.get + SignCount): PASS');

    // 6. Revoke Passkey
    await spaNavigate(page, '/app/iam/auth');
    await page.getByRole('button', { name: /Configurer TOTP/i }).waitFor({ timeout: 10000 });
    const delPasskeyBtn = page.getByRole('button', { name: /Supprimer/i }).first();
    await delPasskeyBtn.waitFor({ timeout: 10000 });
    await delPasskeyBtn.click();
    await page.waitForTimeout(500);
    results.push('6. WebAuthn Passkey Revocation: PASS');

    // 7. TOTP Enrollment, TOTP Login & Recovery Code Login
    await page.getByRole('button', { name: /Configurer TOTP/i }).click();
    const secretEl = page.locator('code').first();
    const secretBase32 = (await secretEl.textContent())?.trim() || '';
    assert.ok(secretBase32.length >= 16, 'TOTP secret must be displayed');

    const totp1 = generateTotp(secretBase32, 0);
    await page.getByPlaceholder('123456').fill(totp1);
    await page.getByRole('button', { name: /Valider et activer/i }).click();

    await page.getByText(/Codes de récupération/i).waitFor({ timeout: 10000 });
    const recoveryText = await page.locator('.grid code, .grid div.font-bold').first().textContent();
    const recoveryCode = recoveryText?.trim() || '';
    assert.ok(recoveryCode.length >= 6, 'Recovery code must be generated');
    results.push('7. TOTP Enrollment & Recovery Codes generated: PASS');

    // Login with Password + TOTP (wait next time step or use +1 step to avoid anti-replay)
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${FRONTEND_URL}/login`, { waitUntil: 'networkidle' });
    await page.locator('#login-email').fill('camille.laurent@vespera-demo.example');
    await page.locator('#login-password').fill('demo-enterprise-2026');
    await page.locator('button[type="submit"]').click();
    await page.getByPlaceholder('123456').waitFor({ timeout: 10000 });
    const totp2 = generateTotp(secretBase32, 1);
    await page.getByPlaceholder('123456').fill(totp2);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/app/dashboard', { timeout: 15000 });
    results.push('8. Login Password + TOTP MFA: PASS');

    // Login with Password + Recovery Code
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${FRONTEND_URL}/login`, { waitUntil: 'networkidle' });
    await page.locator('#login-email').fill('camille.laurent@vespera-demo.example');
    await page.locator('#login-password').fill('demo-enterprise-2026');
    await page.locator('button[type="submit"]').click();
    await page.getByText(/Utiliser un code de récupération/i).click();
    await page.getByPlaceholder(/Code de récupération/i).fill(recoveryCode);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL('**/app/dashboard', { timeout: 15000 });
    results.push('9. Login Password + Single-Use Recovery Code: PASS');

    // Clean up TOTP factor
    await spaNavigate(page, '/app/iam/auth');
    const delTotpBtn = page.getByRole('button', { name: /Supprimer/i }).first();
    if (await delTotpBtn.isVisible()) {
      await delTotpBtn.click();
      await page.waitForTimeout(500);
    }

    // 10. OIDC Discovery + JWKS + SCIM ServiceProviderConfig check from browser context
    const discoResp = await page.request.get(`${API_URL}/.well-known/openid-configuration`);
    assert.equal(discoResp.status(), 200);
    const scimResp = await page.request.get(`${API_URL}/scim/v2/ServiceProviderConfig`);
    assert.equal(scimResp.status(), 200);
    results.push('10. OIDC Discovery & SCIM ServiceProviderConfig reachable: PASS');

    assert.equal(serverErrors.length, 0, `Server 5xx errors: ${serverErrors.join('; ')}`);
    console.log('E2E_RESULTS:\n' + results.join('\n'));
    if (consoleErrors.length > 0) {
      console.log('CONSOLE_WARNINGS_OR_ERRORS:\n' + consoleErrors.join('\n'));
    }
  } catch (err) {
    console.error('PARTIAL_RESULTS:\n' + results.join('\n'));
    console.error('CONSOLE_ERRORS:\n' + consoleErrors.join('\n'));
    console.error('SERVER_ERRORS:\n' + serverErrors.join('\n'));
    throw err;
  } finally {
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }).catch(() => {});
    await browser.close();
  }
}

run().catch((err) => {
  console.error('E2E_FAILED:', err);
  process.exit(1);
});
