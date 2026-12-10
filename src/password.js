
const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

// Создание хеша пароля
async function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');

    const hash = await scrypt(password, salt, 64);

    return `scrypt$${salt}$${hash.toString('hex')}`;
}

// Проверка пароля
async function verifyPassword(password, storedHash) {
    if (!storedHash) {
        return false;
    }

    const parts = storedHash.split('$');

    if (parts.length !== 3 || parts[0] !== 'scrypt') {
        return false;
    }

    const salt = parts[1];
    const originalHash = Buffer.from(parts[2], 'hex');

    const hash = await scrypt(password, salt, 64);

    if (originalHash.length !== hash.length) {
        return false;
    }

    return crypto.timingSafeEqual(originalHash, hash);
}

module.exports = {
    hashPassword,
    verifyPassword
};
