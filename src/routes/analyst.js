const express = require('express');
const analytics = require('../repositories/analyticsRepository');
const { requireRole, wrap } = require('../middleware/auth');
const router = express.Router();
router.use(requireRole('Аналитик'));

router.get('/', wrap(async (req, res) => {
  const filters = {
    from: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || '')) ? req.query.from : '',
    to: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to || '')) ? req.query.to : '',
    region: String(req.query.region || '').trim(),
    type: ['employment', 'vacancies', 'jobseekers', 'salary'].includes(req.query.type) ? req.query.type : 'employment',
  };
  const [data, report] = await Promise.all([analytics.dashboard(filters), analytics.report(filters)]);
  res.render('analyst/dashboard', { title: 'Аналитика и отчётность', filters, summary: data.summary, regions: data.regions, report });
}));
module.exports = router;
