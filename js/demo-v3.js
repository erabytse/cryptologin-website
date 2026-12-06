/**
 * CryptoLogin live demo (V3).
 *
 * The SDK's high-level methods (registerV3 / loginV3) would do all of this in
 * one call. Here the steps are done one by one with the SDK's helpers, so that
 * every request can be shown to the visitor exactly as it is sent.
 */
import {
    deriveUserId,
    deriveKeyPairV3,
    registrationPayloadV3,
    loginMessageV3,
    signV3,
    isEd25519Supported,
} from 'https://cdn.jsdelivr.net/npm/cryptologin-client@1.3.0/+esm';

const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const API_BASE_URL = isLocal ? 'http://localhost:8000/api/v1' : 'https://api.docudeeper.com/api/v1';
const MIN_SECRET_LENGTH = 32;

const $ = (id) => document.getElementById(id);
const els = {
    status: $('v3Status'),
    secret: $('v3Secret'),
    counter: $('v3Counter'),
    generate: $('v3Generate'),
    toggle: $('v3Toggle'),
    register: $('v3Register'),
    login: $('v3Login'),
    logout: $('v3Logout'),
    local: $('v3Local'),
    check: $('v3Check'),
    log: $('v3Log'),
    clear: $('v3Clear'),
};

const state = { token: null, busy: false, requests: 0, secretSeen: false };

// ------------------------------------------------------------------
// UI helpers
// ------------------------------------------------------------------
function setStatus(message, type = 'info') {
    els.status.textContent = message;
    els.status.className = `demo__status demo__status--${type}`;
}

function setBusy(busy) {
    state.busy = busy;
    for (const button of [els.register, els.login, els.logout]) button.disabled = busy;
}

function updateButtons() {
    const loggedIn = Boolean(state.token);
    els.register.hidden = loggedIn;
    els.login.hidden = loggedIn;
    els.logout.hidden = !loggedIn;
}

function shorten(value, keep = 12) {
    if (typeof value !== 'string' || value.length <= keep * 2 + 1) return value;
    return `${value.slice(0, keep)}…${value.slice(-keep)}`;
}

function setLocal({ userId, publicKey, derivationMs }) {
    const dd = els.local.querySelectorAll('dd');
    if (userId !== undefined) dd[0].textContent = shorten(userId);
    if (publicKey !== undefined) dd[1].textContent = shorten(publicKey);
    if (derivationMs !== undefined) dd[2].textContent = `${Math.round(derivationMs)} ms`;
}

function updateSecretCheck() {
    if (state.requests === 0) {
        els.check.textContent = 'No request yet.';
        els.check.className = 'v3-check';
    } else if (state.secretSeen) {
        els.check.textContent = '⚠️ The secret appeared in a request. This should never happen: please report it.';
        els.check.className = 'v3-check v3-check--bad';
    } else {
        els.check.textContent = `✅ No. Checked in all ${state.requests} request(s) sent so far.`;
        els.check.className = 'v3-check v3-check--good';
    }
}

function addLogEntry({ method, path, body, status, response, note }) {
    const item = document.createElement('li');
    item.className = 'v3-log__item';

    const head = document.createElement('div');
    head.className = 'v3-log__line';
    const verb = document.createElement('span');
    verb.className = 'v3-log__method';
    verb.textContent = method;
    const url = document.createElement('code');
    url.textContent = path;
    const code = document.createElement('span');
    code.className = `v3-log__status ${status >= 200 && status < 300 ? 'v3-log__status--ok' : 'v3-log__status--ko'}`;
    code.textContent = status ? String(status) : 'network error';
    head.append(verb, url, code);
    item.append(head);

    if (note) {
        const p = document.createElement('p');
        p.className = 'v3-log__note';
        p.textContent = note;
        item.append(p);
    }
    for (const [label, data] of [['Sent', body], ['Received', response]]) {
        if (data === undefined) continue;
        const block = document.createElement('details');
        block.open = label === 'Sent';
        const summary = document.createElement('summary');
        summary.textContent = label;
        const pre = document.createElement('pre');
        pre.textContent = JSON.stringify(data, null, 2);
        block.append(summary, pre);
        item.append(block);
    }
    els.log.prepend(item);
}

// ------------------------------------------------------------------
// Network: every call goes through here, so every call is shown and checked
// ------------------------------------------------------------------
async function api(path, { body, token, note } = {}) {
    const secret = els.secret.value;
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    state.requests += 1;
    if (secret && ((payload && payload.includes(secret)) || (token && token.includes(secret)))) {
        state.secretSeen = true;
    }
    updateSecretCheck();

    let status = 0;
    let data;
    try {
        const response = await fetch(`${API_BASE_URL}${path}`, { method: 'POST', headers, body: payload });
        status = response.status;
        data = await response.json().catch(() => ({}));
    } catch (error) {
        addLogEntry({ method: 'POST', path, body, status: 0, response: { error: error.message }, note });
        throw new Error('The demo server cannot be reached. Try again in a moment.');
    }

    const shown = data && data.access_token ? { ...data, access_token: shorten(data.access_token, 6) } : data;
    addLogEntry({ method: 'POST', path, body, status, response: shown, note });
    return { status, data };
}

function readSecret() {
    const secret = els.secret.value;
    if (secret.length < MIN_SECRET_LENGTH) {
        setStatus(`The secret must have at least ${MIN_SECRET_LENGTH} characters.`, 'warning');
        els.secret.focus();
        return null;
    }
    return secret;
}

