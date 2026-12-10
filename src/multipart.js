// Минимальный обработчик multipart/form-data для небольших учебных загрузок.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function uploadError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function multipartUpload({
  fieldName,
  destination,
  maxBytes = 5 * 1024 * 1024,
  allowedExtensions = [],
}) {
  return (req, res, next) => {
    if (!req.headers['content-type']?.startsWith('multipart/form-data')) {
      return next();
    }

    const match = req.headers['content-type'].match(
      /boundary=(?:(?:"([^"]+)")|([^;]+))/i
    );

    if (!match) {
      return next(uploadError('Некорректная форма загрузки файла.'));
    }

    const boundary = Buffer.from(`--${match[1] || match[2]}`);
    const chunks = [];
    let total = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      total += chunk.length;

      if (total > maxBytes + 256 * 1024) {
        tooLarge = true;
        return;
      }

      if (!tooLarge) {
        chunks.push(chunk);
      }
    });

    req.on('end', () => {
      try {
        if (tooLarge) {
          return next(uploadError(
            'Размер запроса слишком большой. Максимальный размер файла — 5 МБ.',
            413
          ));
        }

        const buffer = Buffer.concat(chunks);
        const fields = {};
        let file = null;
        let cursor = 0;

        while (cursor < buffer.length) {
          const start = buffer.indexOf(boundary, cursor);
          if (start < 0) break;

          let partStart = start + boundary.length;

          if (buffer.subarray(partStart, partStart + 2).toString() === '--') {
            break;
          }

          if (buffer.subarray(partStart, partStart + 2).toString() === '\r\n') {
            partStart += 2;
          }

          const headerEnd = buffer.indexOf(
            Buffer.from('\r\n\r\n'),
            partStart
          );

          if (headerEnd < 0) break;

          const headers = buffer
            .subarray(partStart, headerEnd)
            .toString('utf8');

          const nextBoundary = buffer.indexOf(
            boundary,
            headerEnd + 4
          );

          if (nextBoundary < 0) break;

          let dataEnd = nextBoundary;

          if (buffer.subarray(dataEnd - 2, dataEnd).toString() === '\r\n') {
            dataEnd -= 2;
          }

          const data = buffer.subarray(headerEnd + 4, dataEnd);
          const name = (headers.match(/name="([^"]+)"/i) || [])[1];
          const filenameMatch = (headers.match(/filename="([^"]*)"/i) || []);

          if (filenameMatch[1] !== undefined && name === fieldName && filenameMatch[1]) {
            const originalFilename = filenameMatch[1];
            const ext = path.extname(originalFilename).toLowerCase();

            if (!allowedExtensions.includes(ext)) {
              return next(uploadError(
                'Недопустимый формат файла. Допустимые форматы: PDF, DOC, DOCX.'
              ));
            }

            if (data.length > maxBytes) {
              return next(uploadError(
                'Файл превышает допустимый размер 5 МБ.',
                413
              ));
            }

            const contentType = (
              (headers.match(/content-type:\s*([^\r\n]+)/i) || [])[1] ||
              'application/octet-stream'
            ).trim().toLowerCase();

            const allowedMime = {
              '.pdf': ['application/pdf'],
              '.doc': ['application/msword', 'application/octet-stream'],
              '.docx': [
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'application/octet-stream',
              ],
              '.jpg': ['image/jpeg'],
              '.jpeg': ['image/jpeg'],
              '.png': ['image/png'],
            };

            if (
              allowedMime[ext] &&
              !allowedMime[ext].includes(contentType)
            ) {
              return next(uploadError(
                'Тип содержимого файла не соответствует расширению.'
              ));
            }

            fs.mkdirSync(destination, { recursive: true });

            const filename = `${crypto.randomUUID()}${ext}`;

            fs.writeFileSync(
              path.join(destination, filename),
              data,
              { flag: 'wx' }
            );

            file = {
              filename,
              path: path.join(destination, filename),
              originalname: path.basename(originalFilename),
              size: data.length,
            };
          } else if (name) {
            fields[name] = data.toString('utf8');
          }

          cursor = nextBoundary;
        }

        req.body = fields;
        req.file = file;

        next();
      } catch (err) {
        next(err);
      }
    });

    req.on('error', next);
  };
}

module.exports = { multipartUpload };