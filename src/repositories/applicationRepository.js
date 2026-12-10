
// Репозиторий заявлений на постановку на учёт.

// Подключаем функцию выполнения SQL-запросов и типы данных SQL Server
const { query, sql } = require('../db');

// Подключаем список статусов, при которых заявление считается активным
const { ACTIVE_STATUSES } = require('../helpers');

// Получение последнего заявления конкретного соискателя
async function findLatestByJobseeker(jobseekerId) {

  // Выполняем запрос и получаем последнее заявление соискателя
  // LEFT JOIN позволяет дополнительно получить ФИО назначенного специалиста
  const rows = await query(
    `SELECT TOP 1 a.Код_заявления, a.Дата_подачи, a.Дата_регистрации,
            a.Срок_предложения, a.Срок_решения, a.Статус,
            a.Причина_отказа, a.Путь_к_справке, a.Паспорт_серия, a.Паспорт_номер, a.Паспорт_кем_выдан, a.Паспорт_дата_выдачи, a.Паспорт_код_подразделения, sp.ФИО AS Специалист
       FROM Заявление a
       LEFT JOIN Пользователь sp ON sp.Код_пользователя = a.Код_специалиста
      WHERE a.Код_соискателя = @id
      ORDER BY a.Дата_подачи DESC`,
    // Передаём идентификатор соискателя как параметр запроса
    { id: { type: sql.Int, value: jobseekerId } }
  );

  // Возвращаем найденное заявление или null, если заявлений нет
  return rows[0] || null;
}


// Создание нового заявления на постановку на учёт
async function create(jobseekerId, data) {

  // Проверяем, есть ли у соискателя ранее поданное заявление
  const latest = await findLatestByJobseeker(jobseekerId);

  // Если последнее заявление имеет активный статус,
  // запрещаем создание нового заявления
  if (latest && ACTIVE_STATUSES.includes(latest.Статус)) return { created: false, reason: 'ACTIVE' };

  // Создаём новое заявление и автоматически назначаем специалиста
  // Специалист выбирается среди активных сотрудников с наименьшей текущей нагрузкой
  const rows = await query(
    `DECLARE @specialistId INT;
     SELECT TOP 1 @specialistId = u.Код_пользователя
       FROM dbo.Пользователь u
      WHERE u.Роль = N'Специалист службы занятости' AND u.Активен = 1
      ORDER BY (SELECT COUNT(*) FROM dbo.Заявление a
                 WHERE a.Код_специалиста = u.Код_пользователя
                   AND a.Статус IN (N'зарегистрирован в целях поиска подходящей работы', N'безработный')) ASC, u.Код_пользователя ASC;
     INSERT INTO dbo.Заявление
      (Код_соискателя, Дата_подачи, Статус, Образование,
       Последнее_место_работы, Последняя_должность, Причина_увольнения, Путь_к_справке,
       Паспорт_серия, Паспорт_номер, Паспорт_кем_выдан, Паспорт_дата_выдачи, Паспорт_код_подразделения,
       Код_специалиста)
     OUTPUT INSERTED.Код_заявления
     VALUES (@id, SYSDATETIME(), N'зарегистрирован в целях поиска подходящей работы',
       @education, @lastJob, @lastPosition, @reason, @certificatePath,
       @passportSeries, @passportNumber, @passportIssuedBy, @passportIssueDate, @passportDivisionCode,
       @specialistId)`,
    {
      // Передаём идентификатор соискателя
      id: { type: sql.Int, value: jobseekerId },

      // Передаём сведения об образовании и предыдущем месте работы
      // Если необязательное поле не заполнено, вместо него передаётся null
      education: { type: sql.NVarChar(400), value: data.education || null },
      lastJob: { type: sql.NVarChar(400), value: data.lastJob || null },
      lastPosition: { type: sql.NVarChar(300), value: data.lastPosition || null },
      reason: { type: sql.NVarChar(600), value: data.reason || null },

      // Передаём путь к загруженной справке
      certificatePath: { type: sql.NVarChar(500), value: data.certificatePath || null },

      // Передаём паспортные данные соискателя
      passportSeries: { type: sql.NVarChar(4), value: data.passportSeries },
      passportNumber: { type: sql.NVarChar(6), value: data.passportNumber },
      passportIssuedBy: { type: sql.NVarChar(500), value: data.passportIssuedBy },

      // Преобразуем дату выдачи паспорта в объект Date
      passportIssueDate: { type: sql.Date, value: new Date(`${data.passportIssueDate}T00:00:00`) },

      // Передаём код подразделения, выдавшего паспорт
      passportDivisionCode: { type: sql.NVarChar(7), value: data.passportDivisionCode },
    }
  );

  // Возвращаем результат создания:
  // created — признак успешного создания,
  // id — идентификатор нового заявления в базе данных
  return { created: true, id: rows[0].Код_заявления };
}

// Экспортируем функции для использования в других модулях приложения
module.exports = { findLatestByJobseeker, create };
