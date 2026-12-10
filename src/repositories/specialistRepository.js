
// Подключение функции выполнения SQL-запросов и типов данных SQL Server.
const { query, sql } = require('../db');

// Получает подробную информацию о заявлении, соискателе и назначенном специалисте.
async function getApplicationDetails(applicationId) {
  const rows = await query(`
    SELECT TOP 1
           a.Код_заявления, a.Дата_подачи, a.Дата_регистрации, a.Статус AS Статус_заявления,
           a.Образование, a.Последнее_место_работы, a.Последняя_должность,
           a.Причина_увольнения, a.Результат_профилирования, a.Индивидуальный_план,
           a.Причина_отказа, a.Срок_предложения, a.Срок_решения,
           a.Паспорт_серия, a.Паспорт_номер, a.Паспорт_кем_выдан, a.Паспорт_дата_выдачи, a.Паспорт_код_подразделения,
           a.Код_специалиста, sp.ФИО AS Специалист,
           u.Код_пользователя, u.ФИО, u.Email, u.Телефон,
           s.Дата_рождения, s.Регион, s.Предпенсионер,
           COALESCE(s.Статус_занятости, N'В поиске работы') AS Статус_занятости
      FROM dbo.Заявление a
      JOIN dbo.Соискатель s ON s.Код_пользователя = a.Код_соискателя
      JOIN dbo.Пользователь u ON u.Код_пользователя = s.Код_пользователя
      LEFT JOIN dbo.Пользователь sp ON sp.Код_пользователя = a.Код_специалиста
     WHERE a.Код_заявления = @id`,
    // Передаёт идентификатор заявления для поиска нужной записи.
    { id: { type: sql.Int, value: applicationId } }
  );

  // Возвращает найденное заявление или null, если запись отсутствует.
  return rows[0] || null;
}

// Получает текущий статус занятости соискателя.
async function getJobseekerStatus(jobseekerId) {
  const rows = await query(`SELECT Статус_занятости FROM dbo.Соискатель WHERE Код_пользователя = @id`, { id: { type: sql.Int, value: jobseekerId } });

  // Если статус не найден или не указан, возвращает значение по умолчанию.
  return rows[0]?.Статус_занятости || 'В поиске работы';
}

// Получает список соискателей с возможностью поиска и фильтрации по специалисту.
async function listJobseekers(search = '', specialistId = null) {
  return query(`
    SELECT u.Код_пользователя, u.ФИО, u.Email, u.Телефон,
           COALESCE(s.Статус_занятости, N'В поиске работы') AS Статус_занятости,
           a.Статус AS Статус_заявления, a.Дата_подачи,
           a.Срок_предложения, a.Срок_решения, a.Код_заявления, a.Код_специалиста, sp.ФИО AS Специалист,
           CASE
             WHEN a.Срок_предложения IS NULL AND a.Срок_решения IS NULL THEN NULL
             WHEN a.Срок_предложения IS NULL THEN DATEDIFF(day, CONVERT(date, SYSDATETIME()), CONVERT(date, a.Срок_решения))
             WHEN a.Срок_решения IS NULL THEN DATEDIFF(day, CONVERT(date, SYSDATETIME()), CONVERT(date, a.Срок_предложения))
             WHEN a.Срок_предложения <= a.Срок_решения THEN DATEDIFF(day, CONVERT(date, SYSDATETIME()), CONVERT(date, a.Срок_предложения))
             ELSE DATEDIFF(day, CONVERT(date, SYSDATETIME()), CONVERT(date, a.Срок_решения))
           END AS Осталось_дней
      FROM dbo.Пользователь u
      INNER JOIN dbo.Соискатель s ON s.Код_пользователя = u.Код_пользователя
      OUTER APPLY (SELECT TOP 1 z.Статус, z.Дата_подачи, z.Срок_предложения, z.Срок_решения, z.Код_заявления, z.Код_специалиста
                     FROM dbo.Заявление z
                    WHERE z.Код_соискателя = u.Код_пользователя
                    ORDER BY z.Дата_подачи DESC) a
      LEFT JOIN dbo.Пользователь sp ON sp.Код_пользователя = a.Код_специалиста
     WHERE u.Роль = N'Соискатель'
       AND (@search = N'' OR u.ФИО LIKE N'%' + @search + N'%' OR u.Email LIKE N'%' + @search + N'%')
       AND (@specialistId IS NULL OR a.Код_специалиста = @specialistId OR a.Код_специалиста IS NULL)
     ORDER BY CASE WHEN a.Код_специалиста = @specialistId THEN 0 ELSE 1 END, u.ФИО`, {
       // Строка поиска по ФИО или электронной почте.
       search: { type: sql.NVarChar(200), value: search },
       // Идентификатор специалиста для фильтрации; null означает отсутствие ограничения.
       specialistId: { type: sql.Int, value: specialistId },
     });
}

