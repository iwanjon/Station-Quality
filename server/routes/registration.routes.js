// User provisioning. Mounted behind `requireAuth` and `requireAdmin` in app.js.
import { Router } from 'express';
import { register, registerBulk } from '../controllers/auth.controller.js';

const router = Router();

router.post('/register', register);
router.post('/registerBulk', registerBulk);

export default router;
