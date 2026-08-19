import express from 'express';

export function metricsRouter(db) {
  const router = express.Router();
  router.get('/', (req, res) => {
    const { total: totalTodos } = db.prepare('SELECT COUNT(*) as total FROM todos').get();
    const { open: openTodos } = db.prepare('SELECT COUNT(*) as open FROM todos WHERE done = 0').get();
    const { total: totalApprovals } = db.prepare('SELECT COUNT(*) as total FROM approvals').get();
    const { pending: pendingApprovals } = db.prepare(
      "SELECT COUNT(*) as pending FROM approvals WHERE status = 'pending'"
    ).get();
    const { active } = db.prepare(
      "SELECT COUNT(*) as active FROM projects WHERE status != 'published'"
    ).get();
    const { live } = db.prepare('SELECT COUNT(*) as live FROM connectors WHERE is_live = 1').get();

    const totalUnits = totalTodos + totalApprovals;
    const doneUnits = (totalTodos - openTodos) + (totalApprovals - pendingApprovals);
    const progressPercent = totalUnits === 0 ? 0 : Math.round((doneUnits / totalUnits) * 100);

    res.json({
      tasksRemaining: openTodos,
      approvalsPending: pendingApprovals,
      activeProjects: active,
      connectorsLive: live,
      progressPercent,
    });
  });
  return router;
}
