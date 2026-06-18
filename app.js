const path = require('path');
const express = require('express');
const { engine } = require('express-handlebars');

const { avatarColor, avatarInitials, avatarUrl } = require('./avatar');
const { createAvatarUploadMiddleware } = require('./avatarUpload');
const { createConnection } = require('./db/connection');
const { migrate } = require('./db/migrate');
const createContactsRepository = require('./repositories/contactsRepository');
const createContactsController = require('./controllers/contactsController');
const createContactsRoutes = require('./routes/contactsRoutes');

function createApp(options = {}) {
  const db = options.db || createConnection(options.dbPath);
  // Las fotos se guardan en disco y SQLite conserva solo el nombre para mantener la base liviana.
  const uploadsDir = options.uploadsDir || path.join(__dirname, 'uploads', 'avatars');
  migrate(db);

  const app = express();
  const contactsRepository = createContactsRepository(db);
  const contactsController = createContactsController({ contactsRepository, uploadsDir });
  const uploadAvatar = createAvatarUploadMiddleware({ uploadsDir });

  app.engine('handlebars', engine({
    defaultLayout: 'main',
    helpers: {
      avatarColor,
      avatarInitials,
      avatarUrl,
      defaultValue(value) {
        return value || '-';
      },
      pendingValue(value) {
        return value || 'Pendiente';
      },
      contactTypeLabel(tipo) {
        if (tipo === 'persona') return 'Persona';
        if (tipo === 'empresa') return 'Empresa';
        return 'Pendiente';
      },
      contactTypeClass(tipo) {
        if (tipo === 'persona') return 'persona';
        if (tipo === 'empresa') return 'empresa';
        return 'pendiente';
      },
      formatDate(value) {
        return value ? String(value).slice(0, 10) : '-';
      },
      selected(value, expected) {
        return (value || '') === expected ? 'selected' : '';
      },
      eq(a, b) {
        return a === b;
      },
      concat(...parts) {
        return parts.slice(0, -1).join('');
      },
    },
  }));
  app.set('view engine', 'handlebars');
  app.set('views', path.join(__dirname, 'views'));

  app.use(express.urlencoded({ extended: false }));
  app.use('/uploads/avatars', express.static(uploadsDir));
  app.use('/', createContactsRoutes(contactsController, uploadAvatar));

  app.use((req, res) => {
    res.status(404).render('error', {
      title: 'Pagina no encontrada',
      message: 'La pagina solicitada no existe.',
    });
  });

  app.locals.db = db;

  return app;
}

module.exports = { createApp };
