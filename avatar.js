const path = require('path');

const AVATAR_COLORS = [
  '#2563eb',
  '#0f766e',
  '#b45309',
  '#be123c',
  '#4f46e5',
  '#15803d',
  '#a21caf',
  '#c2410c',
  '#047857',
  '#0369a1',
];

function clean(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function displayName(contact) {
  if (!contact) return 'Contacto';

  if (contact.tipo === 'persona') {
    const personName = [contact.nombres, contact.apellidos].map(clean).filter(Boolean).join(' ');
    if (personName) return personName;
  }

  if (contact.tipo === 'empresa') {
    const companyName = clean(contact.razon_social);
    if (companyName) return companyName;
  }

  return clean(contact.name) || 'Contacto';
}

function avatarInitials(contact) {
  const words = displayName(contact).split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toLocaleUpperCase('es');
  return `${words[0][0]}${words[1][0]}`.toLocaleUpperCase('es');
}

function normalizedName(contact) {
  return displayName(contact)
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase();
}

function hash(value) {
  let result = 0;
  for (const char of value) {
    result = ((result << 5) - result + char.charCodeAt(0)) | 0;
  }
  return Math.abs(result);
}

function avatarColor(contact) {
  const index = hash(normalizedName(contact)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[index];
}

function avatarUrl(contact) {
  const filename = clean(contact && contact.avatar_filename);
  if (!filename) return '';
  return `/uploads/avatars/${encodeURIComponent(path.basename(filename))}`;
}

module.exports = {
  avatarColor,
  avatarInitials,
  avatarUrl,
};
