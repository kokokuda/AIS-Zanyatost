
// Репозиторий резюме соискателей.
const { query, sql } = require('../db');

// Получает все резюме конкретного соискателя.
async function listByJobseeker(jobseekerId) {
  const rows = await query(
    `SELECT
            Код_резюме,
            Код_соискателя,
            Желаемая_должность,
            Опыт_лет,
            Образование,
            Навыки,
            Желаемая_зарплата,
            Регион,
            Путь_к_файлу,
            Дата_создания
       FROM Резюме
      WHERE Код_соискателя = @id
      ORDER BY Дата_создания DESC`,
    // Передаёт идентификатор соискателя для поиска его резюме.
    { id: { type: sql.Int, value: jobseekerId } }
  );

  // Возвращает список найденных резюме.
  return rows;
}

// Создаёт новое резюме и сохраняет его характеристики в базе данных.
async function create(jobseekerId, data) {
  const rows = await query(
    `INSERT INTO Резюме (
        Код_соискателя,
        Желаемая_должность,
        Опыт_лет,
        Образование,
        Навыки,
        Желаемая_зарплата,
        Регион,
        Путь_к_файлу,
        Дата_создания
    )
    OUTPUT INSERTED.Код_резюме
    VALUES (
        @jobseekerId,
        @position,
        @experience,
        @education,
        @skills,
        @salary,
        @region,
        @filePath,
        SYSDATETIME()
    )`,
    {
      // Указывает, какому соискателю принадлежит создаваемое резюме.
      jobseekerId: { type: sql.Int, value: jobseekerId },
      // Передаёт желаемую должность.
      position: { type: sql.NVarChar(150), value: data.position },
      // Передаёт количество лет опыта работы.
      experience: { type: sql.TinyInt, value: data.experience },
      // Передаёт информацию об образовании.
      education: { type: sql.NVarChar(200), value: data.education },
      // Передаёт профессиональные навыки соискателя.
      skills: { type: sql.NVarChar(1000), value: data.skills },
      // Передаёт желаемый уровень заработной платы.
      salary: { type: sql.Decimal(18, 2), value: data.salary },
      // Передаёт регион поиска работы.
      region: { type: sql.NVarChar(100), value: data.region },
      // Передаёт путь к файлу резюме; если файл не указан, сохраняет NULL.
      filePath: { type: sql.NVarChar(500), value: data.filePath || null },
    }
  );

  // Возвращает данные с идентификатором созданного резюме.
  return rows[0];
}

// Удаляет резюме конкретного соискателя.
async function remove(resumeId, jobseekerId) {
  const rows = await query(
    `DELETE FROM Резюме
     WHERE Код_резюме = @resumeId
       AND Код_соискателя = @jobseekerId`,
    {
      // Идентификатор резюме, которое требуется удалить.
      resumeId: { type: sql.Int, value: resumeId },
      // Идентификатор владельца для проверки принадлежности резюме.
      jobseekerId: { type: sql.Int, value: jobseekerId },
    }
  );

  // Возвращает результат выполнения операции удаления.
  return rows;
}

// Экспортирует функции репозитория для использования в других модулях приложения.
module.exports = { listByJobseeker, create, remove };
