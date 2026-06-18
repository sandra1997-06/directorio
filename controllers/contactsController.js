const { validarCedula, validarRuc } = require('../validacion');
const {
  MAX_IMPORT_FILE_SIZE_BYTES,
  importContactsFromCsv,
} = require('../services/contactImportService');

const TIPOS_CONTACTO = new Set(['persona', 'empresa']);

function clean(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function hasErrors(errors) {
  return Object.keys(errors).length > 0;
}

function contactFromBody(body) {
  return {
    tipo: clean(body.tipo),
    identificacion: clean(body.identificacion),
    nombres: clean(body.nombres),
    apellidos: clean(body.apellidos),
    razon_social: clean(body.razon_social),
    phone: clean(body.phone),
    email: clean(body.email),
    direccion: clean(body.direccion),
  };
}

function validatePhone(phone) {
  if (!phone) return null;
  if (/^-/.test(phone)) return 'El telefono no debe ser negativo.';
  if (!/^[0-9+\-()\s]+$/.test(phone)) return 'El telefono no debe contener letras.';

  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return 'El telefono debe tener entre 7 y 15 digitos.';
  }

  return null;
}

function validateEmail(email) {
  if (!email) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'El email no tiene un formato valido.';
  }

  return null;
}

function validateContact(contact, contactsRepository, currentId = null) {
  const errors = {};

  if (!TIPOS_CONTACTO.has(contact.tipo)) {
    errors.tipo = 'Seleccione si el contacto es persona o empresa.';
  }

  if (!contact.identificacion) {
    errors.identificacion = 'La identificacion es obligatoria.';
  } else if (contact.tipo === 'persona' && !validarCedula(contact.identificacion)) {
    errors.identificacion = 'La cedula debe tener 10 digitos y ser valida.';
  } else if (contact.tipo === 'empresa' && !validarRuc(contact.identificacion)) {
    errors.identificacion = 'El RUC debe tener 13 digitos y ser valido.';
  }

  if (contact.tipo === 'persona') {
    if (!contact.nombres) errors.nombres = 'Los nombres son obligatorios.';
    if (!contact.apellidos) errors.apellidos = 'Los apellidos son obligatorios.';
  }

  if (contact.tipo === 'empresa' && !contact.razon_social) {
    errors.razon_social = 'La razon social es obligatoria.';
  }

  const phoneError = validatePhone(contact.phone);
  if (phoneError) errors.phone = phoneError;

  const emailError = validateEmail(contact.email);
  if (emailError) errors.email = emailError;

  if (!errors.identificacion && contact.identificacion) {
    const duplicate = contactsRepository.findContactByIdentification(contact.identificacion, currentId);
    if (duplicate) {
      errors.identificacion = 'La identificacion ya existe.';
    }
  }

  return errors;
}

function renderNotFound(res) {
  return res.status(404).render('error', {
    title: 'Contacto no encontrado',
    message: 'Contacto no encontrado',
  });
}

function renderImportForm(res, options = {}) {
  return res.status(options.status || 200).render('contacts/import', {
    title: 'Importar contactos',
    error: options.error,
    result: options.result,
    maxFileSizeMb: MAX_IMPORT_FILE_SIZE_BYTES / 1024 / 1024,
  });
}

function createContactsController({ contactsRepository }) {
  return {
    index(req, res) {
      const contacts = contactsRepository.listContacts();
      res.render('contacts/index', { title: 'Directorio', contacts });
    },

    search(req, res) {
      const q = (req.query.q || '').trim();
      const contacts = q
        ? contactsRepository.searchContacts(q)
        : contactsRepository.listContacts();
      res.render('contacts/search-results', { layout: false, contacts });
    },

    new(req, res) {
      res.render('contacts/new', {
        title: 'Anadir contacto',
        contact: { tipo: 'persona' },
        errors: {},
      });
    },

    importNew(req, res) {
      return renderImportForm(res);
    },

    importCreate(req, res) {
      if (req.uploadError) {
        return renderImportForm(res, {
          status: 422,
          error: req.uploadError,
        });
      }

      if (!req.file) {
        return renderImportForm(res, {
          status: 422,
          error: 'Seleccione un archivo CSV para importar.',
        });
      }

      try {
        const csvContent = req.file.buffer.toString('utf8');
        const result = importContactsFromCsv(csvContent, contactsRepository);
        return renderImportForm(res, { result });
      } catch (error) {
        return renderImportForm(res, {
          status: 422,
          error: `No se pudo leer el CSV: ${error.message}`,
        });
      }
    },

    create(req, res) {
      const contact = contactFromBody(req.body);
      const errors = validateContact(contact, contactsRepository);

      if (hasErrors(errors)) {
        return res.status(422).render('contacts/new', {
          title: 'Anadir contacto',
          contact,
          errors,
        });
      }

      contactsRepository.createContact(contact);
      return res.redirect('/');
    },

    show(req, res) {
      const contact = contactsRepository.findContactById(req.params.id);

      if (!contact) {
        return renderNotFound(res);
      }

      return res.render('contacts/show', { title: contact.name, contact });
    },

    edit(req, res) {
      const contact = contactsRepository.findContactById(req.params.id);

      if (!contact) {
        return renderNotFound(res);
      }

      return res.render('contacts/edit', { title: 'Editar contacto', contact, errors: {} });
    },

    update(req, res) {
      const existingContact = contactsRepository.findContactById(req.params.id);

      if (!existingContact) {
        return renderNotFound(res);
      }

      const contact = {
        ...existingContact,
        ...contactFromBody(req.body),
      };
      const errors = validateContact(contact, contactsRepository, existingContact.id);

      if (hasErrors(errors)) {
        return res.status(422).render('contacts/edit', {
          title: 'Editar contacto',
          contact,
          errors,
        });
      }

      contactsRepository.updateContact(req.params.id, contact);
      return res.redirect(`/contacts/${req.params.id}`);
    },
  };
}

module.exports = createContactsController;
