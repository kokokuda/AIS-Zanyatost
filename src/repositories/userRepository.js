
// Репозиторий пользователей: все запросы к таблице «Пользователь».
const { query, sql, getPool } = require('../db');

// Находит активного пользователя по адресу электронной почты и роли.
async function findByEmailAndRole(email, role) {
  const rows = await query(
    `SELECT Код_пользователя, ФИО, Роль, Email, ПарольХеш
       FROM Пользователь
      WHERE Email = @email AND Роль = @role AND Активен = 1`,
    {
      // Передаёт адрес электронной почты для поиска пользователя.
      email: { type: sql.NVarChar(100), value: email },
      // Передаёт роль, по которой ограничивается поиск.
      role: { type: sql.NVarChar(30), value: role }
    }
  );

  // Возвращает найденного пользователя или null, если запись отсутствует.
  return rows[0] || null;
}

// Получает список активных пользователей указанной роли
// для страницы имитации ЕСИА.
async function listByRole(role) {
  return query(
    `SELECT Код_пользователя, Код_ЕСИА, ФИО
       FROM Пользователь
      WHERE Роль = @role AND Активен = 1
      ORDER BY ФИО`,
    // Передаёт роль пользователя для фильтрации списка.
    { role: { type: sql.NVarChar(30), value: role } }
  );
}

// Находит активного пользователя по его идентификатору.
async function findById(id) {
  const rows = await query(
    `SELECT Код_пользователя, ФИО, Роль
       FROM Пользователь
      WHERE Код_пользователя = @id AND Активен = 1`,
    // Передаёт идентификатор пользователя.
    { id: { type: sql.Int, value: id } }
  );

  // Возвращает найденную запись или null, если пользователь не найден.
  return rows[0] || null;
}

// Регистрирует нового соискателя или работодателя в одной транзакции.
async function register(data) {
  // Получает пул соединений с SQL Server.
  const pool = await getPool();

  // Создаёт транзакцию на основе полученного пула соединений.
  const transaction = new sql.Transaction(pool);

  // Начинает транзакцию: все последующие операции будут выполняться в её рамках.
  await transaction.begin();

  try {
    // Создаёт запрос для проверки уникальности электронной почты и телефона.
    const check = new sql.Request(transaction);

    // Передаёт контактные данные для проверки существующих пользователей.
    check.input('email', sql.NVarChar(100), data.email);
    check.input('phone', sql.NVarChar(30), data.phone);

    // Проверяет, зарегистрированы ли уже указанные почта или телефон.
    const existing = await check.query(`
      SELECT TOP 1 Email, Телефон
        FROM dbo.Пользователь
       WHERE Email = @email OR Телефон = @phone`);

    // Если пользователь с такими контактными данными уже существует,
    // отменяет транзакцию и определяет причину отказа в регистрации.
    if (existing.recordset.length) {
      await transaction.rollback();
      const row = existing.recordset[0];
      return { created: false, reason: row.Email && row.Email.toLowerCase() === data.email.toLowerCase() ? 'EMAIL' : 'PHONE' };
    }

    // Создаёт запрос для добавления основной учётной записи пользователя.
    const userRequest = new sql.Request(transaction);

    // Формирует уникальный код ЕСИА с использованием случайного UUID.
    userRequest.input('esiaCode', sql.NVarChar(100), `REG-${require('crypto').randomUUID()}`);

    // Передаёт ФИО, роль и контактные данные нового пользователя.
    userRequest.input('fio', sql.NVarChar(200), data.fio);
    userRequest.input('role', sql.NVarChar(30), data.role);
    userRequest.input('phone', sql.NVarChar(30), data.phone);
    userRequest.input('email', sql.NVarChar(100), data.email);

    // Передаёт хеш пароля для сохранения в базе данных.
    userRequest.input('passwordHash', sql.NVarChar(255), data.passwordHash);

    // Добавляет основную запись пользователя и получает её идентификатор.
    const userResult = await userRequest.query(`
      INSERT INTO dbo.Пользователь (Код_ЕСИА, ФИО, Роль, Активен, Телефон, Email, ПарольХеш)
      OUTPUT INSERTED.Код_пользователя AS id
      VALUES (@esiaCode, @fio, @role, 1, @phone, @email, @passwordHash)`);

    // Извлекает идентификатор только что созданного пользователя.
    const id = userResult.recordset[0].id;

    // Если регистрируется соискатель, дополнительно создаёт его профиль.
    if (data.role === 'Соискатель') {
      const profile = new sql.Request(transaction);

      // Передаёт идентификатор пользователя, дату рождения и регион.
      profile.input('id', sql.Int, id);
      profile.input('birthDate', sql.Date, new Date(`${data.birthDate}T00:00:00`));
      profile.input('region', sql.NVarChar(100), data.region);

      // Добавляет профиль соискателя и первоначально устанавливает
      // признак предпенсионера в значение 0.
      await profile.query(`
        INSERT INTO dbo.Соискатель (Код_пользователя, Дата_рождения, Регион, Предпенсионер)
        VALUES (@id, @birthDate, @region, 0)`);
    } else if (data.role === 'Работодатель') {
      // Если регистрируется работодатель, создаёт профиль организации.
      const profile = new sql.Request(transaction);

      // Передаёт идентификатор пользователя, название организации и ИНН.
      profile.input('id', sql.Int, id);
      profile.input('organization', sql.NVarChar(200), data.organization);
      profile.input('inn', sql.NVarChar(12), data.inn);

      // Добавляет сведения о работодателе в соответствующую таблицу.
      await profile.query(`
        INSERT INTO dbo.Работодатель (Код_пользователя, Организация, ИНН)
        VALUES (@id, @organization, @inn)`);
    }

    // Подтверждает транзакцию после успешного создания пользователя и профиля.
    await transaction.commit();

    // Возвращает результат регистрации и основные сведения о пользователе.
    return { created: true, id, fio: data.fio, role: data.role };
  } catch (error) {
    // При возникновении ошибки пытается отменить все изменения транзакции.
    try { await transaction.rollback(); } catch (_) {}

    // Обрабатывает ошибки нарушения уникальности записей SQL Server.
    if (error.number === 2627 || error.number === 2601) {
      return { created: false, reason: 'DUPLICATE' };
    }

    // Если ошибка не связана с дублированием, передаёт её вызывающему коду.
    throw error;
  }
}

// Экспортирует функции репозитория для использования в других модулях приложения.
module.exports = { findByEmailAndRole, listByRole, findById, register };
