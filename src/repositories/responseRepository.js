
// Репозиторий откликов соискателей на вакансии.
const { query, sql } = require('../db');

// Создание отклика. Резюме должно принадлежать соискателю,
// вакансия должна быть открыта, повторный отклик запрещён.
async function create(vacancyId, resumeId, jobseekerId) {
  const rows = await query(
    `SET XACT_ABORT ON;
     BEGIN TRANSACTION;

     IF NOT EXISTS (
       SELECT 1
       FROM dbo.Вакансия WITH (UPDLOCK, HOLDLOCK)
       WHERE Код_вакансии = @vacancyId AND Статус = N'открыта'
     )
     BEGIN
       ROLLBACK TRANSACTION;
       SELECT N'VACANCY_NOT_OPEN' AS Result;
       RETURN;
     END;

     IF NOT EXISTS (
       SELECT 1
       FROM dbo.Резюме WITH (UPDLOCK, HOLDLOCK)
       WHERE Код_резюме = @resumeId AND Код_соискателя = @jobseekerId
     )
     BEGIN
       ROLLBACK TRANSACTION;
       SELECT N'RESUME_NOT_OWNED' AS Result;
       RETURN;
     END;

     IF EXISTS (
       SELECT 1
       FROM dbo.Отклик o WITH (UPDLOCK, HOLDLOCK)
       INNER JOIN dbo.Резюме r ON r.Код_резюме = o.Код_резюме
       WHERE o.Код_вакансии = @vacancyId
         AND r.Код_соискателя = @jobseekerId
     )
     BEGIN
       ROLLBACK TRANSACTION;
       SELECT N'DUPLICATE' AS Result;
       RETURN;
     END;

     INSERT INTO dbo.Отклик (Код_вакансии, Код_резюме, Дата_отклика)
     VALUES (@vacancyId, @resumeId, SYSDATETIME());

     DECLARE @responseId int = SCOPE_IDENTITY();

     COMMIT TRANSACTION;

     SELECT N'CREATED' AS Result, @responseId AS Код_отклика;`,
    {
      // Передаёт идентификатор вакансии.
      vacancyId: { type: sql.Int, value: vacancyId },
      // Передаёт идентификатор резюме, выбранного для отклика.
      resumeId: { type: sql.Int, value: resumeId },
      // Передаёт идентификатор соискателя для проверки принадлежности резюме.
      jobseekerId: { type: sql.Int, value: jobseekerId },
    }
  );

  // Возвращает результат выполнения операции или ERROR, если результат отсутствует.
  return rows[0] || { Result: 'ERROR' };
}

// Получает все отклики текущего соискателя с информацией о вакансиях,
// работодателях и резюме, использованном для отклика.
async function listByJobseeker(jobseekerId) {
  return query(
    `SELECT
        o.Код_отклика,
        o.Дата_отклика,
        v.Код_вакансии,
        v.Должность,
        v.Регион,
        v.Зарплата,
        v.Статус AS Статус_вакансии,
        e.Организация,
        r.Код_резюме,
        r.Желаемая_должность AS Резюме_должность
     FROM dbo.Отклик o
     INNER JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии
     INNER JOIN dbo.Резюме r ON r.Код_резюме = o.Код_резюме
     INNER JOIN dbo.Работодатель e ON e.Код_пользователя = v.Код_работодателя
     WHERE r.Код_соискателя = @jobseekerId
     ORDER BY o.Дата_отклика DESC`,
    // Передаёт ID соискателя для выборки только его откликов.
    { jobseekerId: { type: sql.Int, value: jobseekerId } }
  );
}

// Входящие отклики на вакансии конкретного работодателя.
// Метод подготовлен для будущего интерфейса работодателя.
async function listByEmployer(employerId) {
  return query(
    `SELECT
        o.Код_отклика,
        o.Дата_отклика,
        v.Код_вакансии,
        v.Должность AS Вакансия,
        v.Регион,
        r.Код_резюме,
        r.Желаемая_должность AS Резюме_должность,
        r.Опыт_лет,
        r.Образование,
        r.Навыки,
        r.Желаемая_зарплата,
        p.Код_пользователя AS Код_соискателя,
        p.ФИО AS Соискатель,
        p.Email,
        p.Телефон
     FROM dbo.Отклик o
     INNER JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии
     INNER JOIN dbo.Работодатель e ON e.Код_пользователя = v.Код_работодателя
     INNER JOIN dbo.Резюме r ON r.Код_резюме = o.Код_резюме
     INNER JOIN dbo.Пользователь p ON p.Код_пользователя = r.Код_соискателя
     WHERE e.Код_пользователя = @employerId
     ORDER BY o.Дата_отклика DESC`,
    // Передаёт ID работодателя для получения откликов только на его вакансии.
    { employerId: { type: sql.Int, value: employerId } }
  );
}

// Экспортирует функции репозитория для использования в маршрутах приложения.
module.exports = { create, listByJobseeker, listByEmployer };
