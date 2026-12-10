
// Репозиторий вариантов работы, предложенных специалистом.
const { query, sql } = require('../db');

// Получает все варианты работы, предложенные соискателю по конкретному заявлению.
async function listByApplication(applicationId) {
  return query(
    `SELECT o.Код_варианта, o.Код_заявления, o.Код_вакансии,
            v.Должность, v.Требования, v.Условия, v.Зарплата, v.Регион,
            e.Организация, e.ИНН, o.Дата_предложения, o.Исход,
            o.Дата_сообщения_исхода, o.Причина_отказа,
            sp.ФИО AS Специалист
       FROM dbo.Вариант_работы o
       JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии
       JOIN dbo.Работодатель e ON e.Код_пользователя = v.Код_работодателя
       LEFT JOIN dbo.Пользователь sp ON sp.Код_пользователя = o.Код_специалиста
      WHERE o.Код_заявления = @id
      ORDER BY o.Дата_предложения DESC`,
    // Передаёт ID заявления как целочисленный параметр.
    { id: { type: sql.Int, value: applicationId } }
  );
}

// Сохраняет результат рассмотрения предложенного варианта работы соискателем.
async function reportOutcome(jobseekerId, variantId, outcome, reason) {
  const rows = await query(
    `UPDATE o
        SET o.Исход = @outcome,
            o.Дата_сообщения_исхода = SYSDATETIME(),
            o.Причина_отказа = @reason
       OUTPUT INSERTED.Код_варианта
       FROM dbo.Вариант_работы o
       JOIN dbo.Заявление a ON a.Код_заявления = o.Код_заявления
      WHERE o.Код_варианта = @variantId
        AND a.Код_соискателя = @jobseekerId
        AND o.Исход IS NULL`,
    {
      // Передаёт идентификатор варианта работы.
      variantId: { type: sql.Int, value: variantId },
      // Передаёт идентификатор соискателя для проверки принадлежности заявления.
      jobseekerId: { type: sql.Int, value: jobseekerId },
      // Передаёт результат рассмотрения предложения.
      outcome: { type: sql.NVarChar(100), value: outcome },
      // Передаёт причину отказа; если она не указана, сохраняет NULL.
      reason: { type: sql.NVarChar(600), value: reason || null },
    }
  );

  // Возвращает true, если запись была обновлена, иначе false.
  return rows.length > 0;
}

// Экспортирует функции репозитория для использования в других модулях приложения.
module.exports = { listByApplication, reportOutcome };
