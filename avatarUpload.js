const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const sharp = require('sharp');

sharp.cache(false);

const MAX_AVATAR_SIZE = 2 * 1024 * 1024;
const AVATAR_SIZE = 320;
const AVATAR_QUALITY = 80;
const ALLOWED_TYPES = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
};

class AvatarUploadError extends Error {}

function ensureUploadsDir(uploadsDir) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

function isAllowedFile(file) {
  const extensions = ALLOWED_TYPES[file.mimetype];
  if (!extensions) return false;

  const originalExtension = path.extname(file.originalname || '').toLowerCase();
  return extensions.includes(originalExtension);
}

function extensionFor(file) {
  return ALLOWED_TYPES[file.mimetype][0];
}

function hasValidSignature(file) {
  const bytes = fs.readFileSync(file.path);

  if (file.mimetype === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (file.mimetype === 'image/png') {
    return bytes.length >= 8
      && bytes[0] === 0x89
      && bytes[1] === 0x50
      && bytes[2] === 0x4e
      && bytes[3] === 0x47
      && bytes[4] === 0x0d
      && bytes[5] === 0x0a
      && bytes[6] === 0x1a
      && bytes[7] === 0x0a;
  }

  if (file.mimetype === 'image/webp') {
    return bytes.length >= 12
      && bytes.subarray(0, 4).toString('ascii') === 'RIFF'
      && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  }

  return false;
}

function createAvatarUploadMiddleware({ uploadsDir }) {
  ensureUploadsDir(uploadsDir);

  const storage = multer.diskStorage({
    destination(req, file, cb) {
      cb(null, uploadsDir);
    },
    filename(req, file, cb) {
      cb(null, `tmp-${crypto.randomUUID()}${extensionFor(file)}`);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: MAX_AVATAR_SIZE,
      files: 1,
    },
    fileFilter(req, file, cb) {
      if (isAllowedFile(file)) {
        return cb(null, true);
      }

      return cb(new AvatarUploadError('La foto debe ser JPG, PNG o WebP.'));
    },
  }).single('avatar');

  return function avatarUpload(req, res, next) {
    upload(req, res, async (error) => {
      if (!error) {
        if (req.file && !hasValidSignature(req.file)) {
          deleteAvatarFile(uploadsDir, req.file.filename);
          req.file = undefined;
          req.avatarUploadError = 'La foto debe ser JPG, PNG o WebP.';
        }

        if (req.file) {
          try {
            const finalFilename = `${crypto.randomUUID()}.webp`;
            const finalPath = path.join(uploadsDir, finalFilename);

            const avatarBuffer = await sharp(req.file.path)
              .rotate()
              .resize(AVATAR_SIZE, AVATAR_SIZE, {
                fit: 'cover',
                position: 'center',
              })
              .webp({ quality: AVATAR_QUALITY })
              .toBuffer();

            fs.writeFileSync(finalPath, avatarBuffer);
            deleteAvatarFile(uploadsDir, req.file.filename);
            req.file.filename = finalFilename;
            req.file.path = finalPath;
            req.file.mimetype = 'image/webp';
          } catch (processingError) {
            deleteAvatarFile(uploadsDir, req.file.filename);
            req.file = undefined;
            req.avatarUploadError = 'La foto no se pudo procesar como imagen valida.';
          }
        }

        return next();
      }

      if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
        req.avatarUploadError = 'La foto no debe superar 2 MB.';
        return next();
      }

      if (error instanceof multer.MulterError) {
        req.avatarUploadError = 'Solo se permite una foto JPG, PNG o WebP.';
        return next();
      }

      if (error instanceof AvatarUploadError) {
        req.avatarUploadError = error.message;
        return next();
      }

      return next(error);
    });
  };
}

function deleteAvatarFile(uploadsDir, filename) {
  if (!filename) return;

  const target = path.join(uploadsDir, path.basename(filename));
  fs.rmSync(target, { force: true });
}

module.exports = {
  AVATAR_SIZE,
  createAvatarUploadMiddleware,
  deleteAvatarFile,
  MAX_AVATAR_SIZE,
};
