const express = require('express');
const multer = require('multer');

const { MAX_IMPORT_FILE_SIZE_BYTES } = require('../services/contactImportService');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES },
  fileFilter(req, file, cb) {
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      req.uploadError = 'Solo se aceptan archivos CSV.';
      return cb(null, false);
    }

    return cb(null, true);
  },
});

function uploadContactsCsv(req, res, next) {
  upload.single('contactsFile')(req, res, (error) => {
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      req.uploadError = 'El archivo no debe superar 1 MB.';
      return next();
    }

    if (error) {
      req.uploadError = 'No se pudo subir el archivo CSV.';
      return next();
    }

    return next();
  });
}

function createContactsRoutes(contactsController) {
  const router = express.Router();

  router.get('/', contactsController.index);
  router.get('/contacts/new', contactsController.new);
  router.get('/contacts/import', contactsController.importNew);
  router.post('/contacts/import', uploadContactsCsv, contactsController.importCreate);
  router.get('/contacts/search', contactsController.search);
  router.post('/contacts', contactsController.create);
  router.get('/contacts/:id', contactsController.show);
  router.get('/contacts/:id/edit', contactsController.edit);
  router.post('/contacts/:id/edit', contactsController.update);

  return router;
}

module.exports = createContactsRoutes;
