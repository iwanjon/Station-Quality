import { Router } from 'express';
import { login, logout } from '../controllers/auth.controller.js';
import { loginRateLimit } from '../middlewares/loginRateLimit.js';

const router = Router();

router.post('/login', loginRateLimit, login);
router.post('/logout', logout);

export default router;
