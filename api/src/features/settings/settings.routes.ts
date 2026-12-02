import { Router } from 'express';
import { updateCasinoSettingsSchema, UserRole } from 'helper';
import { settingsController } from './settings.controller';
import { authMiddleware, optionalAuth, requireRole } from '../../middleware/auth.middleware';
import { validate } from '../../middleware/validation.middleware';

const router = Router();

router.get('/casino', optionalAuth, settingsController.getCasino.bind(settingsController));
router.get('/casino/christmas-games', authMiddleware, requireRole(UserRole.OWNER, UserRole.ADMIN), settingsController.getChristmasGames.bind(settingsController));
router.patch('/casino', authMiddleware, validate(updateCasinoSettingsSchema), settingsController.updateCasino.bind(settingsController));

export default router;
