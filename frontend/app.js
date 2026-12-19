'use strict';

// JWT almacenado exclusivamente en memoria (evita persistencia en localStorage)
let authToken = null;

const sessionBadge = document.getElementById('session-badge');
const healthOutput = document.getElementById('health-output');
const loginForm = document.getElementById('login-form');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const btnLogout = document.getElementById('btn-logout');
const authMessage = document.getElementById('auth-message');
const btnHealth = document.getElementById('btn-health');
const btnLiquidaciones = document.getElementById('btn-liquidaciones');
const liqMessage = document.getElementById('liq-message');
const liqTable = document.getElementById('liq-table');
const liqTbody = document.getElementById('liq-tbody');

function setStatus(el, text, kind) {
  el.textContent = text;
  el.className = kind ? `status-msg ${kind}` : 'status-msg';
}

function updateSessionUI() {
  if (authToken) {
    sessionBadge.textContent = 'Sesión activa (JWT en memoria)';
    sessionBadge.className = 'badge badge-on';
    btnLogout.disabled = false;
  } else {
    sessionBadge.textContent = 'No autenticado';
    sessionBadge.className = 'badge badge-off';
    btnLogout.disabled = true;
  }
}

function clearTable() {
  while (liqTbody.firstChild) {
    liqTbody.removeChild(liqTbody.firstChild);
  }
  liqTable.hidden = true;
}

btnHealth.addEventListener('click', async () => {
  healthOutput.textContent = 'Consultando...';
  try {
    const res = await fetch('/health');
    const data = await res.json();
    healthOutput.textContent = `HTTP ${res.status}\n${JSON.stringify(data, null, 2)}`;
  } catch (_err) {
    healthOutput.textContent = 'Error de conexión con /health';
  }
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setStatus(authMessage, 'Validando credenciales...', '');
  try {
    const res = await fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: usernameInput.value,
        password: passwordInput.value,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      authToken = null;
      updateSessionUI();
      setStatus(authMessage, `HTTP ${res.status}: ${data.error || 'Error de acceso'}`, 'err');
      return;
    }
    authToken = data.token;
    passwordInput.value = '';
    updateSessionUI();
    setStatus(authMessage, 'Autenticación exitosa. Token recibido en memoria.', 'ok');
  } catch (_err) {
    setStatus(authMessage, 'Error de red al autenticar.', 'err');
  }
});

btnLogout.addEventListener('click', () => {
  authToken = null;
  updateSessionUI();
  clearTable();
  setStatus(authMessage, 'Sesión cerrada y token eliminado de memoria.', '');
  setStatus(liqMessage, '', '');
});

btnLiquidaciones.addEventListener('click', async () => {
  clearTable();
  setStatus(liqMessage, 'Consultando...', '');
  const headers = {};
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  try {
    const res = await fetch('/api/v1/liquidaciones', { headers });
    const data = await res.json();
    if (!res.ok) {
      setStatus(liqMessage, `HTTP ${res.status}: ${data.error || 'Acceso denegado'}`, 'err');
      return;
    }

    const nodo = data.atendido_por
      ? ` (AZ: ${data.atendido_por.az}, instancia: ${data.atendido_por.instance_id})`
      : '';
    setStatus(liqMessage, `HTTP 200: ${data.liquidaciones.length} registros cargados${nodo}`, 'ok');

    for (const item of data.liquidaciones) {
      const row = document.createElement('tr');
      const cols = [
        item.id,
        item.guia_despacho,
        item.ruta,
        `$${Number(item.monto_clp).toLocaleString('es-CL')}`,
        item.estado,
        item.fecha,
      ];
      for (const value of cols) {
        const td = document.createElement('td');
        td.textContent = String(value);
        row.appendChild(td);
      }
      liqTbody.appendChild(row);
    }
    liqTable.hidden = false;
  } catch (_err) {
    setStatus(liqMessage, 'Error de red al consultar liquidaciones.', 'err');
  }
});
