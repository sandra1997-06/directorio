const Fuse = require('fuse.js');

function normalize(s) {
  if (!s) return '';
  return s.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
}

function clean(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

function buildDisplayName(contact) {
  if (contact.tipo === 'persona') {
    return [contact.nombres, contact.apellidos].filter(Boolean).join(' ').trim();
  }

  if (contact.tipo === 'empresa') {
    return contact.razon_social || '';
  }

  return contact.name || '';
}

function normalizeContact(contact) {
  const normalized = {
    tipo: clean(contact.tipo),
    identificacion: clean(contact.identificacion),
    nombres: clean(contact.nombres),
    apellidos: clean(contact.apellidos),
    razon_social: clean(contact.razon_social),
    phone: clean(contact.phone),
    email: clean(contact.email),
    direccion: clean(contact.direccion),
    name: clean(contact.name),
  };

  normalized.name = buildDisplayName(normalized) || normalized.name;
  return normalized;
}

function createContactsRepository(db) {
  let fuseIndex = null;

  function buildIndex() {
    const contacts = db.prepare('SELECT * FROM contacts ORDER BY name').all();
    fuseIndex = new Fuse(contacts, {
      keys: [
        { name: 'name',  getFn: c => normalize(c.name) },
        { name: 'tipo', getFn: c => normalize(c.tipo) },
        { name: 'identificacion', getFn: c => normalize(c.identificacion) },
        { name: 'nombres', getFn: c => normalize(c.nombres) },
        { name: 'apellidos', getFn: c => normalize(c.apellidos) },
        { name: 'razon_social', getFn: c => normalize(c.razon_social) },
        { name: 'phone', getFn: c => normalize(c.phone) },
        { name: 'email', getFn: c => normalize(c.email) },
        { name: 'direccion', getFn: c => normalize(c.direccion) },
      ],
      threshold: 0.4,
    });
    return fuseIndex;
  }

  return {
    listContacts() {
      return db.prepare('SELECT * FROM contacts ORDER BY name').all();
    },

    findContactById(id) {
      return db.prepare('SELECT * FROM contacts WHERE id = ?').get(id);
    },

    findContactByIdentification(identificacion, excludedId = null) {
      if (!identificacion) return null;

      if (excludedId) {
        return db.prepare(`
          SELECT * FROM contacts
          WHERE identificacion = ? AND id <> ?
        `).get(identificacion, excludedId);
      }

      return db.prepare('SELECT * FROM contacts WHERE identificacion = ?').get(identificacion);
    },

    createContact(contact) {
      const normalized = normalizeContact(contact);
      const result = db.prepare(`
        INSERT INTO contacts (
          tipo,
          identificacion,
          nombres,
          apellidos,
          razon_social,
          name,
          phone,
          email,
          direccion
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        normalized.tipo,
        normalized.identificacion,
        normalized.nombres,
        normalized.apellidos,
        normalized.razon_social,
        normalized.name,
        normalized.phone,
        normalized.email,
        normalized.direccion
      );

      fuseIndex = null;
      return result.lastInsertRowid;
    },

    searchContacts(q) {
      const normalizedQ = normalize(q);
      if (!normalizedQ) return this.listContacts();

      const fuse = fuseIndex ?? buildIndex();
      return fuse.search(normalizedQ).map(r => r.item);
    },

    updateContact(id, contact) {
      const normalized = normalizeContact(contact);
      const result = db.prepare(`
        UPDATE contacts
        SET
          tipo = ?,
          identificacion = ?,
          nombres = ?,
          apellidos = ?,
          razon_social = ?,
          name = ?,
          phone = ?,
          email = ?,
          direccion = ?
        WHERE id = ?
      `).run(
        normalized.tipo,
        normalized.identificacion,
        normalized.nombres,
        normalized.apellidos,
        normalized.razon_social,
        normalized.name,
        normalized.phone,
        normalized.email,
        normalized.direccion,
        id
      );

      fuseIndex = null;
      return result;
    },
  };
}

module.exports = createContactsRepository;
