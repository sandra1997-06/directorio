const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const request = require('supertest');

const { createApp } = require('../app');

function createTestApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'directorio-import-test-'));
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

function attachCsv(req, csv, filename = 'contactos.csv') {
  return req.attach('contactsFile', Buffer.from(csv, 'utf8'), {
    filename,
    contentType: 'text/csv',
  });
}

test('GET /contacts/import renders the import form', async () => {
  const { app, close } = createTestApp();

  try {
    const response = await request(app).get('/contacts/import');

    assert.equal(response.status, 200);
    assert.match(response.text, /Importar contactos/);
    assert.match(response.text, /Archivo CSV/);
  } finally {
    close();
  }
});

test('POST /contacts/import imports exercise CSV rows as pending contacts', async () => {
  const { app, close } = createTestApp();
  const csv = [
    'tipo,nombres,apellidos,razon_social,telefono,email,direccion',
    'persona,Juan Carlos,Perez Moncayo,,0991234567,jperez@gmail.com,Av. Amazonas',
    'empresa,,,Floristeria La Orquidea,(02) 2456789,ventas@laorquidea.ec,Av. 6 de Diciembre',
  ].join('\n');

  try {
    const response = await attachCsv(
      request(app).post('/contacts/import'),
      csv
    );

    assert.equal(response.status, 200);
    assert.match(response.text, /Total procesado: 2/);
    assert.match(response.text, /Contactos creados: 2/);

    const indexResponse = await request(app).get('/');

    assert.equal(indexResponse.status, 200);
    assert.match(indexResponse.text, /Juan Carlos Perez Moncayo/);
    assert.match(indexResponse.text, /Floristeria La Orquidea/);
    assert.match(indexResponse.text, /Pendiente/);

    const detailResponse = await request(app).get('/contacts/1');
    assert.match(detailResponse.text, /Av. Amazonas/);
  } finally {
    close();
  }
});

test('POST /contacts/import skips duplicated contacts', async () => {
  const { app, close } = createTestApp();
  const csv = [
    'tipo,nombres,apellidos,razon_social,telefono,email,direccion',
    'persona,Ada,Lovelace,,0991234567,ada@example.com,Quito',
  ].join('\n');

  try {
    await attachCsv(request(app).post('/contacts/import'), csv);
    const response = await attachCsv(request(app).post('/contacts/import'), csv);

    assert.equal(response.status, 200);
    assert.match(response.text, /Contactos creados: 0/);
    assert.match(response.text, /Duplicados omitidos: 1/);
  } finally {
    close();
  }
});

test('POST /contacts/import imports Google Contacts CSV', async () => {
  const { app, close } = createTestApp();
  const csv = [
    'Name,Given Name,Family Name,E-mail 1 - Value,Phone 1 - Value,Address 1 - Formatted',
    'Grace Hopper,Grace,Hopper,grace@example.com,0987654321,Centro',
  ].join('\n');

  try {
    const response = await attachCsv(
      request(app).post('/contacts/import'),
      csv,
      'google.csv'
    );

    assert.equal(response.status, 200);
    assert.match(response.text, /Contactos creados: 1/);

    const indexResponse = await request(app).get('/');
    assert.match(indexResponse.text, /Grace Hopper/);
    assert.match(indexResponse.text, /grace@example.com/);
  } finally {
    close();
  }
});

test('POST /contacts/import reports row errors without stopping the import', async () => {
  const { app, close } = createTestApp();
  const csv = [
    'tipo,nombres,apellidos,razon_social,telefono,email,direccion',
    'persona,Ada,Lovelace,,0991234567,ada@example.com,Quito',
    'persona,Error,Telefono,,099ABC1234,error@example.com,Cuenca',
  ].join('\n');

  try {
    const response = await attachCsv(request(app).post('/contacts/import'), csv);

    assert.equal(response.status, 200);
    assert.match(response.text, /Contactos creados: 1/);
    assert.match(response.text, /Filas con error: 1/);
    assert.match(response.text, /El telefono no debe contener letras/);

    const indexResponse = await request(app).get('/');
    assert.match(indexResponse.text, /Ada Lovelace/);
    assert.doesNotMatch(indexResponse.text, /Error Telefono/);
  } finally {
    close();
  }
});

test('POST /contacts/import rejects non CSV files', async () => {
  const { app, close } = createTestApp();

  try {
    const response = await attachCsv(
      request(app).post('/contacts/import'),
      'hola',
      'contactos.txt'
    );

    assert.equal(response.status, 422);
    assert.match(response.text, /Solo se aceptan archivos CSV/);
  } finally {
    close();
  }
});
