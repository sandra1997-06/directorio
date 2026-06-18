const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const sharp = require('sharp');
const request = require('supertest');

const { createApp } = require('../app');
const { AVATAR_SIZE, MAX_AVATAR_SIZE } = require('../avatarUpload');

sharp.cache(false);

function createTestApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'directorio-test-'));
  const dbPath = path.join(dir, 'contacts.db');
  const uploadsDir = path.join(dir, 'uploads', 'avatars');
  const app = createApp({ dbPath, uploadsDir });

  return {
    app,
    uploadsDir,
    close() {
      app.locals.db.close();
      fs.rmSync(dir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    },
  };
}

function postMultipartContact(app, url, contact) {
  const req = request(app).post(url);
  for (const [key, value] of Object.entries(contact)) {
    req.field(key, value);
  }
  return req;
}

async function pngBytes(width = 96, height = 160) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: '#3b82f6',
    },
  }).png().toBuffer();
}

function persona(overrides = {}) {
  return {
    tipo: 'persona',
    identificacion: '1712345675',
    nombres: 'Ada',
    apellidos: 'Lovelace',
    phone: '0991234567',
    email: 'ada@example.com',
    ...overrides,
  };
}

function empresa(overrides = {}) {
  return {
    tipo: 'empresa',
    identificacion: '1790085783001',
    razon_social: 'Floristeria La Orquidea',
    phone: '(02) 2456789',
    email: 'ventas@laorquidea.ec',
    ...overrides,
  };
}

test('GET / renders the contacts index', async () => {
  const { app, close } = createTestApp();

  try {
    const response = await request(app).get('/');

    assert.equal(response.status, 200);
    assert.match(response.text, /Directorio/);
    assert.match(response.text, /Anadir contacto/);
  } finally {
    close();
  }
});

test('POST /contacts creates a person and redirects to the index', async () => {
  const { app, close } = createTestApp();

  try {
    const createResponse = await request(app)
      .post('/contacts')
      .type('form')
      .send(persona());

    assert.equal(createResponse.status, 302);
    assert.equal(createResponse.headers.location, '/');

    const indexResponse = await request(app).get('/');

    assert.equal(indexResponse.status, 200);
    assert.match(indexResponse.text, /Persona/);
    assert.match(indexResponse.text, /Ada Lovelace/);
    assert.match(indexResponse.text, /1712345675/);
    assert.match(indexResponse.text, /ada@example.com/);
  } finally {
    close();
  }
});

test('contacts render deterministic initial avatars without photos', async () => {
  const { app, close } = createTestApp();

  try {
    await request(app)
      .post('/contacts')
      .type('form')
      .send(persona());

    const firstResponse = await request(app).get('/');
    const secondResponse = await request(app).get('/');
    const detailResponse = await request(app).get('/contacts/1');

    assert.equal(firstResponse.status, 200);
    assert.equal(secondResponse.status, 200);
    assert.equal(detailResponse.status, 200);
    assert.match(firstResponse.text, /class="avatar avatar-small"/);
    assert.match(firstResponse.text, /<span class="avatar-initials">AL<\/span>/);
    assert.match(detailResponse.text, /class="avatar avatar-large"/);
    assert.match(detailResponse.text, /<span class="avatar-initials">AL<\/span>/);

    const colorMatch = firstResponse.text.match(/style="background-color: (#[0-9a-f]{6});" aria-hidden="true">\s*<span class="avatar-initials">AL<\/span>/i);
    assert.ok(colorMatch);
    assert.match(secondResponse.text, new RegExp(`background-color: ${colorMatch[1]};`));
  } finally {
    close();
  }
});

