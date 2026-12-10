
// Репозиторий направлений на обучение.
const { query, sql } = require('../db');

// Получает список направлений на обучение по конкретному заявлению соискателя.
async function listByApplication(applicationId) {
  return query(
    `SELECT
        n.Код_направления,
        COALESCE(o.Наименование, n.Организация) AS Организация,
        n.Программа,
        n.Дата_направления,
        n.Дата_завершения,
        n.Результат,
        n.Статус_согласования,
        n.Дата_ответа
       FROM dbo.Направление_на_обучение n
       LEFT JOIN dbo.Образовательные_организации o
         ON o.Код_организации = n.Код_организации
      WHERE n.Код_заявления = @id
      ORDER BY n.Дата_направления DESC`,
    {
      // Передаёт идентификатор заявления для поиска направлений.
      id: { type: sql.Int, value: applicationId }
    }
  );
}

// Получает список образовательных организаций, доступных для выбора специалистом.
async function listOrganizations() {
  return query(
    `SELECT Код_организации, Наименование
       FROM dbo.Образовательные_организации
      ORDER BY Наименование`
  );
}

// Создаёт направление на обучение для соискателя.
async function create(applicationId, specialistId, organizationId, program) {
  const rows = await query(
    `INSERT INTO dbo.Направление_на_обучение (
        Код_заявления,
        Код_специалиста,
        Код_организации,
        Организация,
        Программа
     )
     OUTPUT INSERTED.Код_направления
     SELECT
        a.Код_заявления,
        @specialistId,
        o.Код_организации,
        o.Наименование,
        @program
       FROM dbo.Заявление a
       INNER JOIN dbo.Образовательные_организации o
         ON o.Код_организации = @organizationId
      WHERE a.Код_заявления = @applicationId
        AND a.Код_специалиста = @specialistId`,
    {
      // Идентификатор заявления соискателя.
      applicationId: { type: sql.Int, value: applicationId },
      // Идентификатор специалиста, создающего направление.
      specialistId: { type: sql.Int, value: specialistId },
      // Идентификатор выбранной образовательной организации.
      organizationId: { type: sql.Int, value: organizationId },
      // Название программы обучения.
      program: { type: sql.NVarChar(200), value: program }
    }
  );

  // Возвращает true, если направление было создано, иначе false.
  return rows.length > 0;
}

// Обрабатывает ответ соискателя на направление: принятие или отклонение.
async function respond(trainingId, jobseekerId, decision) {
  const rows = await query(
    `UPDATE n
        SET Статус_согласования = @decision,
            Дата_ответа = SYSDATETIME()
       OUTPUT INSERTED.Код_направления
       FROM dbo.Направление_на_обучение n
       INNER JOIN dbo.Заявление a
         ON a.Код_заявления = n.Код_заявления
      WHERE n.Код_направления = @trainingId
        AND a.Код_соискателя = @jobseekerId
        AND n.Статус_согласования = N'Ожидает ответа'`,
    {
      // Идентификатор направления, на которое отвечает соискатель.
      trainingId: { type: sql.Int, value: trainingId },
      // Идентификатор соискателя для проверки принадлежности направления.
      jobseekerId: { type: sql.Int, value: jobseekerId },
      // Решение соискателя: принятие или отклонение направления.
      decision: { type: sql.NVarChar(30), value: decision }
    }
  );

  // Возвращает true, если ответ был сохранён, иначе false.
  return rows.length > 0;
}

// Фиксирует результат завершения обучения специалистом.
async function completeTraining(trainingId, specialistId, result) {
  const rows = await query(
    `UPDATE n
        SET Результат = @result,
            Дата_завершения = CONVERT(date, GETDATE())
       OUTPUT INSERTED.Код_направления
       FROM dbo.Направление_на_обучение n
       INNER JOIN dbo.Заявление a
         ON a.Код_заявления = n.Код_заявления
      WHERE n.Код_направления = @trainingId
        AND n.Код_специалиста = @specialistId
        AND a.Код_специалиста = @specialistId
        AND n.Статус_согласования = N'Принято'
        AND n.Результат IS NULL
        AND n.Дата_завершения IS NULL`,
    {
      // Идентификатор направления на обучение.
      trainingId: { type: sql.Int, value: trainingId },
      // Идентификатор специалиста, который фиксирует результат.
      specialistId: { type: sql.Int, value: specialistId },
      // Результат прохождения обучения.
      result: { type: sql.NVarChar(100), value: result }
    }
  );

  // Возвращает true, если результат обучения был сохранён.
  return rows.length > 0;
}

// Экспортирует функции репозитория для использования в маршрутах приложения.
module.exports = {
  listByApplication,
  listOrganizations,
  create,
  respond,
  completeTraining
};
