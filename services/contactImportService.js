const { parse } = require('csv-parse/sync');
const { validarCedula, validarRuc } = require('../validacion');

const MAX_IMPORT_FILE_SIZE_BYTES = 1024 * 1024;

function clean(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

function normalizeText(value) {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeHeader(value) {
  return normalizeText(value).replace(/[_-]+/g, ' ');
}

function normalizeEmail(value) {
  return value ? String(value).trim().toLowerCase() : '';
}

function normalizePhone(value) {
  return value ? String(value).replace(/\D/g, '') : '';
}

function firstListValue(value) {
  const cleaned = clean(value);
  if (!cleaned) return null;

  return cleaned
    .split(/\s*:::\s*/)
    .map(part => clean(part))
    .find(Boolean) || null;
}

function getRowValue(row, candidates) {
  const valuesByHeader = new Map(
    Object.entries(row).map(([key, value]) => [normalizeHeader(key), value])
  );

  for (const candidate of candidates) {
    const value = valuesByHeader.get(normalizeHeader(candidate));
    const cleaned = firstListValue(value);
    if (cleaned) return cleaned;
  }

  return null;
}

function normalizeTipo(value) {
  const normalized = normalizeText(value);
  if (['persona', 'person', 'natural'].includes(normalized)) return 'persona';
  if (['empresa', 'company', 'organizacion', 'organization'].includes(normalized)) return 'empresa';
  return null;
}

function splitPersonName(fullName) {
  const parts = clean(fullName)?.split(/\s+/) || [];
  if (parts.length === 0) return { nombres: null, apellidos: null };
  if (parts.length === 1) return { nombres: parts[0], apellidos: null };

  return {
    nombres: parts.slice(0, -1).join(' '),
    apellidos: parts.at(-1),
  };
}

function buildDisplayName(contact) {
  if (contact.tipo === 'empresa') return contact.razon_social || '';
  return [contact.nombres, contact.apellidos].filter(Boolean).join(' ').trim();
}

function normalizeExerciseRow(row) {
  const tipo = normalizeTipo(getRowValue(row, ['tipo']));
  return {
    tipo,
    identificacion: getRowValue(row, ['identificacion', 'cedula', 'ruc']),
    nombres: getRowValue(row, ['nombres']),
    apellidos: getRowValue(row, ['apellidos']),
    razon_social: getRowValue(row, ['razon_social', 'razon social']),
    phone: getRowValue(row, ['telefono', 'phone']),
    email: getRowValue(row, ['email', 'correo']),
    direccion: getRowValue(row, ['direccion', 'address']),
  };
}

function normalizeGoogleRow(row) {
  const givenName = getRowValue(row, ['Given Name', 'First Name']);
  const familyName = getRowValue(row, ['Family Name', 'Last Name']);
  const fullName = getRowValue(row, ['Name', 'Full Name']);
  const organization = getRowValue(row, ['Organization 1 - Name', 'Organization']);
  const splitName = !givenName && !familyName ? splitPersonName(fullName) : {};
  const isCompany = organization && !givenName && !familyName;

  return {
    tipo: isCompany ? 'empresa' : 'persona',
    identificacion: getRowValue(row, ['Identification', 'Identificacion', 'RUC', 'Cedula']),
    nombres: isCompany ? null : (givenName || splitName.nombres || fullName),
    apellidos: isCompany ? null : (familyName || splitName.apellidos),
    razon_social: isCompany ? (organization || fullName) : null,
    phone: getRowValue(row, ['Phone 1 - Value', 'Phone', 'Mobile Phone', 'Home Phone']),
    email: getRowValue(row, ['E-mail 1 - Value', 'Email', 'E-mail Address']),
    direccion: getRowValue(row, ['Address 1 - Formatted', 'Address', 'Home Address']),
  };
}

function normalizeCsvRow(row) {
  const exerciseRow = normalizeExerciseRow(row);
  if (exerciseRow.tipo || exerciseRow.razon_social || exerciseRow.nombres || exerciseRow.apellidos) {
    return exerciseRow;
  }

  return normalizeGoogleRow(row);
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

function validateImportedContact(contact) {
  const errors = [];
  const name = buildDisplayName(contact);

  if (!['persona', 'empresa'].includes(contact.tipo)) {
    errors.push('Tipo de contacto no reconocido.');
  }

  if (!name) {
    errors.push('El contacto no tiene nombre o razon social.');
  }

  if (contact.identificacion) {
    if (contact.tipo === 'persona' && !validarCedula(contact.identificacion)) {
      errors.push('La cedula no es valida.');
    }

    if (contact.tipo === 'empresa' && !validarRuc(contact.identificacion)) {
      errors.push('El RUC no es valido.');
    }
  }

  const phoneError = validatePhone(contact.phone);
  if (phoneError) errors.push(phoneError);

  const emailError = validateEmail(contact.email);
  if (emailError) errors.push(emailError);

  return errors;
}

function contactHasSecondaryData(contact) {
  return Boolean(contact.email || contact.phone || contact.direccion || contact.identificacion);
}

function dedupeKeys(contact) {
  const keys = [];
  const name = normalizeText(buildDisplayName(contact));
  const tipo = contact.tipo || 'pendiente';
  const email = normalizeEmail(contact.email);
  const phone = normalizePhone(contact.phone);
  const direccion = normalizeText(contact.direccion);

  if (contact.identificacion) {
    keys.push(`identificacion:${contact.identificacion}`);
  }

  if (email) {
    keys.push(`email:${email}`);
    if (name) keys.push(`nombre-email:${name}:${email}`);
  }

  if (phone && name) {
    keys.push(`tipo-nombre-phone:${tipo}:${name}:${phone}`);
    keys.push(`nombre-phone:${name}:${phone}`);
  }

  if (direccion && name) {
    keys.push(`tipo-nombre-direccion:${tipo}:${name}:${direccion}`);
    keys.push(`nombre-direccion:${name}:${direccion}`);
  }

  if (name && !contactHasSecondaryData(contact)) {
    keys.push(`tipo-nombre:${tipo}:${name}`);
    keys.push(`nombre:${name}`);
  }

  return keys;
}

function nameKey(contact) {
  const name = normalizeText(buildDisplayName(contact));
  return name ? `nombre:${name}` : null;
}

function createDeduper(existingContacts) {
  const keys = new Set();
  const names = new Set();

  function add(contact) {
    for (const key of dedupeKeys(contact)) {
      keys.add(key);
    }

    const key = nameKey(contact);
    if (key) names.add(key);
  }

  function findDuplicate(contact) {
    for (const key of dedupeKeys(contact)) {
      if (keys.has(key)) return 'Duplicado';
    }

    const key = nameKey(contact);
    if (key && !contactHasSecondaryData(contact) && names.has(key)) {
      return 'Duplicado por nombre';
    }

    return null;
  }

  for (const contact of existingContacts) {
    add(contact);
  }

  return { add, findDuplicate };
}

function parseCsv(csvContent) {
  return parse(csvContent, {
    bom: true,
    columns: true,
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true,
  });
}

function importContactsFromCsv(csvContent, contactsRepository) {
  const rows = parseCsv(csvContent);
  const result = {
    total: rows.length,
    created: 0,
    skipped: [],
    errors: [],
  };
  const deduper = createDeduper(contactsRepository.listContacts());

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const contact = normalizeCsvRow(row);
    const errors = validateImportedContact(contact);

    if (errors.length > 0) {
      result.errors.push({
        rowNumber,
        message: errors.join(' '),
      });
      return;
    }

    const duplicateReason = deduper.findDuplicate(contact);
    if (duplicateReason) {
      result.skipped.push({
        rowNumber,
        name: buildDisplayName(contact),
        reason: duplicateReason,
      });
      return;
    }

    try {
      contactsRepository.createContact(contact);
      deduper.add(contact);
      result.created += 1;
    } catch (error) {
      result.errors.push({
        rowNumber,
        message: error.message,
      });
    }
  });

  return result;
}

module.exports = {
  MAX_IMPORT_FILE_SIZE_BYTES,
  importContactsFromCsv,
};