test('POST /contacts stores an uploaded avatar as a square WebP', async () => {
  const { app, uploadsDir, close } = createTestApp();

  try {
    const createResponse = await postMultipartContact(app, '/contacts', persona())
      .attach('avatar', await pngBytes(), {
        filename: 'ada.png',
        contentType: 'image/png',
      });

    assert.equal(createResponse.status, 302);

    const row = app.locals.db
      .prepare('SELECT avatar_filename FROM contacts WHERE id = ?')
      .get(1);

    assert.match(row.avatar_filename, /^[0-9a-f-]+\.webp$/);

    const avatarPath = path.join(uploadsDir, row.avatar_filename);
    assert.equal(fs.existsSync(avatarPath), true);

    const metadata = await sharp(fs.readFileSync(avatarPath)).metadata();
    assert.equal(metadata.width, AVATAR_SIZE);
    assert.equal(metadata.height, AVATAR_SIZE);
    assert.equal(metadata.format, 'webp');

    const detailResponse = await request(app).get('/contacts/1');
    assert.equal(detailResponse.status, 200);
    assert.match(detailResponse.text, new RegExp(`/uploads/avatars/${row.avatar_filename}`));
  } finally {
    close();
  }
});

test('POST /contacts rejects non-image avatars', async () => {
  const { app, close } = createTestApp();

  try {
    const response = await postMultipartContact(app, '/contacts', persona())
      .attach('avatar', Buffer.from('not an image'), {
        filename: 'avatar.txt',
        contentType: 'text/plain',
      });

    assert.equal(response.status, 422);
    assert.match(response.text, /La foto debe ser JPG, PNG o WebP/);

    const count = app.locals.db.prepare('SELECT COUNT(*) AS total FROM contacts').get();
    assert.equal(count.total, 0);
  } finally {
    close();
  }
});

test('POST /contacts rejects avatars over 2 MB', async () => {
  const { app, close } = createTestApp();

  try {
    const response = await postMultipartContact(app, '/contacts', persona())
      .attach('avatar', Buffer.concat([
        await pngBytes(),
        Buffer.alloc(MAX_AVATAR_SIZE),
      ]), {
        filename: 'large.png',
        contentType: 'image/png',
      });

    assert.equal(response.status, 422);
    assert.match(response.text, /La foto no debe superar 2 MB/);

    const count = app.locals.db.prepare('SELECT COUNT(*) AS total FROM contacts').get();
    assert.equal(count.total, 0);
  } finally {
    close();
  }
});

test('POST /contacts creates a company and shows it with company color label', async () => {
  const { app, close } = createTestApp();

  try {
    const createResponse = await request(app)
      .post('/contacts')
      .type('form')
      .send(empresa());

    assert.equal(createResponse.status, 302);

    const indexResponse = await request(app).get('/');

    assert.equal(indexResponse.status, 200);
    assert.match(indexResponse.text, /Empresa/);
    assert.match(indexResponse.text, /Floristeria La Orquidea/);
    assert.match(indexResponse.text, /1790085783001/);
  } finally {
    close();
  }
});

test('POST /contacts rejects an invalid identification', async () => {
  const { app, close } = createTestApp();

  try {
    const response = await request(app)
      .post('/contacts')
      .type('form')
      .send(persona({ identificacion: '1712345670' }));

    assert.equal(response.status, 422);
    assert.match(response.text, /La cedula debe tener 10 digitos y ser valida/);

    const indexResponse = await request(app).get('/');
    assert.doesNotMatch(indexResponse.text, /Ada Lovelace/);
  } finally {
    close();
  }
});

test('POST /contacts rejects duplicate identification numbers', async () => {
  const { app, close } = createTestApp();

  try {
    await request(app)
      .post('/contacts')
      .type('form')
      .send(persona());

    const response = await request(app)
      .post('/contacts')
      .type('form')
      .send(persona({
        nombres: 'Grace',
        apellidos: 'Hopper',
        email: 'grace@example.com',
      }));

    assert.equal(response.status, 422);
    assert.match(response.text, /La identificacion ya existe/);
  } finally {
    close();
  }
});

test('POST /contacts rejects phone numbers with letters', async () => {
  const { app, close } = createTestApp();

  try {
    const response = await request(app)
      .post('/contacts')
      .type('form')
      .send(persona({ phone: '099ABC1234' }));

    assert.equal(response.status, 422);
    assert.match(response.text, /El telefono no debe contener letras/);
  } finally {
    close();
  }
});

test('GET /contacts/:id renders an existing contact', async () => {
  const { app, close } = createTestApp();

  try {
    await request(app)
      .post('/contacts')
      .type('form')
      .send(persona({
        nombres: 'Grace',
        apellidos: 'Hopper',
        identificacion: '1700102039',
        phone: '0987654321',
        email: 'grace@example.com',
      }));

    const response = await request(app).get('/contacts/1');

    assert.equal(response.status, 200);
    assert.match(response.text, /Grace Hopper/);
    assert.match(response.text, /1700102039/);
    assert.match(response.text, /0987654321/);
  } finally {
    close();
  }
});

