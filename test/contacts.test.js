const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const request = require('supertest');

const { createApp } = require('../app');

function createTestApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'directorio-test-'));
  const dbPath = path.join(dir, 'contacts.db');
  const app = createApp({ dbPath });

  return {
    app,
    close() {
      app.locals.db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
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
