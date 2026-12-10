
// Подключаем функцию выполнения SQL-запросов и типы данных SQL Server
const { query, sql } = require('../db');

// Получение статистики пользователей для панели администратора
async function dashboard() {

  // Подсчитываем общее количество пользователей,
  // количество активных и заблокированных учётных записей
  const rows = await query(
    `SELECT COUNT(*) AS Всего,
       SUM(CASE WHEN Активен = 1 THEN 1 ELSE 0 END) AS Активные,
       SUM(CASE WHEN Активен = 0 THEN 1 ELSE 0 END) AS Заблокированные
     FROM dbo.Пользователь`);

  // Возвращаем полученную статистику
  // Если результат отсутствует, возвращаем пустой объект
  return rows[0] || {};
}


// Получение списка пользователей с возможностью поиска и фильтрации
// filters — параметры поиска: ФИО, Email и роль пользователя
async function listUsers(filters = {}) {

  // Выполняем запрос на получение пользователей
  const result = await query(
    `SELECT Код_пользователя, ФИО, Email, Роль, Активен, Телефон
       FROM dbo.Пользователь
      WHERE (@search IS NULL OR ФИО LIKE N'%' + @search + N'%' OR Email LIKE N'%' + @search + N'%')
        AND (@role IS NULL OR Роль = @role)
      ORDER BY ФИО`,

    // Передаём параметры поиска отдельно от SQL-запроса
    {
      // Поиск по ФИО или электронной почте
      // Если поисковая строка не указана, передаём null
      search: { type: sql.NVarChar(200), value: filters.search || null },

      // Фильтрация по роли пользователя
      // Если роль не выбрана, передаём null
      role: { type: sql.NVarChar(50), value: filters.role || null },
    }
  );

  // Возвращаем список найденных пользователей
  return result;
}


// Изменение статуса учётной записи пользователя
// userId — идентификатор пользователя
// active — новый статус (true — активен, false — заблокирован)
// currentAdminId — идентификатор администратора, выполняющего действие
async function setActive(userId, active, currentAdminId) {

  // Проверяем, не пытается ли администратор заблокировать собственную учётную запись
  if (userId === currentAdminId && !active) return false;

  // Выполняем обновление статуса пользователя в базе данных
  const rows = await query(
    `UPDATE dbo.Пользователь
        SET Активен = @active
        OUTPUT INSERTED.Код_пользователя
      WHERE Код_пользователя = @userId
        AND (Роль <> N'Администратор' OR @active = 1)`,
    {
      // Передаём идентификатор пользователя
      userId: { type: sql.Int, value: userId },

      // Передаём новый статус активности
      active: { type: sql.Bit, value: active },
    }
  );

  // Проверяем результат обновления:
  // если запись была изменена, возвращаем true, иначе false
  return rows.length > 0;
}


// Экспортируем функции, чтобы другие модули приложения
// могли использовать их для работы с пользователями
module.exports = { dashboard, listUsers, setActive };
