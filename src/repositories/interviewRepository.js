
// Работа с приглашениями и собеседованиями.

// Подключаем функцию выполнения SQL-запросов и типы данных SQL Server
const { query, sql } = require('../db');

// Создание приглашения на собеседование работодателем
async function create(employerId, responseId, data) {

  // Проверяем принадлежность отклика работодателю и наличие активного собеседования
  // Если проверки пройдены, создаём новое собеседование
  const rows = await query(
    `SET XACT_ABORT ON;
     BEGIN TRANSACTION;
     IF NOT EXISTS (
       SELECT 1 FROM dbo.Отклик o WITH (UPDLOCK, HOLDLOCK)
       JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии
       WHERE o.Код_отклика = @responseId AND v.Код_работодателя = @employerId
     ) BEGIN ROLLBACK; SELECT N'NOT_FOUND' AS Result; RETURN; END;

     IF EXISTS (
       SELECT 1 FROM dbo.Собеседование s WITH (UPDLOCK, HOLDLOCK)
       WHERE s.Код_отклика = @responseId
         AND s.Статус IN (N'Ожидает ответа', N'Принято')
     ) BEGIN ROLLBACK; SELECT N'ACTIVE_EXISTS' AS Result; RETURN; END;

     INSERT INTO dbo.Собеседование
       (Код_отклика, Дата_время, Результат, Статус, Формат, Место, Ссылка, Сообщение, Дата_создания)
     OUTPUT INSERTED.Код_собеседования
     VALUES
       (@responseId, @dateTime, NULL, N'Ожидает ответа', @format, @place, @link, @message, SYSDATETIME());
     COMMIT TRANSACTION;`,
    {
      // Передаём идентификаторы работодателя и отклика
      employerId: { type: sql.Int, value: employerId },
      responseId: { type: sql.Int, value: responseId },

      // Передаём дату и время проведения собеседования
      dateTime: { type: sql.DateTime2, value: data.dateTime },

      // Передаём формат проведения собеседования
      format: { type: sql.NVarChar(20), value: data.format },

      // Передаём место проведения, ссылку и дополнительное сообщение
      // Если необязательные поля не заполнены, передаём null
      place: { type: sql.NVarChar(300), value: data.place || null },
      link: { type: sql.NVarChar(500), value: data.link || null },
      message: { type: sql.NVarChar(1000), value: data.message || null },
    }
  );

  // При SELECT в ветке проверки вернётся Result; при успешной вставке — Код_собеседования.
  // Если SQL-запрос вернул код ошибки или существующее активное приглашение,
  // передаём соответствующий результат
  if (rows[0]?.Result) return { Result: rows[0].Result };

  // Возвращаем признак успешного создания и идентификатор собеседования
  return { Result: 'CREATED', id: rows[0]?.Код_собеседования };
}


// Получение списка собеседований для кабинета работодателя
async function listByEmployer(employerId) {

  // Получаем информацию о собеседованиях, вакансиях и соискателях
  // Отображаются только собеседования по вакансиям данного работодателя
  return query(
    `SELECT s.Код_собеседования, s.Код_отклика, s.Дата_время, s.Результат,
            s.Статус, s.Формат, s.Место, s.Ссылка, s.Сообщение, s.Дата_создания,
            v.Должность, v.Регион, p.ФИО AS Соискатель, p.Email,
            o.Дата_отклика
       FROM dbo.Собеседование s
       JOIN dbo.Отклик o ON o.Код_отклика = s.Код_отклика
       JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии
       JOIN dbo.Резюме r ON r.Код_резюме = o.Код_резюме
       JOIN dbo.Пользователь p ON p.Код_пользователя = r.Код_соискателя
      WHERE v.Код_работодателя = @employerId
      ORDER BY s.Дата_время DESC`,
    // Передаём идентификатор работодателя
    { employerId: { type: sql.Int, value: employerId } }
  );
}


