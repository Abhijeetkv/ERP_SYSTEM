const prisma = require('../lib/prisma');
const { parsePositiveInt } = require('../lib/validation');

/**
 * GET /api/audit-logs
 */
const getAll = async (req, res) => {
  try {
    const { module, action, changedById, startDate, endDate } = req.query;

    const where = {};
    if (module) where.module = module;
    if (action) where.action = action;
    if (changedById) {
      const parsedUserId = parsePositiveInt(changedById);
      if (!parsedUserId) {
        return res.status(400).json({ success: false, error: 'Invalid changedById filter.' });
      }
      where.changedById = parsedUserId;
    }
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        const start = new Date(startDate);
        if (Number.isNaN(start.getTime())) {
          return res.status(400).json({ success: false, error: 'Invalid startDate.' });
        }
        where.createdAt.gte = start;
      }
      if (endDate) {
        const end = new Date(endDate);
        if (Number.isNaN(end.getTime())) {
          return res.status(400).json({ success: false, error: 'Invalid endDate.' });
        }
        // Include full end day if date-only string is passed
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(endDate))) {
          end.setHours(23, 59, 59, 999);
        }
        where.createdAt.lte = end;
      }
    }

    const logs = await prisma.auditLog.findMany({
      where,
      include: {
        changedBy: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return res.json({ success: true, data: logs });
  } catch (error) {
    console.error('Get audit logs error:', error);
    return res.status(500).json({ success: false, error: 'Failed to fetch audit logs.' });
  }
};

module.exports = { getAll };