function errorMessage(status, data, action) {
    if (status === 409) return 'An account already exists for this secret. Click "Log in".';
    if (status === 401) return 'Login failed: wrong secret, or no account yet. Click "Create account" first.';
    if (status === 429) return 'Too many attempts. Wait a minute and try again.';
    if (status === 400) return `Request refused: ${data && data.detail ? data.detail : 'invalid input'}.`;
    return `${action} failed (HTTP ${status}). Try again in a moment.`;
}

// ------------------------------------------------------------------
// Actions
// ------------------------------------------------------------------
async function onRegister() {
    const secret = readSecret();
    if (!secret || state.busy) return;
    setBusy(true);
    try {
        setStatus('Deriving your key pair in the browser…', 'info');
        const started = performance.now();
        const payload = await registrationPayloadV3(secret);
        setLocal({ userId: payload.user_id, publicKey: payload.public_key, derivationMs: performance.now() - started });

        setStatus('Registering your public key…', 'info');
        const { status, data } = await api('/auth/v3/register', {
            body: payload,
            note: 'Registration: user_id, public key, salt, and a signature proving you hold the private key.',
        });
        if (status === 201) {
            setStatus('✅ Account created. The server stored your public key only. Now click "Log in".', 'success');
        } else {
            setStatus(errorMessage(status, data, 'Registration'), status === 409 ? 'warning' : 'error');
        }
    } catch (error) {
        setStatus(error.message, 'error');
    } finally {
        setBusy(false);
    }
}

async function onLogin() {
    const secret = readSecret();
    if (!secret || state.busy) return;
    setBusy(true);
    try {
        const userId = await deriveUserId(secret);
        setLocal({ userId });

        setStatus('Asking for a one-time challenge…', 'info');
        const init = await api('/auth/v3/login/init', {
            body: { user_id: userId },
            note: 'Step 1: the server answers with a random challenge, valid 60 seconds, usable once.',
        });
        if (init.status !== 200) {
            setStatus(errorMessage(init.status, init.data, 'Login'), 'error');
            return;
        }

        setStatus('Signing the challenge in the browser…', 'info');
        const started = performance.now();
        const { challenge_id: challengeId, challenge, kdf_salt: kdfSalt } = init.data;
        const { privateKey, publicKey } = await deriveKeyPairV3(secret, kdfSalt);
        const signature = await signV3(privateKey, loginMessageV3(userId, challengeId, challenge));
        setLocal({ publicKey, derivationMs: performance.now() - started });

        const verify = await api('/auth/v3/login/verify', {
            body: { user_id: userId, challenge_id: challengeId, signature },
            note: 'Step 2: the signature is checked against the stored public key. The challenge is then deleted.',
        });
        if (verify.status !== 200) {
            setStatus(errorMessage(verify.status, verify.data, 'Login'), 'error');
            return;
        }
        state.token = verify.data.access_token;
        updateButtons();
        const expires = verify.data.expires_at ? new Date(verify.data.expires_at).toLocaleString() : 'later';
        setStatus(`✅ Logged in. Session token received (valid until ${expires}).`, 'success');
    } catch (error) {
        setStatus(error.message, 'error');
    } finally {
        setBusy(false);
    }
}

async function onLogout() {
    if (!state.token || state.busy) return;
    setBusy(true);
    try {
        await api('/auth/v3/logout', {
            token: state.token,
            note: 'The token is sent as "Authorization: Bearer …" and revoked on the server.',
        });
        setStatus('👋 Logged out. The session token has been revoked.', 'info');
    } catch (error) {
        setStatus(error.message, 'error');
    } finally {
        state.token = null;
        updateButtons();
        setBusy(false);
    }
}

function generateSecret() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    els.secret.value = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    els.secret.type = 'text';
    els.toggle.textContent = 'Hide';
    updateCounter();
    setStatus('A random secret was generated. Keep it if you want to log in again later.', 'info');
}

function updateCounter() {
    const length = els.secret.value.length;
    els.counter.textContent = `${length}/${MIN_SECRET_LENGTH}`;
    els.counter.className = 'char-counter';
    if (length >= MIN_SECRET_LENGTH) els.counter.classList.add('valid');
    else if (length >= MIN_SECRET_LENGTH * 0.7) els.counter.classList.add('warning');
    else if (length > 0) els.counter.classList.add('invalid');
}

// ------------------------------------------------------------------
// Init
// ------------------------------------------------------------------
async function init() {
    els.register.addEventListener('click', onRegister);
    els.login.addEventListener('click', onLogin);
    els.logout.addEventListener('click', onLogout);
    els.generate.addEventListener('click', generateSecret);
    els.toggle.addEventListener('click', () => {
        const hidden = els.secret.type === 'password';
        els.secret.type = hidden ? 'text' : 'password';
        els.toggle.textContent = hidden ? 'Hide' : 'Show';
    });
    els.secret.addEventListener('input', updateCounter);
    els.clear.addEventListener('click', () => {
        els.log.replaceChildren();
    });
    updateCounter();
    updateButtons();

    if (!(await isEd25519Supported())) {
        setBusy(true);
        setStatus('Your browser does not support Ed25519 in Web Crypto yet. Try a recent Chrome, Firefox or Safari.', 'warning');
        return;
    }
    setStatus('Ready. Enter or generate a secret, then create an account.', 'info');
}

init();