// Получение списка собеседований для личного кабинета соискателя
async function listByJobseeker(jobseekerId) {

  // Получаем информацию о собеседованиях, вакансиях и работодателях
  // Через EXISTS проверяем, что отклик связан с резюме данного соискателя
  return query(
    `SELECT s.Код_собеседования, s.Код_отклика, s.Дата_время, s.Результат,
            s.Статус, s.Формат, s.Место, s.Ссылка, s.Сообщение, s.Дата_создания,
            v.Должность, v.Регион, e.Организация, p.ФИО AS Работодатель
       FROM dbo.Собеседование s
       JOIN dbo.Отклик o ON o.Код_отклика = s.Код_отклика
       JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии
       JOIN dbo.Работодатель e ON e.Код_пользователя = v.Код_работодателя
       JOIN dbo.Пользователь p ON p.Код_пользователя = e.Код_пользователя
      WHERE EXISTS (
        SELECT 1 FROM dbo.Резюме r
        WHERE r.Код_резюме = o.Код_резюме AND r.Код_соискателя = @jobseekerId
      )
      ORDER BY s.Дата_время DESC`,
    // Передаём идентификатор соискателя
    { jobseekerId: { type: sql.Int, value: jobseekerId } }
  );
}


// Обработка ответа соискателя на приглашение
async function respond(interviewId, jobseekerId, status) {

  // Обновляем статус собеседования
  // Изменение возможно только для приглашения, ожидающего ответа,
  // и только если оно относится к данному соискателю
  const rows = await query(
    `UPDATE s SET Статус = @status
       OUTPUT INSERTED.Код_собеседования
       FROM dbo.Собеседование s
       JOIN dbo.Отклик o ON o.Код_отклика = s.Код_отклика
       JOIN dbo.Резюме r ON r.Код_резюме = o.Код_резюме
      WHERE s.Код_собеседования = @interviewId
        AND s.Статус = N'Ожидает ответа'
        AND r.Код_соискателя = @jobseekerId`,
    {
      // Передаём идентификаторы собеседования и соискателя
      interviewId: { type: sql.Int, value: interviewId },
      jobseekerId: { type: sql.Int, value: jobseekerId },

      // Передаём выбранный соискателем статус ответа
      status: { type: sql.NVarChar(30), value: status },
    }
  );

  // Возвращаем true, если запись была обновлена, иначе false
  return rows.length > 0;
}


// Сохранение результата проведённого собеседования работодателем
async function setResult(interviewId, employerId, result) {

  // Сохраняем результат собеседования и устанавливаем статус «Завершено»
  // Изменение разрешено только работодателю, которому принадлежит вакансия,
  // и только для принятого приглашения
  const rows = await query(
    `UPDATE s
        SET Результат = @result, Статус = N'Завершено'
        OUTPUT INSERTED.Код_собеседования
       FROM dbo.Собеседование s
       JOIN dbo.Отклик o ON o.Код_отклика = s.Код_отклика
       JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии
      WHERE s.Код_собеседования = @interviewId
        AND v.Код_работодателя = @employerId
        AND s.Статус = N'Принято'`,
    {
      // Передаём идентификаторы собеседования и работодателя
      interviewId: { type: sql.Int, value: interviewId },
      employerId: { type: sql.Int, value: employerId },

      // Передаём результат собеседования
      result: { type: sql.NVarChar(30), value: result },
    }
  );

  // Возвращаем true, если результат сохранён, иначе false
  return rows.length > 0;
}


// Получение информации об отклике для создания приглашения работодателем
async function getResponseForEmployer(responseId, employerId) {

  // Получаем идентификатор отклика, должность и ФИО соискателя
  // Дополнительно проверяем, что отклик относится к вакансии работодателя
  const rows = await query(
    `SELECT o.Код_отклика, v.Должность, p.ФИО AS Соискатель
       FROM dbo.Отклик o
       JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии
       JOIN dbo.Резюме r ON r.Код_резюме = o.Код_резюме
       JOIN dbo.Пользователь p ON p.Код_пользователя = r.Код_соискателя
      WHERE o.Код_отклика = @responseId AND v.Код_работодателя = @employerId`,
    {
      // Передаём идентификаторы отклика и работодателя
      responseId: { type: sql.Int, value: responseId },
      employerId: { type: sql.Int, value: employerId },
    }
  );

  // Возвращаем найденный отклик или null, если он отсутствует
  return rows[0] || null;
}


// Экспортируем функции для использования в маршрутах и других модулях приложения
module.exports = { create, listByEmployer, listByJobseeker, respond, setResult, getResponseForEmployer };