test('GET /contacts/:id/edit renders the edit form', async () => {
  const { app, close } = createTestApp();

  try {
    await request(app)
      .post('/contacts')
      .type('form')
      .send(persona({
        nombres: 'Katherine',
        apellidos: 'Johnson',
        identificacion: '1804455663',
        email: 'kat@example.com',
      }));

    const response = await request(app).get('/contacts/1/edit');

    assert.equal(response.status, 200);
    assert.match(response.text, /Editar contacto/);
    assert.match(response.text, /Katherine/);
    assert.match(response.text, /Johnson/);
  } finally {
    close();
  }
});

test('POST /contacts/:id/edit updates a contact and redirects to detail', async () => {
  const { app, close } = createTestApp();

  try {
    await request(app)
      .post('/contacts')
      .type('form')
      .send(persona({
        nombres: 'Old',
        apellidos: 'Name',
        identificacion: '0109988774',
        email: 'old@example.com',
      }));

    const updateResponse = await request(app)
      .post('/contacts/1/edit')
      .type('form')
      .send(persona({
        nombres: 'New',
        apellidos: 'Name',
        identificacion: '2212345678',
        phone: '0982222222',
        email: 'new@example.com',
      }));

    assert.equal(updateResponse.status, 302);
    assert.equal(updateResponse.headers.location, '/contacts/1');

    const detailResponse = await request(app).get('/contacts/1');

    assert.equal(detailResponse.status, 200);
    assert.match(detailResponse.text, /New Name/);
    assert.match(detailResponse.text, /2212345678/);
    assert.match(detailResponse.text, /new@example.com/);
  } finally {
    close();
  }
});

test('GET /contacts/:id returns 404 for a missing contact', async () => {
  const { app, close } = createTestApp();

  try {
    const response = await request(app).get('/contacts/999');

    assert.equal(response.status, 404);
    assert.match(response.text, /Contacto no encontrado/);
  } finally {
    close();
  }
});

test('GET /contacts/search?q= returns matching contacts', async () => {
  const { app, close } = createTestApp();
  try {
    await request(app).post('/contacts').type('form').send(persona());
    await request(app).post('/contacts').type('form').send(persona({
      nombres: 'Grace',
      apellidos: 'Hopper',
      identificacion: '1700102039',
      email: 'grace@example.com',
    }));

    const res = await request(app).get('/contacts/search?q=ada');

    assert.equal(res.status, 200);
    assert.match(res.text, /Ada Lovelace/);
    assert.doesNotMatch(res.text, /Grace Hopper/);
  } finally {
    close();
  }
});

test('GET /contacts/search?q= can search by identification', async () => {
  const { app, close } = createTestApp();
  try {
    await request(app).post('/contacts').type('form').send(empresa());

    const res = await request(app).get('/contacts/search?q=1790085783001');

    assert.equal(res.status, 200);
    assert.match(res.text, /Floristeria La Orquidea/);
  } finally {
    close();
  }
});

test('GET /contacts/search with empty q returns all contacts', async () => {
  const { app, close } = createTestApp();
  try {
    await request(app).post('/contacts').type('form').send(persona());
    await request(app).post('/contacts').type('form').send(empresa());

    const res = await request(app).get('/contacts/search?q=');

    assert.equal(res.status, 200);
    assert.match(res.text, /Ada Lovelace/);
    assert.match(res.text, /Floristeria La Orquidea/);
  } finally {
    close();
  }
});

test('legacy contacts are kept and shown as pending', async () => {
  const { app, close } = createTestApp();

  try {
    app.locals.db
      .prepare('INSERT INTO contacts (name, phone, email) VALUES (?, ?, ?)')
      .run('Contacto Antiguo', '0991111111', 'viejo@example.com');

    const response = await request(app).get('/');

    assert.equal(response.status, 200);
    assert.match(response.text, /Contacto Antiguo/);
    assert.match(response.text, /Pendiente/);
  } finally {
    close();
  }
});
