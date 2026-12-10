// Разделы работодателя и специалиста.
const express = require('express');
const { requireRole, wrap } = require('../middleware/auth');
const responses = require('../repositories/responseRepository');

const employer = express.Router();
employer.use(requireRole('Работодатель'));
employer.get('/', (req, res) =>
  res.render('stub', { title: 'Мои вакансии', nav: null, current: '' })
);

// API входящих откликов для будущего интерфейса работодателя.
// Работодатель получает только отклики на собственные вакансии.
employer.get('/api/responses', wrap(async (req, res) => {
  const items = await responses.listByEmployer(req.session.user.id);
  res.json({ responses: items });
}));

const specialist = express.Router();
specialist.use(requireRole('Специалист службы занятости'));
specialist.get('/', (req, res) =>
  res.render('stub', { title: 'Заявления', nav: null, current: '' })
);

module.exports = { employer, specialist };