// Изменяет статус занятости соискателя, записывает историю изменений
// и синхронизирует статус его последнего заявления.
async function updateJobseekerStatus(jobseekerId, status, specialistId, reason) {
  // Обновляем профиль, историю и состояние последнего заявления одной транзакцией.
  // Идентификатор из интерфейса — это Код_пользователя, а не Код_заявления.
  const rows = await query(`
    SET XACT_ABORT ON;
    BEGIN TRY
      BEGIN TRANSACTION;

      DECLARE @updated TABLE (Код_пользователя INT NOT NULL);
      UPDATE s
         SET Статус_занятости = @status
        OUTPUT INSERTED.Код_пользователя INTO @updated(Код_пользователя)
        FROM dbo.Соискатель s
        INNER JOIN dbo.Пользователь u
                ON u.Код_пользователя = s.Код_пользователя
               AND u.Роль = N'Соискатель'
       WHERE u.Код_пользователя = @id;

      IF NOT EXISTS (SELECT 1 FROM @updated)
      BEGIN
        ROLLBACK TRANSACTION;
        SELECT CAST(0 AS bit) AS Updated;
        RETURN;
      END;

      INSERT INTO dbo.ИсторияСтатусовСоискателя
        (Код_соискателя, Статус, Код_специалиста, Причина, Дата_изменения)
      SELECT Код_пользователя, @status, @specialistId, @reason, SYSDATETIME()
        FROM @updated;

      DECLARE @applicationStatus NVARCHAR(100) = CASE @status
        WHEN N'В поиске работы' THEN N'зарегистрирован в целях поиска подходящей работы'
        WHEN N'Зарегистрирован для поиска подходящей работы' THEN N'зарегистрирован в целях поиска подходящей работы'
        WHEN N'Признан безработным' THEN N'безработный'
        WHEN N'Трудоустроен' THEN N'трудоустроен'
        WHEN N'Снят с учёта' THEN N'снят с учёта'
        WHEN N'Отказано в признании безработным' THEN N'отказано в признании безработным'
        ELSE NULL
      END;

      ;WITH LatestApplication AS (
        SELECT TOP (1) a.Код_заявления
          FROM dbo.Заявление a
         WHERE a.Код_соискателя = @id
         ORDER BY a.Дата_подачи DESC, a.Код_заявления DESC
      )
      UPDATE a
         SET Статус = COALESCE(@applicationStatus, a.Статус),
             Причина_отказа = CASE
               WHEN @status = N'Отказано в признании безработным' THEN NULLIF(@reason, N'')
               WHEN @status = N'Признан безработным' THEN NULL
               ELSE a.Причина_отказа
             END
        FROM dbo.Заявление a
        INNER JOIN LatestApplication latest ON latest.Код_заявления = a.Код_заявления;

      COMMIT TRANSACTION;
      SELECT CAST(1 AS bit) AS Updated;
    END TRY
    BEGIN CATCH
      IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
      THROW;
    END CATCH;`, {
    // Идентификатор соискателя, чей статус изменяется.
    id: { type: sql.Int, value: jobseekerId },
    // Новый статус занятости.
    status: { type: sql.NVarChar(100), value: status },
    // Идентификатор специалиста, выполняющего изменение.
    specialistId: { type: sql.Int, value: specialistId },
    // Причина изменения статуса; если она не указана, сохраняется NULL.
    reason: { type: sql.NVarChar(500), value: reason || null },
  });

  // Преобразует результат SQL-запроса в логическое значение.
  return rows[0]?.Updated === true || rows[0]?.Updated === 1;
}

// Получает список всех открытых вакансий вместе с названием организации работодателя.
async function listOpenVacancies() {
  return query(`SELECT v.Код_вакансии, v.Должность, v.Регион, v.Зарплата, e.Организация
                  FROM dbo.Вакансия v
                  JOIN dbo.Работодатель e ON e.Код_пользователя = v.Код_работодателя
                 WHERE v.Статус = N'открыта'
                 ORDER BY v.Дата_публикации DESC`);
}

// Назначает специалиста ответственным за обработку заявления.
async function assignApplication(applicationId, specialistId) {
  const rows = await query(`UPDATE dbo.Заявление
                               SET Код_специалиста = @specialistId
                             OUTPUT INSERTED.Код_заявления
                             WHERE Код_заявления = @applicationId
                               AND (Код_специалиста IS NULL OR Код_специалиста = @specialistId)
                               AND LOWER(LTRIM(RTRIM(Статус))) IN (N'зарегистрирован в целях поиска подходящей работы', N'безработный')`, {
    // Идентификатор заявления, которому назначается специалист.
    applicationId: { type: sql.Int, value: applicationId },
    // Идентификатор специалиста, которому передаётся заявление.
    specialistId: { type: sql.Int, value: specialistId },
  });

  // Возвращает true, если заявление было обновлено, иначе false.
  return rows.length > 0;
}

