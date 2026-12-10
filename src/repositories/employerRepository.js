
// Запросы для кабинета работодателя.

// Подключаем функцию выполнения SQL-запросов и типы данных SQL Server
const { query, sql } = require('../db');

// Получение информации о профиле работодателя
async function getProfile(employerId) {

  // Получаем основные данные пользователя и сведения об организации
  // JOIN объединяет таблицы работодателя и пользователей по идентификатору
  const rows = await query(
    `SELECT p.Код_пользователя, p.ФИО, p.Email, e.Организация, e.ИНН
       FROM dbo.Работодатель e
       JOIN dbo.Пользователь p ON p.Код_пользователя = e.Код_пользователя
      WHERE e.Код_пользователя = @id`,
    // Передаём идентификатор работодателя
    { id: { type: sql.Int, value: employerId } }
  );

  // Возвращаем профиль или null, если работодатель не найден
  return rows[0] || null;
}


// Получение списка вакансий конкретного работодателя
async function listVacancies(employerId) {

  // Получаем вакансии работодателя и количество откликов на каждую из них
  // Вложенный SELECT COUNT(*) подсчитывает отклики отдельно для каждой вакансии
  return query(
    `SELECT v.Код_вакансии, v.Должность, v.Требования, v.Условия,
            v.Зарплата, v.Регион, v.Статус, v.Дата_публикации,
            v.Дата_закрытия,
            (SELECT COUNT(*) FROM dbo.Отклик o
              WHERE o.Код_вакансии = v.Код_вакансии) AS Количество_откликов
       FROM dbo.Вакансия v
      WHERE v.Код_работодателя = @id
      ORDER BY v.Дата_публикации DESC`,
    // Передаём идентификатор работодателя
    { id: { type: sql.Int, value: employerId } }
  );
}


// Получение подробной информации об одной вакансии
async function getVacancy(vacancyId, employerId) {

  // Ищем вакансию по её идентификатору
  // Дополнительно проверяем, что она принадлежит указанному работодателю
  const rows = await query(
    `SELECT Код_вакансии, Код_работодателя, Должность, Требования,
            Условия, Зарплата, Регион, Статус, Дата_публикации, Дата_закрытия
       FROM dbo.Вакансия
      WHERE Код_вакансии = @vacancyId AND Код_работодателя = @employerId`,
    {
      // Передаём идентификатор вакансии и работодателя
      vacancyId: { type: sql.Int, value: vacancyId },
      employerId: { type: sql.Int, value: employerId },
    }
  );

  // Возвращаем найденную вакансию или null, если она отсутствует
  return rows[0] || null;
}


// Создание новой вакансии работодателем
async function createVacancy(employerId, data) {

  // Добавляем новую вакансию в базу данных
  // При создании автоматически устанавливаются открытый статус и текущая дата публикации
  const rows = await query(
    `INSERT INTO dbo.Вакансия
       (Код_работодателя, Должность, Требования, Условия, Зарплата,
        Регион, Статус, Дата_публикации, Дата_закрытия)
     OUTPUT INSERTED.Код_вакансии
     VALUES
       (@employerId, @position, @requirements, @conditions, @salary,
        @region, N'открыта', SYSDATETIME(), NULL)`,
    {
      // Передаём идентификатор работодателя
      employerId: { type: sql.Int, value: employerId },

      // Передаём основные сведения о вакансии
      position: { type: sql.NVarChar(150), value: data.position },
      requirements: { type: sql.NVarChar(2000), value: data.requirements || null },
      conditions: { type: sql.NVarChar(2000), value: data.conditions || null },
      salary: { type: sql.Decimal(18, 2), value: data.salary },
      region: { type: sql.NVarChar(100), value: data.region || null },
    }
  );

  // Возвращаем идентификатор созданной вакансии
  return rows[0];
}


// Редактирование существующей вакансии
async function updateVacancy(vacancyId, employerId, data) {

  // Обновляем сведения о вакансии
  // Изменение разрешено только её владельцу и только пока вакансия открыта
  return query(
    `UPDATE dbo.Вакансия
        SET Должность = @position,
            Требования = @requirements,
            Условия = @conditions,
            Зарплата = @salary,
            Регион = @region
      WHERE Код_вакансии = @vacancyId
        AND Код_работодателя = @employerId
        AND Статус = N'открыта'`,
    {
      // Передаём идентификаторы вакансии и работодателя
      vacancyId: { type: sql.Int, value: vacancyId },
      employerId: { type: sql.Int, value: employerId },

      // Передаём новые значения полей вакансии
      position: { type: sql.NVarChar(150), value: data.position },
      requirements: { type: sql.NVarChar(2000), value: data.requirements || null },
      conditions: { type: sql.NVarChar(2000), value: data.conditions || null },
      salary: { type: sql.Decimal(18, 2), value: data.salary },
      region: { type: sql.NVarChar(100), value: data.region || null },
    }
  );
}


