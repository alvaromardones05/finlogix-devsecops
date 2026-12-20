'use strict';

const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const {
  SecretsManagerClient,
  GetSecretValueCommand,
} = require('@aws-sdk/client-secrets-manager');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

const PORT = Number(process.env.PORT || 3000);
const AWS_REGION = process.env.AWS_REGION || 'us-east-1';
const JWT_SECRET_ARN = process.env.JWT_SECRET_ARN || 'finlogix/jwt-secret';
const DEMO_SECRET_ARN = process.env.DEMO_SECRET_ARN || 'finlogix/demo-user';
const AZ = process.env.INSTANCE_AZ || process.env.AZ || 'local';
const INSTANCE_ID = process.env.INSTANCE_ID || 'local';
const DEV_MODE = process.env.DEV_MODE === 'true';

const smClient = new SecretsManagerClient({ region: AWS_REGION });
let cachedSecrets = null;

// Datos ficticios de liquidaciones de carga terrestre (zona centro-sur)
const LIQUIDACIONES = [
  {
    id: 'LIQ-2026-1041',
    guia_despacho: 'GDE-88412',
    ruta: 'Concepción - Santiago',
    monto_clp: 1850000,
    estado: 'APROBADA',
    fecha: '2026-12-16',
  },
  {
    id: 'LIQ-2026-1042',
    guia_despacho: 'GDE-88459',
    ruta: 'Temuco - Puerto Montt',
    monto_clp: 1320000,
    estado: 'PAGADA',
    fecha: '2026-12-16',
  },
  {
    id: 'LIQ-2026-1043',
    guia_despacho: 'GDE-88504',
    ruta: 'Los Ángeles - Talcahuano',
    monto_clp: 640000,
    estado: 'EN_VALIDACION',
    fecha: '2026-12-17',
  },
];

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function fetchJsonSecret(secretId) {
  const res = await smClient.send(new GetSecretValueCommand({ SecretId: secretId }));
  if (!res.SecretString) {
    throw new Error(`El secreto ${secretId} no contiene SecretString`);
  }
  return JSON.parse(res.SecretString);
}

async function getSecrets() {
  if (cachedSecrets) return cachedSecrets;

  if (DEV_MODE) {
    const { DEV_JWT_SECRET, DEV_USER, DEV_PASS } = process.env;
    if (!DEV_JWT_SECRET || !DEV_USER || !DEV_PASS) {
      throw new Error('Faltan DEV_JWT_SECRET, DEV_USER o DEV_PASS en modo local');
    }
    cachedSecrets = {
      jwtSecret: DEV_JWT_SECRET,
      demoUser: DEV_USER,
      demoPass: DEV_PASS,
    };
    return cachedSecrets;
  }

  const [jwtObj, userObj] = await Promise.all([
    fetchJsonSecret(JWT_SECRET_ARN),
    fetchJsonSecret(DEMO_SECRET_ARN),
  ]);

  if (!jwtObj.jwt_secret || typeof jwtObj.jwt_secret !== 'string') {
    throw new Error('Falta la clave jwt_secret en el secreto de JWT');
  }
  if (!userObj.username || !userObj.password) {
    throw new Error('Faltan username o password en el secreto de usuario demo');
  }

  cachedSecrets = {
    jwtSecret: jwtObj.jwt_secret,
    demoUser: String(userObj.username),
    demoPass: String(userObj.password),
  };
  return cachedSecrets;
}

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Ruta 1: Chequeo de salud para el ALB (no consulta Secrets Manager)
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'LogixPay-API',
    az: AZ,
    instance_id: INSTANCE_ID,
  });
});

// Ruta 2: Autenticación con JWT firmado desde Secrets Manager
app.post('/api/v1/auth/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Debe enviar username y password' });
  }

  let secrets;
  try {
    secrets = await getSecrets();
  } catch (err) {
    console.error('Error cargando secretos:', err.name, err.message);
    return res.status(503).json({ error: 'Servicio de autenticación no disponible' });
  }

  const userOk = safeEqual(username, secrets.demoUser);
  const passOk = safeEqual(password, secrets.demoPass);
  if (!userOk || !passOk) {
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }

  const token = jwt.sign(
    { sub: secrets.demoUser, role: 'transportista' },
    secrets.jwtSecret,
    {
      algorithm: 'HS256',
      expiresIn: '1h',
      issuer: 'logixpay-api',
      audience: 'logixportal',
    }
  );

  return res.status(200).json({
    token,
    token_type: 'Bearer',
    expires_in: 3600,
  });
});

// Ruta 3: Consulta protegida por Bearer JWT
app.get('/api/v1/liquidaciones', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token Bearer requerido' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Token Bearer vacío' });
  }

  let secrets;
  try {
    secrets = await getSecrets();
  } catch (err) {
    console.error('Error cargando secretos:', err.name, err.message);
    return res.status(503).json({ error: 'Servicio temporalmente no disponible' });
  }

  try {
    const payload = jwt.verify(token, secrets.jwtSecret, {
      algorithms: ['HS256'],
      issuer: 'logixpay-api',
      audience: 'logixportal',
    });
    return res.status(200).json({
      usuario: payload.sub,
      atendido_por: { az: AZ, instance_id: INSTANCE_ID },
      liquidaciones: LIQUIDACIONES,
    });
  } catch (_err) {
    return res.status(401).json({ error: 'Token inválido o expirado' });
  }
});

// Manejador de JSON malformado
app.use((err, _req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido' });
  }
  return next(err);
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`LogixPay-API escuchando en puerto ${PORT} (az=${AZ})`);
});

// Cierre limpio en docker stop durante actualizaciones
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
