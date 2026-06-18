const express = require('express');

function createContactsRoutes(contactsController, uploadAvatar) {
  const router = express.Router();
  const avatarUpload = uploadAvatar || ((req, res, next) => next());

  router.get('/', contactsController.index);
  router.get('/contacts/new', contactsController.new);
  router.get('/contacts/search', contactsController.search);
  router.post('/contacts', avatarUpload, contactsController.create);
  router.get('/contacts/:id', contactsController.show);
  router.get('/contacts/:id/edit', contactsController.edit);
  router.post('/contacts/:id/edit', avatarUpload, contactsController.update);

  return router;
}

module.exports = createContactsRoutes;
