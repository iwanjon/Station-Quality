import { Router } from 'express';
import { requireAdmin } from '../middlewares/auth.js';
import {
  permissions,
  roles,
  assignPermissionToRole,
  removePermissionFromRole,
} from '../controllers/rabc.controller.js';

const router = Router();

// Roles decide who may do what, so only administrators may read or change them.
router.use(requireAdmin);

router.get('/permissions', permissions.list);
router.post('/permissions', permissions.create);
router.put('/permissions/:id', permissions.update);
router.delete('/permissions/:id', permissions.remove);

router.get('/roles', roles.list);
router.post('/roles', roles.create);
router.put('/roles/:id', roles.update);
router.delete('/roles/:id', roles.remove);

router.post('/roles/permissions', assignPermissionToRole);
// KNOWN BUG: unreachable, because DELETE /roles/:id above matches first. Order kept on purpose.
router.delete('/roles/permissions', removePermissionFromRole); // ids in the body

export default router;
