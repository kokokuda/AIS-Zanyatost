
// Репозиторий пособий и справок о среднем заработке.

// Подключаем функцию выполнения SQL-запросов и типы данных SQL Server
const { query, sql } = require('../db');

// Получение информации о пособии по идентификатору заявления
async function findByApplication(applicationId) {

  // Выполняем запрос для поиска пособия, связанного с заявлением
  const rows = await query(
    `SELECT Дата_начала, Дата_окончания, Ежемесячная_сумма, Статус
       FROM Пособие
      WHERE Код_заявления = @id`,
    // Передаём идентификатор заявления как целочисленный параметр
    { id: { type: sql.Int, value: applicationId } }
  );

  // Возвращаем найденную запись или null, если пособие не назначено
  return rows[0] || null;
}


// Получение информации о справке о среднем заработке по идентификатору заявления
async function findCertificateByApplication(applicationId) {

  // Выполняем запрос для поиска справки, связанной с заявлением
  const rows = await query(
    `SELECT Номер_справки, Дата_выдачи, Форма_хранения
       FROM Справка_о_заработке
      WHERE Код_заявления = @id`,
    // Передаём идентификатор заявления как параметр запроса
    { id: { type: sql.Int, value: applicationId } }
  );

  // Возвращаем найденную справку или null, если она отсутствует
  return rows[0] || null;
}

// Экспортируем функции для использования в других модулях приложения
module.exports = { findByApplication, findCertificateByApplication };