// Создаёт или обновляет запись о пособии по безработице.
async function saveBenefit(applicationId, amount, startDate, endDate, status, specialistId) {
  const rows = await query(`
    SET XACT_ABORT ON;

    BEGIN TRY
      BEGIN TRANSACTION;

      DECLARE @assignedSpecialistId INT;

      SELECT @assignedSpecialistId = a.Код_специалиста
      FROM dbo.Заявление a
      JOIN dbo.Соискатель s
        ON s.Код_пользователя = a.Код_соискателя
      WHERE a.Код_заявления = @applicationId
        AND a.Код_специалиста = @specialistId
        AND s.Статус_занятости = N'Признан безработным';

      IF @assignedSpecialistId IS NULL
      BEGIN
        ROLLBACK TRANSACTION;
        SELECT CAST(0 AS bit) AS Saved;
        RETURN;
      END;

      IF EXISTS (
        SELECT 1
        FROM dbo.Пособие
        WHERE Код_заявления = @applicationId
      )
      BEGIN
        UPDATE dbo.Пособие
        SET Код_специалиста = @assignedSpecialistId,
            Дата_начала = @startDate,
            Дата_окончания = @endDate,
            Ежемесячная_сумма = @amount,
            Статус = @status
        WHERE Код_заявления = @applicationId;
      END
      ELSE
      BEGIN
        INSERT INTO dbo.Пособие (
          Код_заявления,
          Код_специалиста,
          Дата_начала,
          Дата_окончания,
          Ежемесячная_сумма,
          Статус
        )
        VALUES (
          @applicationId,
          @assignedSpecialistId,
          @startDate,
          @endDate,
          @amount,
          @status
        );
      END;

      COMMIT TRANSACTION;
      SELECT CAST(1 AS bit) AS Saved;

    END TRY
    BEGIN CATCH
      IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
      THROW;
    END CATCH;
  `, {
    // Идентификатор заявления, по которому назначается пособие.
    applicationId: { type: sql.Int, value: applicationId },
    // Идентификатор специалиста, ответственного за заявление.
    specialistId: { type: sql.Int, value: specialistId },
    // Дата начала выплаты пособия.
    startDate: { type: sql.Date, value: startDate },
    // Дата окончания выплаты пособия.
    endDate: { type: sql.Date, value: endDate },
    // Ежемесячный размер пособия.
    amount: { type: sql.Decimal(12, 2), value: amount },
    // Текущий статус выплаты пособия.
    status: { type: sql.NVarChar(50), value: status },
  });

  // Возвращает true при успешном сохранении пособия.
  return rows[0]?.Saved === true || rows[0]?.Saved === 1;
}

// Создаёт предложение о трудоустройстве, связывая заявление с открытой вакансией.
async function createJobOffer(applicationId, vacancyId, specialistId) {
  const rows = await query(`INSERT INTO dbo.Вариант_работы
      (Код_заявления, Код_вакансии, Код_специалиста, Дата_предложения, Исход)
      OUTPUT INSERTED.Код_варианта
      SELECT a.Код_заявления, v.Код_вакансии, @specialistId, SYSDATETIME(), NULL
        FROM dbo.Заявление a
        JOIN dbo.Вакансия v ON v.Код_вакансии = @vacancyId AND v.Статус = N'открыта'
       WHERE a.Код_заявления = @applicationId
         AND a.Код_специалиста = @specialistId
         AND a.Статус IN (N'зарегистрирован в целях поиска подходящей работы', N'безработный')
         AND NOT EXISTS (SELECT 1 FROM dbo.Вариант_работы old
                          WHERE old.Код_заявления = a.Код_заявления
                            AND old.Код_вакансии = v.Код_вакансии)`, {
    // Идентификатор заявления соискателя.
    applicationId: { type: sql.Int, value: applicationId },
    // Идентификатор вакансии, которую предлагается рассмотреть.
    vacancyId: { type: sql.Int, value: vacancyId },
    // Идентификатор специалиста, создающего предложение.
    specialistId: { type: sql.Int, value: specialistId },
  });

  // Возвращает true, если предложение было создано.
  return rows.length > 0;
}

// Изменяет признак предпенсионера в профиле соискателя по идентификатору заявления.
async function updatePreRetirement(applicationId, isPreRetirement) {
  const rows = await query(`
    UPDATE s
       SET Предпенсионер = @value
      OUTPUT INSERTED.Код_пользователя AS Updated
      FROM dbo.Соискатель s
      JOIN dbo.Заявление a
        ON a.Код_соискателя = s.Код_пользователя
     WHERE a.Код_заявления = @applicationId
  `, {
    // Идентификатор заявления, по которому определяется соискатель.
    applicationId: { type: sql.Int, value: applicationId },
    // Новое значение признака: true или false.
    value: { type: sql.Bit, value: isPreRetirement },
  });

  // Возвращает true, если запись соискателя была обновлена.
  return rows.length > 0;
}

// Экспортирует функции репозитория для использования в маршрутах приложения.
module.exports = {
  getApplicationDetails,
  saveBenefit,
  listJobseekers,
  updateJobseekerStatus,
  getJobseekerStatus,
  listOpenVacancies,
  assignApplication,
  createJobOffer,
  updatePreRetirement
};
