import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

const repoRoot = resolve(import.meta.dirname, "..");
const delay = (milliseconds) => new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));

async function availablePort() {
  const server = createServer();
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const port = server.address().port;
  await new Promise((resolveClose) => server.close(resolveClose));
  return port;
}

test("production API enforces auth, tenant ownership, CSRF checks, rate limits, and security headers", async (t) => {
  const tracePath = join(repoRoot, ".next/server/app/api/[...route]/route.js.nft.json");
  const deploymentTrace = readFileSync(tracePath, "utf8");
  assert.doesNotMatch(deploymentTrace, /data[\\/].*\.sqlite/i);
  assert.doesNotMatch(deploymentTrace, /SECURITY_(AUDIT|DEPLOYMENT|INCIDENT_RESPONSE)\.md/);

  const testDirectory = mkdtempSync(join(tmpdir(), "shifttag-security-"));
  const databasePath = join(testDirectory, "test.sqlite");
  const port = await availablePort();
  const origin = `http://localhost:${port}`;
  const request = (path, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set("host", `localhost:${port}`);
    return fetch(`http://127.0.0.1:${port}${path}`, { ...init, headers });
  };
  const adminEmail = "security-admin@example.test";
  const adminPassword = "TestAdmin-Only-Password-9284";
  const managerPassword = "TestManager-Only-Password-9284";
  const server = spawn(process.execPath, [join(repoRoot, "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: repoRoot,
    env: {
      ...process.env,
      NODE_ENV: "production",
      SHIFTTAG_DB_PATH: databasePath,
      SHIFTTAG_ADMIN_EMAIL: adminEmail,
      SHIFTTAG_ADMIN_PASSWORD: adminPassword,
      SHIFTTAG_SANDBOX: "false",
      SHIFTTAG_SANDBOX_RESET_LINKS: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverOutput = "";
  server.stdout.on("data", (chunk) => { serverOutput = (serverOutput + chunk.toString()).slice(-5000); });
  server.stderr.on("data", (chunk) => { serverOutput = (serverOutput + chunk.toString()).slice(-5000); });

  t.after(async () => {
    const stopped = new Promise((resolveStopped) => server.once("exit", resolveStopped));
    server.kill("SIGTERM");
    await Promise.race([stopped, delay(3000)]);
    const resolvedTemp = resolve(testDirectory);
    assert.equal(resolvedTemp.startsWith(resolve(tmpdir())), true, "test cleanup path must remain inside the temporary directory");
    rmSync(resolvedTemp, { recursive: true, force: true });
  });

  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) break;
    try {
      const response = await request("/api/session");
      if (response.ok) { ready = true; break; }
    } catch { /* server is still starting */ }
    await delay(250);
  }
  assert.equal(ready, true, `Next.js server did not become ready. Output:\n${serverOutput}`);

  const json = (value) => ({
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(value),
  });
  const login = async (email, password) => {
    const response = await request("/api/auth/login", json({ email, password }));
    return { response, cookie: response.headers.get("set-cookie")?.split(";", 1)[0] };
  };
  const authorized = (cookie, body) => ({ ...json(body), headers: { ...json(body).headers, cookie } });

  const unauthenticated = await request("/api/admin/overview");
  assert.equal(unauthenticated.status, 401);

  const loginResult = await login(adminEmail, adminPassword);
  assert.equal(loginResult.response.status, 200, JSON.stringify(await loginResult.response.clone().json()));
  assert.match(loginResult.cookie ?? "", /^__Host-shifttag_session=/);
  assert.match(loginResult.response.headers.get("set-cookie") ?? "", /HttpOnly/);
  assert.match(loginResult.response.headers.get("set-cookie") ?? "", /Secure/);
  assert.match(loginResult.response.headers.get("set-cookie") ?? "", /Max-Age=43200/);
  const adminCookie = loginResult.cookie;
  assert.ok(adminCookie);

  const overviewResponse = await request("/api/admin/overview", { headers: { cookie: adminCookie } });
  assert.equal(overviewResponse.status, 200);
  assert.ok(overviewResponse.headers.get("x-request-id"));
  assert.equal(overviewResponse.headers.get("cache-control"), "no-store");

  const deniedMutation = await request("/api/admin/settings", { method: "POST", headers: { cookie: adminCookie, "content-type": "application/json" }, body: "{}" });
  assert.equal(deniedMutation.status, 403);

  const rootResponse = await request("/");
  const csp = rootResponse.headers.get("content-security-policy") ?? "";
  assert.match(csp, /script-src[^;]*nonce-/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(rootResponse.headers.get("x-content-type-options"), "nosniff");
  assert.equal(rootResponse.headers.get("x-frame-options"), "DENY");
  assert.ok(rootResponse.headers.get("strict-transport-security"));
  assert.equal(rootResponse.headers.get("referrer-policy"), "no-referrer");

  const injectionLogin = await login("' OR 1=1 --", "anything-at-all");
  assert.equal(injectionLogin.response.status, 401);

  const emailOne = "manager-one@example.test";
  const emailTwo = "manager-two@example.test";
  for (const [hotelName, email] of [["Hotel One", emailOne], ["Hotel Two", emailTwo]]) {
    const submitted = await request("/api/access-requests", json({
      hotelName, managerName: "Test Manager", email, phone: "+919876543210", city: "Test City", area: "Test Area", password: managerPassword,
    }));
    assert.equal(submitted.status, 201);
    const state = await request("/api/admin/overview", { headers: { cookie: adminCookie } });
    const { accessRequests } = await state.json();
    const accessRequest = accessRequests.find((row) => row.email === email);
    assert.ok(accessRequest);
    const approved = await request(`/api/admin/access-requests/${accessRequest.id}/approve`, {
      ...json({ latitude: 28.6139, longitude: 77.2090 }), headers: { ...json({}).headers, cookie: adminCookie },
    });
    assert.equal(approved.status, 200);
  }

  const managerOne = await login(emailOne, managerPassword);
  const managerTwo = await login(emailTwo, managerPassword);
  assert.equal(managerOne.response.status, 200);
  assert.equal(managerTwo.response.status, 200);

  const createdShift = await request("/api/hotel/shifts", authorized(managerOne.cookie, {
    role: "Banquet Server", headcount: 1, date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
    startTime: "17:00", endTime: "23:00", payAmount: 1200, skills: [], duties: "Test", cancellationTerms: "Test",
  }));
  assert.equal(createdShift.status, 201);
  const { shift } = await createdShift.json();

  const crossTenant = await request(`/api/shifts/${shift.id}/matches`, { headers: { cookie: managerTwo.cookie } });
  assert.equal(crossTenant.status, 404);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const failedLogin = await login(emailOne, "Incorrect-Test-Password");
    assert.equal(failedLogin.response.status, 401);
  }
  const throttled = await login(emailOne, "Incorrect-Test-Password");
  assert.equal(throttled.response.status, 429);

  const logout = await request("/api/auth/logout", authorized(managerTwo.cookie, {}));
  assert.equal(logout.status, 200);
  const afterLogout = await request("/api/admin/overview", { headers: { cookie: managerTwo.cookie } });
  assert.equal(afterLogout.status, 401);
});