// Изменение статуса вакансии: закрытие или повторное открытие
async function setVacancyStatus(vacancyId, employerId, status) {

  // Если выбран статус «закрыта», закрываем вакансию
  if (status === 'закрыта') {
    return query(
      `UPDATE dbo.Вакансия
          SET Статус = N'закрыта', Дата_закрытия = SYSDATETIME()
        WHERE Код_вакансии = @vacancyId AND Код_работодателя = @employerId
          AND Статус = N'открыта'`,
      {
        // Передаём идентификаторы вакансии и работодателя
        vacancyId: { type: sql.Int, value: vacancyId },
        employerId: { type: sql.Int, value: employerId },
      }
    );
  }

  // В остальных случаях выполняем повторное открытие вакансии
  // Дата закрытия при этом сбрасывается
  return query(
    `UPDATE dbo.Вакансия
        SET Статус = N'открыта', Дата_закрытия = NULL
      WHERE Код_вакансии = @vacancyId AND Код_работодателя = @employerId
        AND Статус = N'закрыта'`,
    {
      // Передаём идентификаторы вакансии и работодателя
      vacancyId: { type: sql.Int, value: vacancyId },
      employerId: { type: sql.Int, value: employerId },
    }
  );
}


// Получение списка откликов на вакансии работодателя с возможностью фильтрации
async function listResponses(employerId, filters = {}) {

  // Получаем сведения об откликах, вакансиях, резюме и соискателях
  // JOIN объединяет связанные таблицы по идентификаторам записей
  return query(
    `SELECT o.Код_отклика, o.Дата_отклика,
            v.Код_вакансии, v.Должность,
            r.Код_резюме, r.Желаемая_должность, r.Опыт_лет,
            r.Образование, r.Навыки, r.Желаемая_зарплата,
            r.Регион AS Регион_резюме, r.Путь_к_файлу,
            p.Код_пользователя AS Код_соискателя, p.ФИО, p.Email
       FROM dbo.Отклик o
       JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии
       JOIN dbo.Резюме r ON r.Код_резюме = o.Код_резюме
       JOIN dbo.Соискатель s ON s.Код_пользователя = r.Код_соискателя
       JOIN dbo.Пользователь p ON p.Код_пользователя = s.Код_пользователя
      WHERE v.Код_работодателя = @employerId
        AND (@candidate IS NULL OR p.ФИО LIKE N'%' + @candidate + N'%')
        AND (@vacancyId IS NULL OR v.Код_вакансии = @vacancyId)
      ORDER BY o.Дата_отклика DESC`,
    {
      // Передаём идентификатор работодателя
      employerId: { type: sql.Int, value: employerId },

      // Передаём фильтр по ФИО соискателя
      // Если значение не указано, поиск по ФИО не применяется
      candidate: { type: sql.NVarChar(200), value: filters.candidate || null },

      // Передаём фильтр по конкретной вакансии
      // Если идентификатор не указан, отображаются отклики на все вакансии
      vacancyId: { type: sql.Int, value: filters.vacancyId || null },
    }
  );
}


// Получение подробной информации об отдельном отклике
async function getResponse(responseId, employerId) {

  // Получаем данные отклика, резюме и соискателя
  // Проверяем, что отклик относится к вакансии данного работодателя
  const rows = await query(
    `SELECT o.Код_отклика, o.Дата_отклика,
            v.Код_вакансии, v.Должность,
            r.Код_резюме, r.Желаемая_должность, r.Опыт_лет,
            r.Образование, r.Навыки, r.Желаемая_зарплата,
            r.Регион, r.Путь_к_файлу, r.Дата_создания,
            p.ФИО, p.Email
       FROM dbo.Отклик o
       JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии
       JOIN dbo.Резюме r ON r.Код_резюме = o.Код_резюме
       JOIN dbo.Соискатель s ON s.Код_пользователя = r.Код_соискателя
       JOIN dbo.Пользователь p ON p.Код_пользователя = s.Код_пользователя
      WHERE o.Код_отклика = @responseId
        AND v.Код_работодателя = @employerId`,
    {
      // Передаём идентификатор отклика и работодателя
      responseId: { type: sql.Int, value: responseId },
      employerId: { type: sql.Int, value: employerId },
    }
  );

  // Возвращаем найденный отклик или null, если он отсутствует
  return rows[0] || null;
}


// Получение списка вакансий работодателя для использования в фильтрах
async function listVacancyOptions(employerId) {

  // Получаем идентификаторы и названия вакансий работодателя
  // Список сортируется по названию должности
  return query(
    `SELECT Код_вакансии, Должность
       FROM dbo.Вакансия
      WHERE Код_работодателя = @id
      ORDER BY Должность`,
    // Передаём идентификатор работодателя
    { id: { type: sql.Int, value: employerId } }
  );
}


// Экспортируем функции для использования в маршрутах и других модулях приложения
module.exports = {
  getProfile, listVacancies, getVacancy, createVacancy, updateVacancy,
  setVacancyStatus, listResponses, getResponse, listVacancyOptions,
};
